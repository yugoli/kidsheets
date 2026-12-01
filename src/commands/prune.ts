import { readdir, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { log } from "../core/log.js";

const PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
const DAY_MS = 24 * 60 * 60_000;

export interface PruneOptions {
  readonly dataDir: string;
  /** Remove archived photos older than this many days (default 90). */
  readonly days: number;
  /** Also prune data/photos/unmatched/ (off by default so unresolved photos stay safe). */
  readonly includeUnmatched?: boolean;
  readonly dryRun?: boolean;
  /** Override current time (for tests). */
  readonly now?: number;
}

export interface PruneSummary {
  readonly files: number;
  readonly bytes: number;
  readonly paths: readonly string[];
}

export interface PhotoStorageStats {
  readonly graded: { readonly files: number; readonly bytes: number };
  readonly duplicates: { readonly files: number; readonly bytes: number };
  readonly unmatched: { readonly files: number; readonly bytes: number };
  readonly totalBytes: number;
}

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkFiles(full)));
    else if (e.isFile()) out.push(full);
  }
  return out;
}

function fileTimestampMs(path: string, mtimeMs: number): number {
  const m = /^(\d{4}-\d{2}-\d{2})_/.exec(basename(path));
  if (m) {
    const parsed = Date.parse(`${m[1]}T12:00:00Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return mtimeMs;
}

/** Measure disk usage of archived photos by bucket. */
export async function photoStorageStats(dataDir: string): Promise<PhotoStorageStats> {
  const measure = async (sub: string) => {
    const files = await walkFiles(join(dataDir, "photos", sub));
    let bytes = 0;
    let count = 0;
    for (const f of files) {
      const s = await stat(f).catch(() => undefined);
      if (!s) continue;
      bytes += s.size;
      if (PHOTO_EXT.has(extname(f).toLowerCase())) count++;
    }
    return { files: count, bytes };
  };
  const [graded, duplicates, unmatched] = await Promise.all([measure("graded"), measure("duplicates"), measure("unmatched")]);
  return { graded, duplicates, unmatched, totalBytes: graded.bytes + duplicates.bytes + unmatched.bytes };
}

/** Pure-ish archive pruner: deletes archived photos (and sidecar .txt notes) older than `days`. */
export async function prunePhotos(opts: PruneOptions): Promise<PruneSummary> {
  if (!Number.isFinite(opts.days) || opts.days < 0) throw new Error("--days must be a non-negative number");
  const cutoff = (opts.now ?? Date.now()) - opts.days * DAY_MS;
  const buckets = ["graded", "duplicates", ...(opts.includeUnmatched ? ["unmatched"] : [])];
  const targets: { path: string; bytes: number }[] = [];

  for (const b of buckets) {
    const files = await walkFiles(join(opts.dataDir, "photos", b));
    for (const f of files) {
      if (!PHOTO_EXT.has(extname(f).toLowerCase())) continue;
      const s = await stat(f).catch(() => undefined);
      if (!s) continue;
      if (fileTimestampMs(f, s.mtimeMs) < cutoff) {
        targets.push({ path: f, bytes: s.size });
        const sidecar = `${f}.txt`;
        const sc = await stat(sidecar).catch(() => undefined);
        if (sc?.isFile()) targets.push({ path: sidecar, bytes: sc.size });
      }
    }
  }

  if (!opts.dryRun) {
    for (const t of targets) await rm(t.path, { force: true });
  }
  const photoFiles = targets.filter((t) => PHOTO_EXT.has(extname(t.path).toLowerCase()));
  return {
    files: photoFiles.length,
    bytes: targets.reduce((sum, t) => sum + t.bytes, 0),
    paths: photoFiles.map((t) => t.path),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export async function runPrune(opts: PruneOptions): Promise<PruneSummary> {
  const res = await prunePhotos(opts);
  if (res.files === 0) {
    log.info(`Nothing to prune (no archived photos older than ${opts.days} day${opts.days === 1 ? "" : "s"}).`);
    return res;
  }
  const verb = opts.dryRun ? "Would remove" : "Removed";
  log.info(`${verb} ${res.files} archived photo${res.files === 1 ? "" : "s"} (${formatBytes(res.bytes)}) older than ${opts.days} day${opts.days === 1 ? "" : "s"}.`);
  return res;
}
