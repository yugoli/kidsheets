import { execFile } from "node:child_process";
import { mkdir, readdir, rename, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
/** Skip files changed in the last few seconds: iCloud / AirDrop may still be writing them. */
const SETTLE_MS = 15_000;
const MAX_EDGE_PX = 2200;

export function expandHome(path: string): string {
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

/** Photos ready to grade in the inbox (ignores hidden files and iCloud placeholders). */
export async function listInbox(inbox: string, now = Date.now(), includeUnsettled = false): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(inbox);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return [];
    if (code === "EPERM" || code === "EACCES") {
      throw new Error(`No permission to read ${inbox}. In System Settings → Privacy & Security → Full Disk Access, add ${process.execPath}.`);
    }
    throw error;
  }
  const candidates = names.filter((n) => !n.startsWith(".") && PHOTO_EXT.has(extname(n).toLowerCase())).sort();
  const settled = await Promise.all(
    candidates.map(async (n) => {
      const s = await stat(join(inbox, n)).catch(() => undefined);
      return s?.isFile() && (includeUnsettled || now - s.mtimeMs > SETTLE_MS) ? join(inbox, n) : undefined;
    }),
  );
  return settled.filter((p): p is string => Boolean(p));
}

/** Wait (up to maxWaitMs) until no photo in the inbox is still being written. */
export async function waitForSettled(inbox: string, maxWaitMs = 120_000): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const all = await listInbox(inbox, Date.now(), true);
    const settled = await listInbox(inbox);
    if (all.length === settled.length) return;
    await new Promise((r) => setTimeout(r, 5_000));
  }
}

/**
 * Normalize a phone photo for grading: HEIC → JPEG and downscale big images (macOS `sips`).
 * Returns the path of a JPEG/PNG under 5 MB.
 */
export async function preparePhoto(path: string, workDir = tmpdir()): Promise<string> {
  const ext = extname(path).toLowerCase();
  const info = await stat(path);
  const needsConvert = ext === ".heic" || ext === ".heif";
  if (!needsConvert && info.size <= 4.5 * 1024 * 1024) return path;
  if (process.platform !== "darwin") throw new Error(`${basename(path)}: convert to JPEG under 5 MB first (automatic conversion needs macOS)`);
  await mkdir(workDir, { recursive: true });
  const out = join(workDir, `${basename(path, extname(path))}-${process.pid}.jpg`);
  await run("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", "-Z", String(MAX_EDGE_PX), path, "--out", out]);
  return out;
}

/** Move a processed photo into the archive (graded or unmatched), never overwriting. */
export async function archivePhoto(path: string, destDir: string, name: string, note?: string): Promise<string> {
  await mkdir(destDir, { recursive: true });
  const safe = name.replace(/[^A-Za-z0-9._-]+/g, "_");
  let dest = join(destDir, `${safe}${extname(path).toLowerCase()}`);
  for (let i = 2; await stat(dest).then(() => true).catch(() => false); i++) {
    dest = join(destDir, `${safe}_${i}${extname(path).toLowerCase()}`);
  }
  await rename(path, dest);
  if (note) await writeFile(`${dest}.txt`, note);
  return dest;
}
