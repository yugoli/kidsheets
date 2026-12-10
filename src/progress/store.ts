import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { SubjectId, type Sheet } from "../core/schema.js";

export const DEFAULT_DATA_DIR = "data";
const MAX_FOCUS = 12;
const MAX_SCORES = 200;

export const ScoreEntry = z.object({
  date: z.string(),
  code: z.string(),
  level: z.string(),
  difficulty: z.number().int().min(1).max(10),
  correct: z.number().int().min(0),
  total: z.number().int().min(1),
  minutes: z.number().positive().optional(),
  source: z.enum(["manual", "review"]),
  note: z.string().optional(),
  /** How sure the grader was; low-confidence grades don't count toward "too easy" / "too hard". */
  confidence: z.enum(["high", "medium", "low"]).optional(),
  /** A grown-up fixed Claude's grade (`grade-fix`). */
  corrected: z.boolean().optional(),
  /** Adjustment epoch when this score was recorded (prevents stale scores from triggering oscillation). */
  epoch: z.number().int().min(0).optional(),
  /** Target completion time for this specific sheet (e.g. 10m drill vs 15m reasoning). */
  targetMinutes: z.number().positive().optional(),
});
export type ScoreEntry = z.infer<typeof ScoreEntry>;

export const SubjectProgress = z.object({
  /** Sheets generated per level id (drives sequential content + sheet numbers). */
  counters: z.record(z.string(), z.number().int().min(0)).default({}),
  focus: z.array(z.string()).default([]),
  scores: z.array(ScoreEntry).default([]),
  /** Characters already taught on earlier sheets (e.g. Chinese C-WORDS), so difficulty changes don't skip or repeat. */
  taught: z.array(z.string()).optional(),
  /** Incremented on each applied auto-adjustment so old scores at a previous setting don't cause bounce-backs. */
  epoch: z.number().int().min(0).optional(),
});
export type SubjectProgress = z.infer<typeof SubjectProgress>;

export const ProgressData = z.object({
  version: z.literal(1).default(1),
  children: z.record(z.string(), z.partialRecord(SubjectId, SubjectProgress)).default({}),
});
export type ProgressData = z.infer<typeof ProgressData>;

export const SheetRecord = z.object({
  code: z.string(),
  childId: z.string(),
  subject: SubjectId,
  level: z.string(),
  difficulty: z.number().int(),
  date: z.string(),
  title: z.string(),
  instructions: z.string(),
  answers: z.array(z.string()),
  targetMinutes: z.number().optional(),
  /** Number of gradable items on the sheet (omitted for open-ended / coloring sheets). */
  scoreTotal: z.number().int().positive().optional(),
  /** New characters introduced on this sheet (removed on `--redo`). */
  taught: z.array(z.string()).optional(),
});
export type SheetRecord = z.infer<typeof SheetRecord>;

export const Adjustment = z.object({
  date: z.string(),
  childId: z.string(),
  subject: SubjectId,
  from: z.object({ level: z.string(), difficulty: z.number().int() }),
  to: z.object({ level: z.string(), difficulty: z.number().int() }),
  reason: z.string(),
  applied: z.boolean(),
});
export type Adjustment = z.infer<typeof Adjustment>;

export const SavedReview = z.object({
  childId: z.string(),
  code: z.string(),
  subject: SubjectId,
  gradedAt: z.string(),
  correct: z.number().int(),
  total: z.number().int(),
  strengths: z.array(z.string()),
  struggles: z.array(z.string()),
  parentSummary: z.string(),
  kidFeedback: z.string(),
  focusAdd: z.array(z.string()),
  /** Item-by-item marks (saved since v0.2; older reviews have none). */
  items: z.array(z.object({ item: z.string(), childAnswer: z.string(), correct: z.boolean(), note: z.string() })).optional(),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  /** Set by `grade-fix`: Claude's original score, kept across repeated fixes. */
  correction: z.object({ before: z.object({ correct: z.number().int(), total: z.number().int() }), at: z.string() }).optional(),
});
export type SavedReview = z.infer<typeof SavedReview>;

export const EMPTY_PROGRESS: ProgressData = { version: 1, children: {} };
const EMPTY_SUBJECT: SubjectProgress = { counters: {}, focus: [], scores: [] };

// ---------- pure, immutable helpers ----------

export function subjectProgress(p: ProgressData, childId: string, subject: SubjectId): SubjectProgress {
  return p.children[childId]?.[subject] ?? EMPTY_SUBJECT;
}

function withSubject(p: ProgressData, childId: string, subject: SubjectId, update: (s: SubjectProgress) => SubjectProgress): ProgressData {
  const child = p.children[childId] ?? {};
  return { ...p, children: { ...p.children, [childId]: { ...child, [subject]: update(subjectProgress(p, childId, subject)) } } };
}

