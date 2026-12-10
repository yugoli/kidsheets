import { clampDifficulty } from "../core/difficulty.js";
import type { SubjectId } from "../core/schema.js";
import { findLevel, levelsFor, nextLevel } from "../curriculum/ladders.js";
import type { ScoreEntry, SubjectProgress } from "../progress/store.js";
import { CHALLENGE_RULES, itemCount, setChallenge, type Challenge } from "./challenge.js";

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

/**
 * Sheet set key: "M-ADDSUB20 · 001", "M-ADDSUB20-SPLIT · 001", and "M-ADDSUB20-THINK · 001"
 * all belong to set "001" (one day's math sheets), so a single day can't trigger 3-in-a-row mastery.
 */
function sheetSetKey(s: ScoreEntry): string {
  const m = /(\d+)\s*$/.exec(s.code);
  return m ? `${s.level}#${m[1]!.padStart(3, "0")}` : s.code;
}

function previousLevel(subject: SubjectId, id: string): string | undefined {
  const ladder = levelsFor(subject);
  const i = ladder.findIndex((l) => l.id === id);
  return i > 0 ? ladder[i - 1]!.id : undefined;
}

/**
 * Steady auto-tuning from graded sheets at the *current* level, difficulty and adjustment epoch only,
 * so returning to a previous setting starts fresh and one odd sheet can't swing things:
 *  - 3 distinct sheet sets in a row with every graded sheet ≥ 90% (and within ~target time) → next level, difficulty −2
 *  - last 2 sheets < 60% → difficulty −1 (or the previous level when already at 1)
 *  - last 2 sheet sets both measure "too easy" / "too hard" (see setChallenge) → difficulty ±1
 */
export function decideAdjustment(subject: SubjectId, progress: SubjectProgress, current: Settings, targetMinutes?: number): Decision | undefined {
  if (NOT_AUTO_TUNED.has(subject)) return undefined;
  const epoch = progress.epoch ?? 0;
  const here = progress.scores.filter((s) => (s.epoch ?? 0) === epoch && s.level === current.level && s.difficulty === current.difficulty);

  // Group by sheet set in chronological order of last appearance so companion sheets (drill + split + reasoning)
  // count as one day's set and a weak companion blocks premature advancement.
  const sets = new Map<string, ScoreEntry[]>();
  for (const s of here) {
    const k = sheetSetKey(s);
    const list = sets.get(k) ?? [];
    sets.delete(k);
    sets.set(k, [...list, s]);
  }
  const last3Sets = [...sets.values()].slice(-3);
  const last2 = here.slice(-2);

  if (last3Sets.length === 3 && last3Sets.every((group) => group.every((s) => pct(s) >= 0.9))) {
    const allInSets = last3Sets.flat();
    const timed = allInSets.filter((s) => s.minutes !== undefined);
    const fast = timed.every((s) => {
      const limit = s.targetMinutes ?? targetMinutes;
      return limit === undefined || (s.minutes ?? 0) <= limit * 1.2;
    });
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
  const last2Sets = [...sets.values()].slice(-2);
  if (last2Sets.length === 2) {
    const items = itemCount(last2Sets.flat());
    const both = (c: Challenge) => last2Sets.every((group) => setChallenge(group) === c);
    if (both("too-easy") && items >= CHALLENGE_RULES.easyMinItems && current.difficulty < 10) {
      return { to: { ...current, difficulty: clampDifficulty(current.difficulty + 1) }, reason: "too easy twice in a row (no mistakes) → harder" };
    }
    if (both("too-hard") && items >= CHALLENGE_RULES.hardMinItems && current.difficulty > 1) {
      return { to: { ...current, difficulty: clampDifficulty(current.difficulty - 1) }, reason: `too hard twice in a row (under ${CHALLENGE_RULES.hardScore * 100}% right) → easier` };
    }
  }
  return undefined;
}
