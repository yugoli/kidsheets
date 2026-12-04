import { scale } from "../../core/difficulty.js";
import type { Rng } from "../../core/rng.js";

/** Pure problem builders for upper-elementary math levels (steps 12–17). No HTML here. */

function unique<T>(count: number, make: () => T, key: (t: T) => string, attempts = count * 25): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (let i = 0; i < attempts && out.length < count; i++) {
    const item = make();
    const k = key(item);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(item);
    }
  }
  while (out.length < count) out.push(make());
  return out;
}

/* ── 1. Three-digit column addition & subtraction ────────────────────────── */

export interface ThreeDigit {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly op: "+" | "-";
}

function regroupsAdd(a: number, b: number): number {
  const c1 = (a % 10) + (b % 10) >= 10 ? 1 : 0;
  const c2 = Math.floor((a % 100) / 10) + Math.floor((b % 100) / 10) + c1 >= 10 ? 1 : 0;
  return c1 + c2;
}

function regroupsSub(a: number, b: number): number {
  const b1 = a % 10 < b % 10 ? 1 : 0;
  const b2 = Math.floor((a % 100) / 10) - b1 < Math.floor((b % 100) / 10) ? 1 : 0;
  return b1 + b2;
}

export function threeDigitProblems(difficulty: number, rng: Rng): ThreeDigit[] {
  const d = difficulty;
  const count = scale(d, 8, 16);
  const allowRegroup = d >= 6;
  const bThreeDigit = d >= 4;
  const make = (): ThreeDigit => {
    const op: "+" | "-" = rng.chance(d >= 4 ? 0.5 : 0.3) ? "-" : "+";
    for (let tries = 0; tries < 400; tries++) {
      // At d >= 8, sometimes force a zero in the tens place for subtraction across zero.
      const zeroTens = op === "-" && d >= 8 && rng.chance(0.35);
      const a = zeroTens ? rng.int(3, 9) * 100 + rng.int(0, 7) : rng.int(110, 989);
      const b = bThreeDigit ? rng.int(101, 888) : rng.int(11, 98);
      if (op === "+") {
        if (a + b > 999) continue;
        const r = regroupsAdd(a, b);
        if (!allowRegroup && r > 0) continue;
        if (d >= 8 && r === 0 && tries < 120) continue;
        return { a, b, c: a + b, op };
      } else {
        if (a - b < 10) continue;
        const r = regroupsSub(a, b);
        if (!allowRegroup && r > 0) continue;
        if (d >= 8 && r === 0 && tries < 120) continue;
        return { a, b, c: a - b, op };
      }
    }
    return op === "+" ? { a: 234, b: 125, c: 359, op: "+" } : { a: 542, b: 218, c: 324, op: "-" };
  };
  return unique(count, make, (p) => `${p.a}${p.op}${p.b}`);
}

/* ── 2. Multiplication facts ─────────────────────────────────────────────── */

export interface MultFact {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly missing: "a" | "b" | "c";
  readonly array: boolean;
}

/** Parse focus tokens like "6x7", "6×7", "6*7" into multiplication facts. */
export function focusMultFacts(focus: readonly string[]): MultFact[] {
  return focus.flatMap((token): MultFact[] => {
    const m = /^(\d{1,2})\s*[x×*]\s*(\d{1,2})$/i.exec(token.trim());
    if (!m) return [];
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a < 1 || a > 12 || b < 1 || b > 12) return [];
    return [{ a, b, c: a * b, missing: "c", array: false }];
  });
}

export function multProblems(difficulty: number, rng: Rng, focus: readonly string[] = []): MultFact[] {
  const d = difficulty;
  const array = d <= 3;
  const count = array ? scale(d, 6, 9) : scale(d, 16, 30);
  const maxFactor = d <= 3 ? 5 : d <= 6 ? 7 : d <= 8 ? 10 : 12;
  const minFactor = d >= 8 ? 3 : 2;
  const missingChance = d >= 7 ? scale(d, 20, 40) / 100 : 0;

  const make = (): MultFact => {
    const a = rng.int(minFactor, maxFactor);
    const b = rng.int(2, maxFactor);
    const missing: MultFact["missing"] = !array && rng.chance(missingChance) ? rng.pick(["a", "b"] as const) : "c";
    return { a, b, c: a * b, missing, array };
  };
  const generated = unique(count, make, (f) => `${f.a}x${f.b}${f.missing}`);
  const review = focusMultFacts(focus)
    .map((f) => ({ ...f, array: array && f.a <= 6 && f.b <= 6 }))
    .slice(0, Math.floor(count / 3));
  return rng.shuffle([...review, ...generated.slice(review.length)]);
}

/* ── 3. Division & equal sharing ─────────────────────────────────────────── */

