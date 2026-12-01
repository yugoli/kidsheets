import { mkdir, open, readFile, rm, stat, type FileHandle } from "node:fs/promises";
import { dirname } from "node:path";
import { log } from "./log.js";

/** A lock with no readable pid older than this is treated as abandoned. */
const UNREADABLE_LOCK_MAX_AGE_MS = 2 * 60 * 60_000;

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** True when the existing lock was left by a run that is gone (killed, crashed, machine slept mid-run). */
async function lockIsStale(lock: string): Promise<boolean> {
  try {
    const pid = Number.parseInt((await readFile(lock, "utf8")).trim(), 10);
    if (Number.isInteger(pid) && pid > 0) return !pidAlive(pid);
    const { mtimeMs } = await stat(lock);
    return Date.now() - mtimeMs > UNREADABLE_LOCK_MAX_AGE_MS;
  } catch {
    return false; // vanished or unreadable right now: let the owner finish
  }
}

async function tryAcquire(lock: string, label: string): Promise<FileHandle | undefined> {
  try {
    return await open(lock, "wx");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  if (!(await lockIsStale(lock))) return undefined;
  log.info(`Removing a stale ${label} lock left by an earlier run.`);
  await rm(lock, { force: true });
  try {
    return await open(lock, "wx");
  } catch {
    return undefined; // another run grabbed it first
  }
}

/**
 * Exclusive cross-process file lock.
 * - `waitMs = 0` (default): returns `undefined` immediately if held (used by launchd `grade`).
 * - `waitMs > 0`: retries briefly until acquired, then throws if still busy (used by web UI writes).
 */
export async function withFileLock<T>(
  lockPath: string,
  fn: () => Promise<T>,
  opts: { readonly waitMs?: number; readonly label?: string } = {},
): Promise<T | undefined> {
  await mkdir(dirname(lockPath), { recursive: true });
  const label = opts.label ?? "kidsheets";
  const deadline = Date.now() + (opts.waitMs ?? 0);
  let handle = await tryAcquire(lockPath, label);
  while (!handle && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 75));
    handle = await tryAcquire(lockPath, label);
  }
  if (!handle) {
    if ((opts.waitMs ?? 0) > 0) throw new Error(`Busy — another ${label} update is in progress, please try again.`);
    return undefined;
  }
  try {
    await handle.write(String(process.pid));
    return await fn();
  } finally {
    await handle.close();
    await rm(lockPath, { force: true });
  }
}

/** In-process FIFO async mutex so concurrent HTTP mutations serialize cleanly. */
export function createMutex(): <T>(fn: () => Promise<T>) => Promise<T> {
  let tail: Promise<void> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
