import { clampDifficulty } from "../core/difficulty.js";
import type { SubjectId } from "../core/schema.js";
import { findLevel, levelsFor, nextLevel } from "../curriculum/ladders.js";
import type { SubjectProgress } from "../progress/store.js";

export interface Settings {
  readonly level: string;
  readonly difficulty: number;
}

export interface Decision {
  readonly to: Settings;
  readonly reason: string;
}

/** Open-ended subjects have no right answers, so their scores never drive automatic changes. */
const NOT_AUTO_TUNED: ReadonlySet<SubjectId> = new Set(["philosophy", "coloring"]);

const pct = (s: { correct: number; total: number }) => s.correct / s.total;

function previousLevel(subject: SubjectId, id: string): string | undefined {
  const ladder = levelsFor(subject);
  const i = ladder.findIndex((l) => l.id === id);
  return i > 0 ? ladder[i - 1]!.id : undefined;
}

/**
 * Steady auto-tuning from graded sheets at the *current* level + difficulty only, so a
 * change resets the evidence and one odd sheet can't swing things:
 *  - 3 in a row ≥ 90% (and within ~target time when timed) → next level, difficulty −2
 *  - last 2 < 60% → difficulty −1 (or the previous level when already at 1)
 *  - last 2 reviews both say "too easy" / "too hard" → difficulty ±1
 */
export function decideAdjustment(subject: SubjectId, progress: SubjectProgress, current: Settings, targetMinutes?: number): Decision | undefined {
  if (NOT_AUTO_TUNED.has(subject)) return undefined;
  const here = progress.scores.filter((s) => s.level === current.level && s.difficulty === current.difficulty);
  const last3 = here.slice(-3);
  const last2 = here.slice(-2);

  if (last3.length === 3 && last3.every((s) => pct(s) >= 0.9)) {
    const timed = last3.filter((s) => s.minutes !== undefined);
    const fast = targetMinutes === undefined || timed.every((s) => (s.minutes ?? 0) <= targetMinutes * 1.2);
    if (fast) {
      const next = nextLevel(subject, current.level);
      if (next) return { to: { level: next.id, difficulty: Math.max(1, current.difficulty - 2) }, reason: `3 sheets in a row at 90%+ at ${current.level} → moved up to ${next.title}` };
      if (current.difficulty < 10) return { to: { ...current, difficulty: current.difficulty + 1 }, reason: "3 sheets in a row at 90%+ at the top level → harder" };
    }
  }
  if (last2.length === 2 && last2.every((s) => pct(s) < 0.6)) {
    if (current.difficulty > 1) return { to: { ...current, difficulty: current.difficulty - 1 }, reason: "last 2 sheets under 60% → a bit easier" };
    const prev = previousLevel(subject, current.level);
    if (prev) return { to: { level: prev, difficulty: 5 }, reason: `last 2 sheets under 60% at the easiest setting → back to ${findLevel(subject, prev)?.title}` };
  }
  if (last2.length === 2 && last2.every((s) => s.signal === 1) && current.difficulty < 10) {
    return { to: { ...current, difficulty: clampDifficulty(current.difficulty + 1) }, reason: "graded as too easy twice in a row → harder" };
  }
  if (last2.length === 2 && last2.every((s) => s.signal === -1) && current.difficulty > 1) {
    return { to: { ...current, difficulty: clampDifficulty(current.difficulty - 1) }, reason: "graded as too hard twice in a row → easier" };
  }
  return undefined;
}
