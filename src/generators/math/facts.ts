import { scale } from "../../core/difficulty.js";
import type { Rng } from "../../core/rng.js";

/** Pure problem builders. No HTML here so they are easy to test. */

export interface Fact {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly op: "+" | "-";
  /** Which slot the child fills in. */
  readonly missing: "a" | "b" | "c";
}

export type ArithOp = "add" | "sub" | "mixed";

export interface UniqueOptions {
  readonly attempts?: number;
  /** Keys that must not be generated (e.g. focus facts already placed on this sheet). */
  readonly avoid?: ReadonlySet<string>;
  /** Keys used on earlier days of the same packet — skipped while space allows, then relaxed. */
  readonly preferAvoid?: ReadonlySet<string>;
}

/** Generate up to `count` items, skipping duplicates and recent packet items when the space allows it. */
function unique<T>(count: number, make: () => T, key: (t: T) => string, opts: UniqueOptions = {}): T[] {
  const attempts = opts.attempts ?? count * 20;
  const { avoid, preferAvoid } = opts;
  const seen = new Set<string>();
  const out: T[] = [];
  if (preferAvoid && preferAvoid.size > 0) {
    for (let i = 0; i < attempts && out.length < count; i++) {
      const item = make();
      const k = key(item);
      if (!seen.has(k) && !avoid?.has(k) && !preferAvoid.has(k)) {
        seen.add(k);
        out.push(item);
      }
    }
  }
  for (let i = 0; i < attempts && out.length < count; i++) {
    const item = make();
    const k = key(item);
    if (!seen.has(k) && !avoid?.has(k)) {
      seen.add(k);
      out.push(item);
    }
  }
  // Space too small for all-unique: allow repeats (Kumon repetition is fine).
  while (out.length < count) out.push(make());
  return out;
}

export function arithFacts(opts: {
  op: ArithOp;
  max: number;
  difficulty: number;
  rng: Rng;
  count?: number;
  avoid?: ReadonlySet<string>;
  preferAvoid?: ReadonlySet<string>;
}): Fact[] {
  const { op, max, difficulty: d, rng } = opts;
  const count = opts.count ?? scale(d, 10, 30);
  const bMax = Math.max(1, scale(d, 2, max));
  const missingChance = d >= 7 ? scale(d, 15, 45) / 100 : 0;

  const make = (): Fact => {
    const isAdd = op === "add" || (op === "mixed" && rng.chance(0.5));
    const missing: Fact["missing"] = rng.chance(missingChance) ? rng.pick(["a", "b"] as const) : "c";
    // Zeros are allowed but rare (Kumon practices +0 briefly, then moves on).
    const lo = rng.chance(0.08) ? 0 : 1;
    if (isAdd) {
      const b = rng.int(lo, Math.min(bMax, max - 1));
      const a = rng.int(lo, max - b);
      return { a, b, c: a + b, op: "+", missing };
    }
    const b = rng.int(lo, Math.min(bMax, max - 1));
    const a = rng.int(Math.max(b, 1), max);
    return { a, b, c: a - b, op: "-", missing };
  };
  return unique(count, make, (f) => `${f.a}${f.op}${f.b}`, { avoid: opts.avoid, preferAvoid: opts.preferAvoid });
}

export interface TwoDigit {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly op: "+" | "-";
}

export function twoDigitProblems(difficulty: number, rng: Rng, preferAvoid?: ReadonlySet<string>): TwoDigit[] {
  const d = difficulty;
  const count = scale(d, 8, 20);
  const regroup = d >= 6;
  const bTwoDigit = d >= 3;
  const make = (): TwoDigit => {
    const op = rng.chance(d >= 4 ? 0.5 : 0.25) ? "-" : "+";
    for (;;) {
      const a = rng.int(10, 99);
      const b = bTwoDigit ? rng.int(10, 99) : rng.int(1, 9);
      if (op === "+") {
        const carries = (a % 10) + (b % 10) >= 10;
        if (a + b <= 99 && (regroup || !carries)) return { a, b, c: a + b, op };
      } else {
        const borrows = a % 10 < b % 10;
        if (a >= b && (regroup || !borrows)) return { a, b, c: a - b, op };
      }
    }
  };
  return unique(count, make, (p) => `${p.a}${p.op}${p.b}`, { preferAvoid });
}

