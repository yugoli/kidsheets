import { AsyncLocalStorage } from "node:async_hooks";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { log } from "../core/log.js";

/** One billed (or failed) attempt on one model inside a request — a fallback adds a second. */
export const UsageAttempt = z.object({
  model: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
  costUsd: z.number().nullable(),
});
export type UsageAttempt = z.infer<typeof UsageAttempt>;

export const Outcome = z.enum(["ok", "refusal", "max_tokens", "invalid_json", "schema_mismatch", "error"]);
export type Outcome = z.infer<typeof Outcome>;

const Tags = z.object({ job: z.string().optional(), photo: z.string().optional(), childId: z.string().optional(), sheetCode: z.string().optional() });
export type UsageTags = z.infer<typeof Tags>;

export const UsageEntry = z.object({
  ts: z.string(),
  /** Local calendar date (YYYY-MM-DD) of the call, used for daily/weekly windows. */
  day: z.string(),
  /** What the call was for: identify | grade | insights | text */
  purpose: z.string(),
  requestedModel: z.string(),
  /** Model that produced the answer (differs from requested after a fallback); null if the call failed. */
  model: z.string().nullable(),
  fallback: z.boolean(),
  effort: z.string(),
  images: z.number(),
  latencyMs: z.number(),
  stopReason: z.string().nullable(),
  outcome: Outcome,
  error: z.string().optional(),
  requestId: z.string().optional(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
  /** Estimated from list prices; null when a model has no known price. */
  costUsd: z.number().nullable(),
  attempts: z.array(UsageAttempt),
  tags: Tags,
  /** Caller annotations, e.g. grader confidence or whether a header was readable. */
  meta: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type UsageEntry = z.infer<typeof UsageEntry>;

interface UsageScope {
  readonly logPath?: string;
  readonly tags: UsageTags;
  readonly onRecord?: (entry: UsageEntry) => void;
}

const scope = new AsyncLocalStorage<UsageScope>();
let defaultLogPath: string | undefined;

/** Where calls are logged when no scope names a path (set once by the CLI). */
export function setUsageLog(path: string | undefined): void {
  defaultLogPath = path;
}

/** Run `fn` with extra tags (merged with the enclosing scope) and an optional log path / listener. */
export function withUsage<T>(patch: { logPath?: string; tags?: UsageTags; onRecord?: (entry: UsageEntry) => void }, fn: () => Promise<T>): Promise<T> {
  const parent = scope.getStore();
  const parentListener = parent?.onRecord;
  const own = patch.onRecord;
  const onRecord = own && parentListener ? (e: UsageEntry) => (own(e), parentListener(e)) : (own ?? parentListener);
  return scope.run({ logPath: patch.logPath ?? parent?.logPath, tags: { ...parent?.tags, ...patch.tags }, onRecord }, fn);
}

/** Append one entry. Logging problems are reported but never break grading. */
export async function recordUsage(entry: Omit<UsageEntry, "tags" | "ts" | "day">): Promise<void> {
  const s = scope.getStore();
  const now = new Date();
  const day = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const full: UsageEntry = { ts: now.toISOString(), day, ...entry, tags: { ...s?.tags } };
  s?.onRecord?.(full);
  const path = s?.logPath ?? defaultLogPath;
  if (!path) return;
  try {
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, `${JSON.stringify(full)}\n`);
  } catch (error) {
    log.warn(`Could not write Claude usage log ${path}: ${(error as Error).message}`);
  }
}

export async function loadUsage(path: string): Promise<UsageEntry[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const lines = text.split("\n").filter((l) => l.trim());
  const entries = lines.flatMap((line) => {
    try {
      const parsed = UsageEntry.safeParse(JSON.parse(line));
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
  if (entries.length < lines.length) log.warn(`Skipped ${lines.length - entries.length} unreadable line(s) in ${path}`);
  return entries;
}

/** Run `fn` under `tags` and hand back every Claude call it made (also when it throws). */
export async function collectUsage<T>(tags: UsageTags, fn: () => Promise<T>, onDone: (calls: readonly UsageEntry[]) => void): Promise<T> {
  const calls: UsageEntry[] = [];
  try {
    return await withUsage({ tags, onRecord: (e) => calls.push(e) }, fn);
  } finally {
    onDone(calls);
  }
}