export interface DivFact {
  readonly dividend: number;
  readonly divisor: number;
  readonly quotient: number;
  readonly remainder: number;
  readonly missing: "quotient" | "dividend" | "divisor";
  readonly visual: boolean;
}

/** Parse focus tokens like "56/7" or "56÷7" into exact division facts. */
export function focusDivFacts(focus: readonly string[]): DivFact[] {
  return focus.flatMap((token): DivFact[] => {
    const m = /^(\d{1,3})\s*[/÷]\s*(\d{1,2})$/.exec(token.trim());
    if (!m) return [];
    const dividend = Number(m[1]);
    const divisor = Number(m[2]);
    if (divisor < 2 || divisor > 12 || dividend < divisor || dividend % divisor !== 0) return [];
    return [{ dividend, divisor, quotient: dividend / divisor, remainder: 0, missing: "quotient", visual: false }];
  });
}

export function divProblems(difficulty: number, rng: Rng, focus: readonly string[] = []): DivFact[] {
  const d = difficulty;
  const visual = d <= 3;
  const count = visual ? scale(d, 6, 8) : d >= 9 ? scale(d, 16, 20) : scale(d, 15, 24);
  const maxDiv = d <= 3 ? 5 : d <= 6 ? 7 : 10;
  const maxQuot = d <= 3 ? 5 : d <= 6 ? 9 : 10;
  const missingChance = d >= 7 && d <= 8 ? 0.25 : d >= 9 ? 0.15 : 0;
  const remainderChance = d >= 9 ? 0.5 : 0;

  const make = (): DivFact => {
    const divisor = rng.int(2, maxDiv);
    const quotient = rng.int(2, maxQuot);
    if (!visual && rng.chance(remainderChance)) {
      const remainder = rng.int(1, divisor - 1);
      return { dividend: divisor * quotient + remainder, divisor, quotient, remainder, missing: "quotient", visual: false };
    }
    const missing: DivFact["missing"] = !visual && rng.chance(missingChance) ? rng.pick(["dividend", "divisor"] as const) : "quotient";
    return { dividend: divisor * quotient, divisor, quotient, remainder: 0, missing, visual };
  };
  const generated = unique(count, make, (f) => `${f.dividend}/${f.divisor}${f.missing}`);
  const review = focusDivFacts(focus)
    .map((f) => ({ ...f, visual: visual && f.dividend <= 25 }))
    .slice(0, Math.floor(count / 3));
  return rng.shuffle([...review, ...generated.slice(review.length)]);
}

/* ── 4. Telling time & elapsed time ──────────────────────────────────────── */

export type TimeProblem =
  | { readonly kind: "read"; readonly hour: number; readonly minute: number; readonly answer: string }
  | { readonly kind: "after"; readonly hour: number; readonly minute: number; readonly addMinutes: number; readonly answer: string }
  | {
      readonly kind: "elapsed";
      readonly startHour: number;
      readonly startMinute: number;
      readonly endHour: number;
      readonly endMinute: number;
      readonly elapsedMinutes: number;
      readonly answer: string;
    };

export function formatTime(hour: number, minute: number): string {
  const h = ((hour - 1) % 12 + 12) % 12 + 1;
  return `${h}:${String(minute).padStart(2, "0")}`;
}

export function addTime(hour: number, minute: number, deltaMin: number): { hour: number; minute: number } {
  const total = ((hour % 12) * 60 + minute + deltaMin) % 720;
  const normalized = (total + 720) % 720;
  const h = Math.floor(normalized / 60);
  return { hour: h === 0 ? 12 : h, minute: normalized % 60 };
}