export function counterFor(p: ProgressData, childId: string, subject: SubjectId, level: string): number {
  return subjectProgress(p, childId, subject).counters[level] ?? 0;
}

export function bumpCounter(p: ProgressData, childId: string, subject: SubjectId, level: string): ProgressData {
  return withSubject(p, childId, subject, (s) => ({ ...s, counters: { ...s.counters, [level]: (s.counters[level] ?? 0) + 1 } }));
}

export function setCounter(p: ProgressData, childId: string, subject: SubjectId, level: string, value: number): ProgressData {
  return withSubject(p, childId, subject, (s) => ({ ...s, counters: { ...s.counters, [level]: Math.max(0, value) } }));
}

export function addTaught(p: ProgressData, childId: string, subject: SubjectId, chars: readonly string[]): ProgressData {
  if (chars.length === 0) return p;
  return withSubject(p, childId, subject, (s) => ({ ...s, taught: [...new Set([...(s.taught ?? []), ...chars])] }));
}

export function bumpEpoch(p: ProgressData, childId: string, subject: SubjectId): ProgressData {
  return withSubject(p, childId, subject, (s) => ({ ...s, epoch: (s.epoch ?? 0) + 1 }));
}

/**
 * Rewind counters (and taught-character records) so sheets already generated for these dates are
 * produced again with the same numbers (used by `generate --redo`). Each level goes back to its lowest sheet number seen.
 */
export function rewindForRedo(p: ProgressData, records: readonly SheetRecord[]): ProgressData {
  const lowest = new Map<string, { childId: string; subject: SubjectId; level: string; n: number }>();
  const dropTaught = new Map<string, { childId: string; subject: SubjectId; chars: Set<string> }>();
  for (const r of records) {
    if (r.taught?.length) {
      const tk = `${r.childId}|${r.subject}`;
      const bucket = dropTaught.get(tk) ?? { childId: r.childId, subject: r.subject, chars: new Set<string>() };
      r.taught.forEach((c) => bucket.chars.add(c));
      dropTaught.set(tk, bucket);
    }
    const n = Number(/(\d+)\s*$/.exec(r.code)?.[1]);
    if (!Number.isFinite(n)) continue;
    const key = `${r.childId}|${r.subject}|${r.level}`;
    const prev = lowest.get(key);
    if (!prev || n < prev.n) lowest.set(key, { childId: r.childId, subject: r.subject, level: r.level, n });
  }
  let next = [...lowest.values()].reduce((acc, x) => setCounter(acc, x.childId, x.subject, x.level, x.n - 1), p);
  for (const { childId, subject, chars } of dropTaught.values()) {
    next = withSubject(next, childId, subject, (s) => (s.taught ? { ...s, taught: s.taught.filter((c) => !chars.has(c)) } : s));
  }
  return next;
}

/** Adds a score; a re-graded sheet (same code) replaces its earlier score. */
export function addScore(p: ProgressData, childId: string, subject: SubjectId, entry: ScoreEntry): ProgressData {
  const valid = ScoreEntry.parse(entry);
  if (valid.correct > valid.total) throw new Error(`Score ${valid.correct}/${valid.total} is impossible`);
  return withSubject(p, childId, subject, (s) => ({ ...s, scores: [...s.scores.filter((x) => x.code !== valid.code), valid].slice(-MAX_SCORES) }));
}

/** New focus items lead; mastered items drop out; capped so sheets stay mostly fresh. */
export function updateFocus(p: ProgressData, childId: string, subject: SubjectId, add: readonly string[], remove: readonly string[] = []): ProgressData {
  const drop = new Set(remove.map((r) => r.trim()));
  return withSubject(p, childId, subject, (s) => ({
    ...s,
    focus: [...new Set([...add.map((a) => a.trim()), ...s.focus])].filter((f) => f && !drop.has(f)).slice(0, MAX_FOCUS),
  }));
}

export type Suggestion = { kind: "advance" | "easier" | "harder" | "keep"; reason: string };

/**
 * Kumon-ish mastery rule: 3 recent sheets at this level >= 90% (and within target time
 * when timed) → move up. Two recent sheets < 60% → make it easier.
 */
