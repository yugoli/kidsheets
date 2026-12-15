import { scale } from "../../core/difficulty.js";
import type { Rng } from "../../core/rng.js";
import { LADDERS } from "../../curriculum/ladders.js";

/**
 * "Break it apart" problems: split numbers into tens and ones (or into a ten and the rest),
 * then do the easy sums, e.g. 47 + 57 = 40 + 50 + 7 + 7 = 40 + 50 + 10 + 4 = 104.
 * Pure data, no HTML.
 */
export type SplitOp = "+" | "−";
export type Token = number | SplitOp;
export type Line = readonly Token[];

export type SplitKind = "make-ten" | "teen" | "sub-ten" | "tens" | "tens-carry" | "tens-sub" | "tens-borrow";

type Pair = readonly [number, number];

/**
 * The branch picture drawn beside the equation lines: which numbers split into which parts.
 * `join` gathers the two ones digits into their sum (split again into a ten and the rest);
 * `splitBOnes` splits the ones being taken away so the first part lands on a ten.
 */
export interface Diagram {
  readonly splitA?: Pair;
  readonly splitB?: Pair;
  readonly join?: { readonly value: number; readonly parts?: Pair };
  readonly splitBOnes?: Pair;
}

export interface SplitProblem {
  readonly kind: SplitKind;
  readonly a: number;
  readonly op: SplitOp;
  readonly b: number;
  /** Each line equals the answer; the last line is the answer itself. */
  readonly lines: readonly Line[];
  readonly diagram: Diagram;
  readonly answer: number;
}

/** Easiest to hardest. */
const KIND_ORDER: readonly SplitKind[] = ["make-ten", "teen", "sub-ten", "tens", "tens-sub", "tens-carry", "tens-borrow"];

const tensOf = (n: number) => n - (n % 10);
const onesOf = (n: number) => n % 10;
const sumLine = (parts: readonly number[]): Line => parts.flatMap((p, i): Token[] => (i === 0 ? [p] : ["+", p]));

export function lineText(line: Line): string {
  return line.join(" ");
}

/** Left-to-right value of a line like [40, "+", 50, "+", 7]. */
export function evalLine(line: Line): number {
  let total = Number(line[0]);
  for (let i = 1; i + 1 < line.length; i += 2) total = line[i] === "+" ? total + Number(line[i + 1]) : total - Number(line[i + 1]);
  return total;
}

/** Drop a line that repeats the one before it (e.g. when there is nothing to regroup). */
const dedupe = (lines: readonly Line[]): Line[] => lines.filter((l, i) => i === 0 || lineText(l) !== lineText(lines[i - 1]!));

function addChain(a: number, b: number): Line[] | null {
  const sum = a + b;
  if (a < 10 && b < 10) {
    if (sum <= 10) return null;
    const big = Math.max(a, b);
    const rest = sum - 10;
    return [[big, "+", 10 - big, "+", rest], [10, "+", rest], [sum]];
  }
  const tens = [tensOf(a), tensOf(b)].filter((t) => t > 0);
  const ones = [onesOf(a), onesOf(b)].filter((o) => o > 0);
  const onesSum = onesOf(a) + onesOf(b);
  const tensSum = tensOf(a) + tensOf(b);
  const second = onesSum >= 10 ? sumLine([...tens, 10, ...(onesSum > 10 ? [onesSum - 10] : [])]) : sumLine([tensSum, ...(onesSum > 0 ? [onesSum] : [])]);
  return dedupe([sumLine([...tens, ...ones]), second, [sum]]);
}

function subChain(a: number, b: number): Line[] | null {
  if (b > a || a < 10) return null;
  const diff = a - b;
  if (b < 10) {
    const oa = onesOf(a);
    if (oa === 0) return [[a, "−", b], [diff]];
    if (b > oa) return [[a, "−", oa, "−", b - oa], [a - oa, "−", b - oa], [diff]];
    return dedupe([[tensOf(a), "+", oa, "−", b], [tensOf(a), "+", oa - b], [diff]]);
  }
  const mid = a - tensOf(b);
  const ob = onesOf(b);
  if (ob === 0) return [[a, "−", tensOf(b)], [diff]];
  const lines: Line[] = [[a, "−", tensOf(b), "−", ob], [mid, "−", ob]];
  const om = onesOf(mid);
  if (ob > om && om > 0) lines.push([mid - om, "−", ob - om]);
  return [...lines, [diff]];
}

