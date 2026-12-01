import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { log } from "../core/log.js";
import { SubjectId, type SubjectId as SubjectIdType } from "../core/schema.js";
import type { SavedReview } from "../progress/store.js";

/** One grown-up correction of Claude's grade — the ground truth for grader accuracy. */
export const Correction = z.object({
  ts: z.string(),
  day: z.string(),
  childId: z.string(),
  code: z.string(),
  subject: SubjectId,
  gradedAt: z.string(),
  before: z.object({ correct: z.number().int(), total: z.number().int() }),
  after: z.object({ correct: z.number().int(), total: z.number().int() }),
  flipped: z.array(z.string()),
  graderConfidence: z.enum(["high", "medium", "low"]).optional(),
  graderModel: z.string().optional(),
  note: z.string().optional(),
});
export type Correction = z.infer<typeof Correction>;

export interface FixRequest {
  /** New score, e.g. "18/20". */
  readonly score?: string;
  /** 1-based item numbers Claude marked wrong that are actually right. */
  readonly right?: readonly number[];
  /** 1-based item numbers Claude marked right that are actually wrong. */
  readonly wrong?: readonly number[];
}

export interface FixResult {
  readonly review: SavedReview;
  readonly before: { correct: number; total: number };
  readonly after: { correct: number; total: number };
  readonly flipped: readonly string[];
}

export function parseItemList(text: string | undefined): number[] {
  if (!text) return [];
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.some((p) => !/^\d+$/.test(p) || Number(p) < 1)) throw new Error(`"${text}" should be item numbers like 3,7`);
  return [...new Set(parts.map(Number))];
}

function parseScore(text: string): { correct: number; total: number } {
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(text);
  if (!m) throw new Error(`Score "${text}" should look like 18/20`);
  const score = { correct: Number(m[1]), total: Number(m[2]) };
  if (score.total < 1 || score.correct > score.total) throw new Error(`Score ${text} is impossible`);
  return score;
}

type Item = NonNullable<SavedReview["items"]>[number];

function flipItems(items: readonly Item[], numbers: readonly number[], to: boolean): { items: Item[]; labels: string[] } {
  const labels: string[] = [];
  const next = [...items];
  for (const n of numbers) {
    const item = next[n - 1];
    if (!item) throw new Error(`There is no item ${n} (this sheet has ${items.length} graded items)`);
    if (item.correct === to) throw new Error(`item ${n} is already marked ${to ? "right" : "wrong"}`);
    next[n - 1] = { ...item, correct: to, note: `${item.note ? `${item.note}; ` : ""}fixed by grown-up` };
    labels.push(`${item.item} → ${to ? "right" : "wrong"}`);
  }
  return { items: next, labels };
}

/** Pure: the corrected review. Item flips need saved items; without them, each flip counts as ±1. */
export function applyFix(review: SavedReview, fix: FixRequest): FixResult {
  const right = fix.right ?? [];
  const wrong = fix.wrong ?? [];
  if (!fix.score && right.length === 0 && wrong.length === 0) throw new Error("Give --score, --right or --wrong");
  const before = { correct: review.correct, total: review.total };

  let items = review.items;
  let flipped: string[] = [];
  if (items && (right.length || wrong.length)) {
    const r = flipItems(items, right, true);
    const w = flipItems(r.items, wrong, false);
    items = w.items;
    flipped = [...r.labels, ...w.labels];
  } else {
    flipped = [...right.map((n) => `item ${n} → right`), ...wrong.map((n) => `item ${n} → wrong`)];
  }

  const after = fix.score ? parseScore(fix.score) : { correct: before.correct + right.length - wrong.length, total: before.total };
  if (after.correct < 0 || after.correct > after.total) throw new Error(`That would make the score ${after.correct}/${after.total}`);
  const correction = review.correction ?? { before, at: "" };
  return { review: { ...review, correct: after.correct, total: after.total, items, correction: { ...correction, at: new Date().toISOString() } }, before, after, flipped };
}

export const correctionsPath = (dataDir: string): string => join(dataDir, "corrections.jsonl");

export async function appendCorrection(dataDir: string, c: Correction): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  await appendFile(correctionsPath(dataDir), `${JSON.stringify(Correction.parse(c))}\n`);
}

export async function loadCorrections(dataDir: string): Promise<Correction[]> {
  const text = await readFile(correctionsPath(dataDir), "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return "";
    throw e;
  });
  const lines = text.split("\n").filter((l) => l.trim());
  const parsed = lines.flatMap((l) => {
    try {
      const r = Correction.safeParse(JSON.parse(l));
      return r.success ? [r.data] : [];
    } catch {
      return [];
    }
  });
  if (parsed.length < lines.length) log.warn(`Skipped ${lines.length - parsed.length} unreadable correction(s)`);
  return parsed;
}

/**
 * Format recent parent corrections for a child + subject as concise grading hints so Claude
 * learns recurring handwriting quirks and parent grading preferences over time.
 */
export function recentCorrectionHints(corrections: readonly Correction[], childId: string, subject: SubjectIdType, limit = 3): string[] {
  return [...corrections]
    .filter((c) => c.childId === childId && c.subject === subject && (c.flipped.length > 0 || Boolean(c.note?.trim())))
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, limit)
    .map((c) => {
      const parts = [
        c.flipped.length ? c.flipped.join(", ") : `${c.before.correct}/${c.before.total} → ${c.after.correct}/${c.after.total}`,
        c.note?.trim() ? `note: ${c.note.trim()}` : "",
      ].filter(Boolean);
      return `${c.code}: ${parts.join(" — ")}`;
    });
}
