/** Difficulty is a 1-10 knob set by the parent per child per subject. */
export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 10;

export function clampDifficulty(d: number): number {
  return Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, d));
}

/** Linear map of difficulty 1..10 onto [lo, hi] (works for descending ranges too). */
export function scaleFloat(d: number, lo: number, hi: number): number {
  const t = (clampDifficulty(d) - MIN_DIFFICULTY) / (MAX_DIFFICULTY - MIN_DIFFICULTY);
  return lo + t * (hi - lo);
}

/** Integer version of {@link scaleFloat}. */
export function scale(d: number, lo: number, hi: number): number {
  return Math.round(scaleFloat(d, lo, hi));
}