/** The split-and-combine chain for a + b or a − b, or null when there is nothing to split. */
export function splitChain(a: number, op: SplitOp, b: number): Line[] | null {
  return op === "+" ? addChain(a, b) : subChain(a, b);
}

/** Tens and ones, or nothing when there is only one of them. */
const tensOnes = (n: number): Pair | undefined => (n >= 10 && onesOf(n) > 0 ? [tensOf(n), onesOf(n)] : undefined);

function addDiagram(a: number, b: number): Diagram {
  if (a < 10 && b < 10) {
    const big = Math.max(a, b);
    const parts: Pair = [10 - big, a + b - 10];
    return a < b ? { splitA: parts } : { splitB: parts };
  }
  const onesSum = onesOf(a) + onesOf(b);
  const join = onesOf(a) > 0 && onesOf(b) > 0 && onesSum >= 10 ? { value: onesSum, ...(onesSum > 10 ? { parts: [10, onesSum - 10] as Pair } : {}) } : undefined;
  const splitA = tensOnes(a);
  const splitB = tensOnes(b);
  return { ...(splitA ? { splitA } : {}), ...(splitB ? { splitB } : {}), ...(join ? { join } : {}) };
}

function subDiagram(a: number, b: number): Diagram {
  const oa = onesOf(a);
  if (b < 10) {
    if (oa === 0) return {};
    return b > oa ? { splitB: [oa, b - oa] } : { splitA: [tensOf(a), oa] };
  }
  const splitB = tensOnes(b);
  if (!splitB) return {};
  const om = onesOf(a - tensOf(b));
  return splitB[1] > om && om > 0 ? { splitB, splitBOnes: [om, splitB[1] - om] } : { splitB };
}

/** Branch picture for a + b or a − b (assumes {@link splitChain} is non-null). */
export function diagramFor(a: number, op: SplitOp, b: number): Diagram {
  return op === "+" ? addDiagram(a, b) : subDiagram(a, b);
}

function kindOf(a: number, op: SplitOp, b: number): SplitKind {
  if (op === "+") {
    if (a < 10 && b < 10) return "make-ten";
    if (a < 20 && b < 10) return "teen";
    return onesOf(a) + onesOf(b) >= 10 ? "tens-carry" : "tens";
  }
  if (b < 10) return "sub-ten";
  return onesOf(b) > onesOf(a) ? "tens-borrow" : "tens-sub";
}

const withOnes = (rng: Rng, loTens: number, hiTens: number) => rng.int(loTens, hiTens) * 10 + rng.int(1, 9);

/** Random numbers for one problem of a kind. */
function makeFor(kind: SplitKind, rng: Rng): [number, SplitOp, number] {
  for (;;) {
    switch (kind) {
      case "make-ten": {
        const big = rng.int(6, 9);
        const small = rng.int(11 - big, 9);
        return rng.chance(0.5) ? [big, "+", small] : [small, "+", big];
      }
      case "teen": {
        const a = rng.int(11, 18);
        return [a, "+", rng.int(1, 9 - onesOf(a))];
      }
      case "sub-ten": {
        const a = rng.int(11, 18);
        return [a, "−", rng.int(onesOf(a) + 1, 9)];
      }
      case "tens":
      case "tens-carry": {
        const a = withOnes(rng, 1, 7);
        const b = withOnes(rng, 1, 7);
        if (kindOf(a, "+", b) === kind) return [a, "+", b];
        break;
      }
      case "tens-sub":
      case "tens-borrow": {
        const a = withOnes(rng, 3, 9);
        const b = withOnes(rng, 1, Math.floor(a / 10) - 1);
        if (kindOf(a, "−", b) === kind) return [a, "−", b];
        break;
      }
    }
  }
}

const mathIndex = (levelId: string) => LADDERS.math.findIndex((l) => l.id === levelId);
const TO_20 = mathIndex("M-ADDSUB20");

/** Split sheets start once a child adds and subtracts within 20. */
export function splitApplies(levelId: string): boolean {
  return mathIndex(levelId) >= TO_20;
}

function kindsFor(levelId: string, d: number): SplitKind[] {
  if (mathIndex(levelId) === TO_20) {
    return ["make-ten", "teen", ...(d >= 4 ? ["sub-ten" as const] : []), ...(d >= 6 ? ["tens" as const] : []), ...(d >= 7 ? ["tens-carry" as const] : []), ...(d >= 9 ? ["tens-sub" as const] : [])];
  }
  return [...(d < 6 ? ["make-ten" as const] : []), "tens", "tens-sub", ...(d >= 4 ? ["tens-carry" as const] : []), ...(d >= 6 ? ["tens-borrow" as const] : [])];
}