export function timeProblems(difficulty: number, rng: Rng): TimeProblem[] {
  const d = difficulty;
  const count = d <= 2 ? 6 : d <= 6 ? 9 : 6;
  const minutePool = (step: number) => Array.from({ length: 60 / step }, (_, i) => i * step);

  const make = (): TimeProblem => {
    const hour = rng.int(1, 12);
    if (d <= 2) {
      const minute = rng.pick(d === 1 ? [0] : [0, 30]);
      return { kind: "read", hour, minute, answer: formatTime(hour, minute) };
    }
    if (d <= 4) {
      const minute = rng.pick([0, 15, 30, 45]);
      return { kind: "read", hour, minute, answer: formatTime(hour, minute) };
    }
    if (d <= 6) {
      const minute = rng.pick(minutePool(5));
      return { kind: "read", hour, minute, answer: formatTime(hour, minute) };
    }
    if (d <= 8) {
      if (rng.chance(0.5)) {
        const minute = rng.int(0, 59);
        return { kind: "read", hour, minute, answer: formatTime(hour, minute) };
      }
      const minute = rng.pick(minutePool(5));
      const addMinutes = rng.pick([15, 20, 25, 30, 40, 45]);
      const end = addTime(hour, minute, addMinutes);
      return { kind: "after", hour, minute, addMinutes, answer: formatTime(end.hour, end.minute) };
    }
    // d 9..10: elapsed time + after crossing the hour
    if (rng.chance(0.5)) {
      const minute = rng.pick([20, 25, 30, 35, 40, 45, 50, 55]);
      const addMinutes = rng.pick([20, 25, 30, 35, 40, 45, 50]);
      const end = addTime(hour, minute, addMinutes);
      return { kind: "after", hour, minute, addMinutes, answer: formatTime(end.hour, end.minute) };
    }
    const startMinute = rng.pick(minutePool(5));
    const elapsedMinutes = rng.pick([15, 20, 25, 30, 35, 40, 45, 50, 55]);
    const end = addTime(hour, startMinute, elapsedMinutes);
    return {
      kind: "elapsed",
      startHour: hour,
      startMinute,
      endHour: end.hour,
      endMinute: end.minute,
      elapsedMinutes,
      answer: `${elapsedMinutes} min`,
    };
  };

  return unique(count, make, (p) =>
    p.kind === "elapsed"
      ? `e:${p.startHour}:${p.startMinute}+${p.elapsedMinutes}`
      : p.kind === "after"
        ? `a:${p.hour}:${p.minute}+${p.addMinutes}`
        : `r:${p.hour}:${p.minute}`,
  );
}

/* ── 5. Coins & money ────────────────────────────────────────────────────── */

export type Coin = 1 | 5 | 10 | 25 | 100;

export interface MoneyItem {
  readonly name: string;
  readonly cents: number;
}

export type MoneyProblem =
  | { readonly kind: "count"; readonly coins: readonly Coin[]; readonly cents: number; readonly answer: string }
  | { readonly kind: "change"; readonly paidCents: number; readonly items: readonly MoneyItem[]; readonly changeCents: number; readonly answer: string };

export function formatMoney(cents: number): string {
  if (cents < 100) return `${cents}¢`;
  return `$${(cents / 100).toFixed(2)}`;
}

const SHOP_ITEMS: readonly string[] = ["apple", "pencil", "sticker", "eraser", "yo-yo", "book", "ball", "muffin", "crayon", "notebook"];

export function moneyProblems(difficulty: number, rng: Rng): MoneyProblem[] {
  const d = difficulty;
  const count = d <= 6 ? 6 : 8;

  const makeCount = (pool: readonly Coin[], minN: number, maxN: number, sortCoins: boolean): MoneyProblem => {
    const n = rng.int(minN, maxN);
    const coins = Array.from({ length: n }, () => rng.pick(pool));
    // Ensure at most two $1 bills so drawing stays compact.
    const capped = coins.reduce<Coin[]>((acc, c) => {
      if (c === 100 && acc.filter((x) => x === 100).length >= 2) return [...acc, 25];
      return [...acc, c];
    }, []);
    if (sortCoins) capped.sort((a, b) => b - a);
    const cents = capped.reduce((s, c) => s + c, 0);
    return { kind: "count", coins: capped, cents, answer: formatMoney(cents) };
  };

  const makeChange = (paidCents: number, twoItems: boolean): MoneyProblem => {
    const names = rng.sample(SHOP_ITEMS, twoItems ? 2 : 1);
    if (!twoItems) {
      const step = paidCents >= 200 ? 5 : 1;
      const cost = rng.int(Math.ceil(15 / step), Math.floor((paidCents - 10) / step)) * step;
      const changeCents = paidCents - cost;
      return { kind: "change", paidCents, items: [{ name: names[0]!, cents: cost }], changeCents, answer: formatMoney(changeCents) };
    }
    const maxFirst = Math.floor(paidCents * 0.45);
    const c1 = rng.int(3, Math.floor(maxFirst / 5)) * 5;
    const c2 = rng.int(3, Math.floor((paidCents - c1 - 15) / 5)) * 5;
    const changeCents = paidCents - c1 - c2;
    return {
      kind: "change",
      paidCents,
      items: [
        { name: names[0]!, cents: c1 },
        { name: names[1]!, cents: c2 },
      ],
      changeCents,
      answer: formatMoney(changeCents),
    };
  };

  const make = (): MoneyProblem => {
    if (d <= 2) return makeCount([5, 1], 3, 6, true);
    if (d <= 4) return makeCount([10, 5, 1], 4, 7, d === 3);
    if (d <= 6) return makeCount([25, 10, 5, 1], 4, 7, d === 5);
    if (d <= 8) {
      return rng.chance(0.5) ? makeCount([100, 25, 10, 5, 1], 5, 7, false) : makeChange(100, false);
    }
    const paid = rng.pick([100, 200, 500]);
    return makeChange(paid, paid >= 200 || rng.chance(0.5));
  };

  return unique(count, make, (p) =>
    p.kind === "count" ? `c:${[...p.coins].sort((a, b) => b - a).join(",")}` : `ch:${p.paidCents}:${p.items.map((i) => i.cents).join("+")}`,
  );
}