export function suggest(progress: SubjectProgress, level: string, targetMinutes?: number, difficulty?: number): Suggestion {
  const recent = progress.scores.filter((s) => s.level === level && (difficulty === undefined || s.difficulty === difficulty)).slice(-3);
  const pct = (s: ScoreEntry) => s.correct / s.total;
  if (recent.length >= 2 && recent.slice(-2).every((s) => pct(s) < 0.6)) {
    return { kind: "easier", reason: "last two sheets under 60%" };
  }
  if (recent.length === 3 && recent.every((s) => pct(s) >= 0.9)) {
    const timed = recent.filter((s) => s.minutes !== undefined);
    const fast = targetMinutes === undefined || timed.every((s) => (s.minutes ?? 0) <= targetMinutes * 1.2);
    return fast
      ? { kind: "advance", reason: "3 sheets in a row at 90%+" + (timed.length ? " within target time" : "") }
      : { kind: "harder", reason: "accurate but slower than target — keep level, build speed" };
  }
  return { kind: "keep", reason: recent.length < 3 ? `${recent.length}/3 scored sheets at this level` : "still building mastery" };
}

// ---------- file repository ----------

function safeName(code: string): string {
  return code.replace(/[^A-Za-z0-9-]+/g, "_");
}

async function writeJsonAtomic(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, path);
}

export interface ProgressStore {
  load(): Promise<ProgressData>;
  save(p: ProgressData): Promise<void>;
  saveSheet(record: SheetRecord): Promise<void>;
  findSheet(childId: string, code: string): Promise<SheetRecord | undefined>;
  listSheets(childId: string): Promise<SheetRecord[]>;
  deleteSheet(childId: string, code: string): Promise<void>;
  saveReview(review: SavedReview): Promise<void>;
  listReviews(childId: string): Promise<SavedReview[]>;
  loadAdjustments(): Promise<Adjustment[]>;
  appendAdjustment(a: Adjustment): Promise<void>;
}

export function createProgressStore(dataDir: string = DEFAULT_DATA_DIR): ProgressStore {
  const progressPath = join(dataDir, "progress.json");
  return {
    async load() {
      const text = await readFile(progressPath, "utf8").catch((e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return undefined;
        throw new Error(`Could not read ${progressPath}: ${e.message}`);
      });
      if (text === undefined) return EMPTY_PROGRESS;
      const parsed = ProgressData.safeParse(JSON.parse(text));
      if (!parsed.success) throw new Error(`${progressPath} is corrupted: ${parsed.error.issues[0]?.message}`);
      return parsed.data;
    },
    save: (p) => writeJsonAtomic(progressPath, ProgressData.parse(p)),
    saveSheet: (r) => writeJsonAtomic(join(dataDir, "sheets", r.childId, `${safeName(r.code)}.json`), SheetRecord.parse(r)),
    async findSheet(childId, code) {
      const text = await readFile(join(dataDir, "sheets", childId, `${safeName(code)}.json`), "utf8").catch(() => undefined);
      return text ? SheetRecord.parse(JSON.parse(text)) : undefined;
    },
    saveReview: (r) => writeJsonAtomic(join(dataDir, "reviews", r.childId, `${safeName(r.code)}.json`), SavedReview.parse(r)),
    async listReviews(childId) {
      const dir = join(dataDir, "reviews", childId);
      const files = await readdir(dir).catch(() => [] as string[]);
      const texts = await Promise.all(files.filter((f) => f.endsWith(".json")).map((f) => readFile(join(dir, f), "utf8")));
      return texts.map((t) => SavedReview.parse(JSON.parse(t)));
    },
    async loadAdjustments() {
      const text = await readFile(join(dataDir, "adjustments.json"), "utf8").catch(() => "[]");
      return z.array(Adjustment).parse(JSON.parse(text));
    },
    async appendAdjustment(a) {
      const all = await this.loadAdjustments();
      await writeJsonAtomic(join(dataDir, "adjustments.json"), [...all, Adjustment.parse(a)].slice(-500));
    },
    async deleteSheet(childId, code) {
      await rm(join(dataDir, "sheets", childId, `${safeName(code)}.json`), { force: true });
    },
    async listSheets(childId) {
      const dir = join(dataDir, "sheets", childId);
      const files = await readdir(dir).catch(() => [] as string[]);
      const texts = await Promise.all(files.filter((f) => f.endsWith(".json")).map((f) => readFile(join(dir, f), "utf8")));
      return texts.map((t) => SheetRecord.parse(JSON.parse(t)));
    },
  };
}

export function toSheetRecord(sheet: Sheet, meta: { childId: string; level: string; difficulty: number; date: string }): SheetRecord {
  return {
    code: sheet.code,
    childId: meta.childId,
    subject: sheet.subject,
    level: meta.level,
    difficulty: meta.difficulty,
    date: meta.date,
    title: sheet.title,
    instructions: sheet.instructions,
    answers: [...sheet.answers],
    targetMinutes: sheet.targetMinutes,
    ...(sheet.scoreTotal !== undefined ? { scoreTotal: sheet.scoreTotal } : {}),
    ...(sheet.taught?.length ? { taught: [...sheet.taught] } : {}),
  };
}