/** Hardest kind available at this level and difficulty (used for the worked example). */
export function hardestKind(levelId: string, d: number): SplitKind {
  const kinds = kindsFor(levelId, d);
  return kinds.reduce((best, k) => (KIND_ORDER.indexOf(k) > KIND_ORDER.indexOf(best) ? k : best), kinds[0]!);
}

export function makeProblem(a: number, op: SplitOp, b: number): SplitProblem | null {
  const lines = splitChain(a, op, b);
  return lines ? { kind: kindOf(a, op, b), a, op, b, lines, diagram: diagramFor(a, op, b), answer: op === "+" ? a + b : a - b } : null;
}

/** Facts missed on earlier sheets ("12-9", "8+7") that are worth splitting. */
function focusProblems(focus: readonly string[]): SplitProblem[] {
  return focus.flatMap((token) => {
    const m = /^(\d{1,2})\s*([+-])\s*(\d{1,2})$/.exec(token.trim());
    const p = m ? makeProblem(Number(m[1]), m[2] === "+" ? "+" : "−", Number(m[3])) : null;
    return p ? [p] : [];
  });
}

/** Identifies a problem: "78+66". */
export const problemKey = (p: Pick<SplitProblem, "a" | "op" | "b">): string => `${p.a}${p.op}${p.b}`;

/**
 * How a problem feels to split, so a day's problems don't blur together: adding = kind + the ones total
 * (78+66 and 77+47 both make "10 + 4"); subtracting = kind + the ones taken away (17−9 and 18−9 both take 9)
 * and, when it crosses a ten, what is left to take from the ten (17−9 and 15−7 both end "10 − 2").
 */
export function shapeKeys(p: Pick<SplitProblem, "kind" | "a" | "op" | "b">): string[] {
  if (p.op === "+") return [`${p.kind}:+${onesOf(p.a) + onesOf(p.b)}`];
  const rest = onesOf(p.b) - onesOf(p.a);
  return [`${p.kind}:−${onesOf(p.b)}`, ...(rest > 0 ? [`${p.kind}:rest${rest}`] : [])];
}

/** After this many tries a repeated shape is allowed (never a repeated problem), so small ranges still fill a sheet. */
const SHAPE_TRIES = 300;
const MAX_TRIES = 400;

export function splitProblems(opts: {
  levelId: string;
  difficulty: number;
  rng: Rng;
  focus: readonly string[];
  /** Override problem count (e.g. continuation split sheets without a worked example fit more). */
  count?: number;
  /** Problem and shape keys already used today (problemKey / shapeKey); these are skipped. */
  avoid?: ReadonlySet<string>;
  /** Problem keys used on earlier days of the same packet; skipped for fresh problems while space allows. */
  recent?: ReadonlySet<string>;
}): SplitProblem[] {
  const { levelId, difficulty: d, rng } = opts;
  const avoid = opts.avoid ?? new Set<string>();
  const recent = opts.recent ?? new Set<string>();
  const count = opts.count ?? scale(d, 3, 4);
  const review = focusProblems(opts.focus)
    .filter((p) => !avoid.has(problemKey(p)))
    .slice(0, 2);
  // Hardest kinds first so every kind appears once before any repeats; extras go to the hardest.
  const kinds = [...kindsFor(levelId, d)].sort((x, y) => KIND_ORDER.indexOf(y) - KIND_ORDER.indexOf(x));
  const seen = new Set([...avoid, ...review.map(problemKey), ...review.flatMap(shapeKeys)]);
  const fresh: SplitProblem[] = [];
  for (let i = 0, tries = 0; fresh.length < count - review.length && tries < MAX_TRIES; tries++) {
    const [a, op, b] = makeFor(kinds[i % kinds.length]!, rng);
    const p = makeProblem(a, op, b);
    if (!p || seen.has(problemKey(p))) continue;
    if (tries < SHAPE_TRIES && (recent.has(problemKey(p)) || shapeKeys(p).some((k) => seen.has(k)))) continue;
    [problemKey(p), ...shapeKeys(p)].forEach((k) => seen.add(k));
    fresh.push(p);
    i++;
  }
  return [...review, ...fresh].sort((x, y) => KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind));
}