/* ── 6. Fractions ────────────────────────────────────────────────────────── */

export type FractionShape = "pie" | "bar";

export type FractionProblem =
  | { readonly kind: "identify"; readonly shape: FractionShape; readonly num: number; readonly den: number; readonly answer: string }
  | { readonly kind: "shade"; readonly shape: FractionShape; readonly num: number; readonly den: number; readonly answer: string }
  | {
      readonly kind: "compare";
      readonly shape: FractionShape;
      readonly aNum: number;
      readonly aDen: number;
      readonly bNum: number;
      readonly bDen: number;
      readonly showVisual: boolean;
      readonly answer: ">" | "<" | "=";
    }
  | {
      readonly kind: "equiv";
      readonly aNum: number;
      readonly aDen: number;
      readonly bNum: number;
      readonly bDen: number;
      readonly missing: "bNum" | "bDen";
      readonly answer: number;
    }
  | { readonly kind: "of-set"; readonly num: number; readonly den: number; readonly total: number; readonly answer: number };

export function fractionProblems(difficulty: number, rng: Rng): FractionProblem[] {
  const d = difficulty;
  const count = d <= 5 ? 6 : d <= 7 ? 8 : 10;

  const make = (): FractionProblem => {
    const shape: FractionShape = rng.chance(0.5) ? "pie" : "bar";
    if (d <= 3) {
      const den = rng.pick(d === 1 ? [2, 4] : [2, 3, 4]);
      const num = rng.int(1, den - 1);
      return { kind: "identify", shape, num, den, answer: `${num}/${den}` };
    }
    if (d <= 5) {
      const den = rng.pick([2, 3, 4, 6, 8]);
      const num = rng.int(1, den - 1);
      if (rng.chance(0.5)) return { kind: "identify", shape, num, den, answer: `${num}/${den}` };
      return { kind: "shade", shape, num, den, answer: `shade ${num} of ${den}` };
    }
    if (d <= 7) {
      const showVisual = d === 6;
      if (rng.chance(0.5)) {
        // Same denominator
        const den = rng.pick([3, 4, 5, 6, 8]);
        const aNum = rng.int(1, den - 1);
        const bNum = rng.int(1, den - 1);
        const answer: ">" | "<" | "=" = aNum > bNum ? ">" : aNum < bNum ? "<" : "=";
        return { kind: "compare", shape, aNum, aDen: den, bNum, bDen: den, showVisual, answer };
      }
      // Same numerator (unit fractions or equal numerators — great conceptual check!)
      const [aDen, bDen] = rng.sample([2, 3, 4, 6, 8], 2) as [number, number];
      const num = rng.int(1, Math.min(aDen, bDen) - 1);
      const answer: ">" | "<" | "=" = aDen < bDen ? ">" : aDen > bDen ? "<" : "=";
      return { kind: "compare", shape, aNum: num, aDen, bNum: num, bDen, showVisual, answer };
    }
    // d 8..10: equivalent fractions + fraction of a set
    if (rng.chance(0.55)) {
      const base: ReadonlyArray<readonly [number, number]> = [
        [1, 2],
        [1, 3],
        [2, 3],
        [1, 4],
        [3, 4],
        [1, 5],
        [2, 5],
      ];
      const [aNum, aDen] = rng.pick(base);
      const mult = rng.int(2, d >= 9 ? 4 : 3);
      const bNum = aNum * mult;
      const bDen = aDen * mult;
      const missing: "bNum" | "bDen" = d >= 9 && rng.chance(0.4) ? "bDen" : "bNum";
      return { kind: "equiv", aNum, aDen, bNum, bDen, missing, answer: missing === "bNum" ? bNum : bDen };
    }
    const den = rng.pick([2, 3, 4, 5, 6]);
    const num = d >= 9 ? rng.int(1, den - 1) : 1;
    const unit = rng.int(2, 6);
    const total = den * unit;
    return { kind: "of-set", num, den, total, answer: num * unit };
  };

  return unique(count, make, (p) => {
    switch (p.kind) {
      case "identify":
      case "shade":
        return `${p.kind}:${p.shape}:${p.num}/${p.den}`;
      case "compare":
        return `cmp:${p.aNum}/${p.aDen}:${p.bNum}/${p.bDen}`;
      case "equiv":
        return `eq:${p.aNum}/${p.aDen}=${p.bNum}/${p.bDen}:${p.missing}`;
      case "of-set":
        return `set:${p.num}/${p.den}*${p.total}`;
    }
  });
}