export interface Bond {
  readonly whole: number;
  readonly partA: number;
  readonly partB: number;
  readonly hidden: "whole" | "partA" | "partB";
}

export function bondProblems(difficulty: number, rng: Rng, preferAvoid?: ReadonlySet<string>): Bond[] {
  const d = difficulty;
  const maxWhole = d >= 9 ? 20 : scale(d, 5, 10);
  const make = (): Bond => {
    const whole = d >= 6 && rng.chance(0.4) ? 10 : rng.int(2, maxWhole);
    const partA = rng.int(0, whole);
    const hidden = d >= 4 ? rng.pick(["whole", "partA", "partB"] as const) : "partB";
    return { whole, partA, partB: whole - partA, hidden };
  };
  return unique(scale(d, 6, 12), make, (b) => `${b.whole}-${b.partA}-${b.hidden}`, { preferAvoid });
}

export interface SequenceRow {
  readonly full: readonly number[];
  readonly cells: readonly (number | null)[];
  readonly answers: readonly number[];
}

export function sequenceRows(difficulty: number, rng: Rng, preferAvoid?: ReadonlySet<string>): SequenceRow[] {
  const d = difficulty;
  const len = 6;
  const max = scale(d, 10, 100);
  const steps = [1, ...(d >= 7 ? [-1] : []), ...(d >= 8 ? [2] : []), ...(d >= 9 ? [5] : []), ...(d >= 10 ? [10] : [])];
  const blanksPerRow = scale(d, 1, 3);
  const make = (): SequenceRow => {
    const step = rng.pick(steps);
    const span = Math.abs(step) * (len - 1);
    const lo = step > 0 ? 0 : span;
    const hi = step > 0 ? Math.max(0, max - span) : Math.max(span, max);
    const start = Math.abs(step) >= 5 ? Math.round(rng.int(lo, hi) / step) * step : rng.int(lo, hi);
    const full = Array.from({ length: len }, (_, i) => start + i * step);
    // Always show the first number so the pattern is anchored.
    const blankIdx = new Set(rng.sample([1, 2, 3, 4, 5], blanksPerRow));
    const cells = full.map((v, i) => (blankIdx.has(i) ? null : v));
    return { full, cells, answers: full.filter((_, i) => blankIdx.has(i)) };
  };
  return unique(scale(d, 6, 10), make, (r) => r.full.join(","), { preferAvoid });
}

export interface Compare {
  readonly left: number;
  readonly right: number;
  readonly answer: ">" | "<" | "=";
}

export function compareProblems(difficulty: number, rng: Rng, preferAvoid?: ReadonlySet<string>): Compare[] {
  const d = difficulty;
  const max = d <= 4 ? scale(d, 5, 10) : scale(d, 10, 100);
  const make = (): Compare => {
    const left = rng.int(1, max);
    const right = rng.chance(0.15) ? left : rng.int(1, max);
    return { left, right, answer: left > right ? ">" : left < right ? "<" : "=" };
  };
  return unique(scale(d, 6, 12), make, (p) => `${Math.min(p.left, p.right)}:${Math.max(p.left, p.right)}`, { preferAvoid });
}

export interface Groups {
  readonly groups: number;
  readonly size: number;
  readonly answer: number;
  readonly form: "picture" | "skip" | "fact";
}

export function groupProblems(difficulty: number, rng: Rng, preferAvoid?: ReadonlySet<string>): Groups[] {
  const d = difficulty;
  const form: Groups["form"] = d <= 3 ? "picture" : d <= 6 ? "skip" : "fact";
  const sizes = d <= 6 ? [2, 5, 10] : d <= 8 ? [2, 3, 5, 10] : [2, 3, 4, 5, 10];
  const maxGroups = form === "picture" ? 4 : scale(d, 5, 10);
  const make = (): Groups => {
    const size = form === "picture" ? rng.int(2, 4) : rng.pick(sizes);
    const groups = rng.int(2, maxGroups);
    return { groups, size, answer: groups * size, form };
  };
  return unique(scale(d, 6, 15), make, (g) => `${g.groups}x${g.size}`, { preferAvoid });
}
