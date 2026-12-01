import { SUBJECTS, type Child, type FamilyConfig, type SubjectId } from "../core/schema.js";
import { binderNumber, SECTIONS } from "../curriculum/binder.js";
import { findLevel, getLevel } from "../curriculum/ladders.js";
import { addDays } from "../packet.js";
import type { UnmatchedPhoto } from "../photos.js";
import { subjectProgress, type Adjustment, type ProgressData, type SavedReview, type ScoreEntry, type SheetRecord } from "../progress/store.js";

export const TREND_WEEKS = 6;

export interface SubjectWeek {
  readonly subject: SubjectId;
  readonly name: string;
  readonly graded: number;
  readonly correct: number;
  readonly total: number;
  /** 0-100, null when nothing graded. */
  readonly pct: number | null;
}

export interface ChildWeek {
  readonly id: string;
  readonly name: string;
  readonly age: number;
  readonly assigned: number;
  readonly graded: number;
  readonly accuracy: number | null;
  /** Share (0-100) of timed sheets finished within ~target time. */
  readonly onTime: number | null;
  readonly subjects: readonly SubjectWeek[];
  readonly trend: ReadonlyArray<{ readonly subject: SubjectId; readonly name: string; readonly points: readonly (number | null)[] }>;
  readonly focus: ReadonlyArray<{ readonly subject: SubjectId; readonly items: readonly string[] }>;
  readonly adjustments: readonly Adjustment[];
  readonly levels: ReadonlyArray<{ readonly subject: SubjectId; readonly level: string; readonly title: string; readonly difficulty: number }>;
  readonly strengths: readonly string[];
  readonly struggles: readonly string[];
  readonly missed: readonly string[];
}

export interface WeekReport {
  readonly start: string;
  readonly end: string;
  readonly weekLabels: readonly string[];
  readonly children: readonly ChildWeek[];
  /** Photos moved to data/photos/unmatched/ during this week, with reasons. */
  readonly unmatched: readonly UnmatchedPhoto[];
}

const within = (date: string, start: string, end: string) => date >= start && date <= end;
const pctOf = (scores: readonly ScoreEntry[]) => {
  const total = scores.reduce((a, s) => a + s.total, 0);
  return total ? Math.round((100 * scores.reduce((a, s) => a + s.correct, 0)) / total) : null;
};
const topCounts = (items: readonly string[], n: number) =>
  [...items.reduce((m, s) => m.set(s, (m.get(s) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, n).map(([s]) => s);

function childWeek(input: {
  child: Child;
  progress: ProgressData;
  records: readonly SheetRecord[];
  reviews: readonly SavedReview[];
  adjustments: readonly Adjustment[];
  start: string;
  end: string;
}): ChildWeek {
  const { child, progress, start, end } = input;
  const open = SUBJECTS.filter((s) => child.subjects[s]);
  const weekScores = open.flatMap((s) => subjectProgress(progress, child.id, s).scores.filter((x) => within(x.date, start, end)).map((x) => ({ ...x, subject: s })));

  const subjects = open.map((s): SubjectWeek => {
    const mine = weekScores.filter((x) => x.subject === s);
    return {
      subject: s,
      name: SECTIONS[s].name,
      graded: mine.length,
      correct: mine.reduce((a, x) => a + x.correct, 0),
      total: mine.reduce((a, x) => a + x.total, 0),
      pct: pctOf(mine),
    };
  });

  const timed = weekScores.filter((x) => x.minutes !== undefined);
  const onTime = timed.length
    ? Math.round((100 * timed.filter((x) => x.minutes! <= (findLevel(x.subject, x.level)?.targetMinutes ?? Infinity) * 1.2).length) / timed.length)
    : null;

  const trend = open.map((s) => ({
    subject: s,
    name: SECTIONS[s].name,
    points: Array.from({ length: TREND_WEEKS }, (_, i) => {
      const wEnd = addDays(end, -7 * (TREND_WEEKS - 1 - i));
      return pctOf(subjectProgress(progress, child.id, s).scores.filter((x) => within(x.date, addDays(wEnd, -6), wEnd)));
    }),
  }));

  const weekReviews = input.reviews.filter((r) => within(r.gradedAt, start, end));
  const allGradedCodes = new Set([
    ...input.reviews.map((r) => r.code),
    ...open.flatMap((s) => subjectProgress(progress, child.id, s).scores.map((x) => x.code)),
  ]);
  return {
    id: child.id,
    name: child.name,
    age: child.age,
    assigned: input.records.filter((r) => within(r.date, start, end)).length,
    graded: weekScores.length,
    accuracy: pctOf(weekScores),
    onTime,
    subjects,
    trend,
    focus: open.map((s) => ({ subject: s, items: subjectProgress(progress, child.id, s).focus.slice(0, 6) })).filter((f) => f.items.length > 0),
    adjustments: input.adjustments.filter((a) => a.childId === child.id && within(a.date, start, end)),
    levels: open.map((s) => ({ subject: s, level: child.subjects[s]!.level, title: getLevel(s, child.subjects[s]!.level).title, difficulty: child.subjects[s]!.difficulty })),
    strengths: topCounts(weekReviews.flatMap((r) => r.strengths), 5),
    struggles: topCounts(weekReviews.flatMap((r) => r.struggles), 5),
    missed: input.records
      .filter((r) => r.subject !== "coloring" && within(r.date, start, addDays(end, -2)) && !allGradedCodes.has(r.code))
      .map((r) => binderNumber(r.subject, r.code)),
  };
}

/** Aggregate the 7 days ending on `end` (inclusive) for every child. */
export function buildWeekReport(input: {
  config: FamilyConfig;
  progress: ProgressData;
  records: Readonly<Record<string, readonly SheetRecord[]>>;
  reviews: Readonly<Record<string, readonly SavedReview[]>>;
  adjustments: readonly Adjustment[];
  unmatched?: readonly UnmatchedPhoto[];
  end: string;
}): WeekReport {
  const start = addDays(input.end, -6);
  const weekLabels = Array.from({ length: TREND_WEEKS }, (_, i) => addDays(input.end, -7 * (TREND_WEEKS - 1 - i) - 6).slice(5));
  return {
    start,
    end: input.end,
    weekLabels,
    children: input.config.children.map((child) =>
      childWeek({ child, progress: input.progress, records: input.records[child.id] ?? [], reviews: input.reviews[child.id] ?? [], adjustments: input.adjustments, start, end: input.end }),
    ),
    unmatched: input.unmatched ?? [],
  };
}
