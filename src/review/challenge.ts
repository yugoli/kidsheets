import type { ScoreEntry } from "../progress/store.js";

/** "unknown" = not enough trustworthy evidence, so it neither starts nor continues a streak. */
export type Challenge = "too-easy" | "too-hard" | "ok" | "unknown";

/** Thresholds for "too easy" / "too hard". Score only: sheets aren't timed. */
export const CHALLENGE_RULES = {
  /** Too easy: no mistakes, over at least this many items across two sets. Short sheets rely on the 3-set move-up rule. */
  easyMinItems: 20,
  /** Too hard: under this share right, over at least this many items across two sets. */
  hardScore: 0.7,
  hardMinItems: 10,
} as const;

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export const itemCount = (sheets: readonly ScoreEntry[]): number => sum(sheets.map((s) => s.total));

/** Was one sheet set (a day's sheets in a subject) too easy or too hard? */
export function setChallenge(sheets: readonly ScoreEntry[]): Challenge {
  const total = itemCount(sheets);
  if (total === 0 || sheets.some((s) => s.confidence === "low" && !s.corrected)) return "unknown";
  const correct = sum(sheets.map((s) => s.correct));
  if (correct === total) return "too-easy";
  return correct / total < CHALLENGE_RULES.hardScore ? "too-hard" : "ok";
}
