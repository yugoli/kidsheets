import { execFile } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
/** Skip files changed in the last few seconds: iCloud / AirDrop may still be writing them. */
const SETTLE_MS = 15_000;
/**
 * Long edge sent to Claude. Opus 5.5 bills images up to 2576px (~4.7k tokens); 1600px (~2.5k) still
 * reads a child's handwriting on a Letter page (~150 dpi) and roughly halves the image cost.
 */
export const MAX_EDGE_PX = 1600;
/** Top share of the page holding the "sheet <CODE> · kid:<ID>" header. */
const HEADER_SHARE = 0.22;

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

async function dimensions(path: string): Promise<{ width: number; height: number }> {
  const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
  const num = (key: string) => Number(new RegExp(`${key}: (\\d+)`).exec(stdout)?.[1] ?? NaN);
  const d = { width: num("pixelWidth"), height: num("pixelHeight") };
  if (!Number.isFinite(d.width) || !Number.isFinite(d.height)) throw new Error(`${basename(path)}: could not read image size`);
  return d;
}

const outPath = (workDir: string, path: string, tag: string) => join(workDir, `${basename(path, extname(path))}-${tag}-${process.pid}.jpg`);

/**
 * Normalize a phone photo for grading (macOS `sips`): HEIC → JPEG and shrink to MAX_EDGE_PX on the
 * long edge, so every photo costs about the same and never more than it needs to.
 * Elsewhere, JPEG/PNG under 5 MB pass through unchanged.
 */
export async function preparePhoto(path: string, workDir = tmpdir()): Promise<string> {
  const ext = extname(path).toLowerCase();
  const needsConvert = ext === ".heic" || ext === ".heif";
  if (process.platform !== "darwin") {
    if (needsConvert || (await stat(path)).size > 4.5 * 1024 * 1024) throw new Error(`${basename(path)}: convert to JPEG under 5 MB first (automatic conversion needs macOS)`);
    return path;
  }
  const { width, height } = await dimensions(path);
  if (!needsConvert && Math.max(width, height) <= MAX_EDGE_PX && (await stat(path)).size <= 4.5 * 1024 * 1024) return path;
  await mkdir(workDir, { recursive: true });
  const out = outPath(workDir, path, "grade");
  await run("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", "-Z", String(MAX_EDGE_PX), path, "--out", out]);
  return out;
}

/**
 * Just the header strip of an upright portrait photo (~560 image tokens instead of ~2.5k), for reading
 * the sheet code cheaply. Returns undefined for landscape/sideways shots or off macOS — use the full photo then.
 */
export async function headerStrip(preparedPath: string, workDir = tmpdir()): Promise<string | undefined> {
  if (process.platform !== "darwin") return undefined;
  const { width, height } = await dimensions(preparedPath);
  if (width >= height) return undefined;
  await mkdir(workDir, { recursive: true });
  const out = outPath(workDir, preparedPath, "header");
  // sips treats a 0 offset as "unset" and crops the centre; offset 1 anchors the strip to the top.
  await run("/usr/bin/sips", ["-s", "format", "jpeg", "--cropToHeightWidth", String(Math.round(height * HEADER_SHARE)), String(width), "--cropOffset", "1", "0", preparedPath, "--out", out]);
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
  try {
    await rename(path, dest);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    await copyFile(path, dest);
    await rm(path, { force: true });
  }
  if (note) await writeFile(`${dest}.txt`, note);
  return dest;
}

export interface UnmatchedPhoto {
  readonly filename: string;
  readonly date: string;
  readonly reason: string;
}

/** List unmatched photos archived in `data/photos/unmatched/` (optionally filtered to a [start, end] date window). */
export async function listUnmatched(dataDir: string, window?: { readonly start: string; readonly end: string }): Promise<UnmatchedPhoto[]> {
  const dir = join(dataDir, "photos", "unmatched");
  const names = await readdir(dir).catch(() => [] as string[]);
  const photos = names.filter((n) => !n.startsWith(".") && !n.endsWith(".txt") && PHOTO_EXT.has(extname(n).toLowerCase())).sort();
  const out: UnmatchedPhoto[] = [];
  for (const filename of photos) {
    const date = /^(\d{4}-\d{2}-\d{2})_/.exec(filename)?.[1] ?? "";
    if (window && date && (date < window.start || date > window.end)) continue;
    const reason = (await readFile(join(dir, `${filename}.txt`), "utf8").catch(() => "")).trim() || "could not be matched";
    out.push({ filename, date, reason });
  }
  return out;
}
