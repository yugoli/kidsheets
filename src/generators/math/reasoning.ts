import { scale } from "../../core/difficulty.js";
import type { Rng } from "../../core/rng.js";

/**
 * Russian-math-style reasoning problems: short word problems, balances, patterns and
 * logic, each asking the child to *think*, not just compute. Pure data, no HTML.
 */
export interface ReasoningProblem {
  readonly kind: string;
  readonly text: string;
  readonly answer: number | string;
  /** Optional picture support for early readers: groups of emoji. */
  readonly picture?: { readonly emoji: string; readonly counts: readonly number[] };
  /** Show a "show your thinking" box. */
  readonly work: boolean;
}

const NAMES = ["Mia", "Leo", "Ana", "Sam", "Kai", "Lily", "Max", "Zoe", "Ben", "Ivy", "Omar", "Yuki", "Ravi", "Nina", "Theo", "Mei"];
const THINGS: ReadonlyArray<readonly [emoji: string, one: string, many: string]> = [
  ["🍎", "apple", "apples"],
  ["🍓", "strawberry", "strawberries"],
  ["🎈", "balloon", "balloons"],
  ["🐞", "ladybug", "ladybugs"],
  ["🍪", "cookie", "cookies"],
  ["🌸", "flower", "flowers"],
  ["⭐", "sticker", "stickers"],
  ["🐚", "shell", "shells"],
  ["🖍️", "crayon", "crayons"],
];
const SHAPES = ["●", "○", "▲", "■", "★", "◆"];
const FRUIT = ["🍎", "🍌", "🍐", "🍊", "🍇"];
const ANIMAL_LEGS: ReadonlyArray<readonly [string, string, number]> = [
  ["dog", "dogs", 4],
  ["cat", "cats", 4],
  ["bird", "birds", 2],
  ["duck", "ducks", 2],
  ["spider", "spiders", 8],
  ["ant", "ants", 6],
];

interface Opts {
  readonly difficulty: number;
  readonly max: number;
  readonly rng: Rng;
  /** Problem kinds to practice more (from photo reviews), e.g. ["balance"]. */
  readonly focusKinds?: readonly string[];
}

type Template = (o: Opts) => ReasoningProblem;

const twoNames = (rng: Rng): [string, string] => {
  const [a, b] = rng.sample(NAMES, 2);
  return [a!, b!];
};
const pics = (o: Opts, max: number) => o.difficulty <= 3 && max <= 10;

const join: Template = (o) => {
  const { rng } = o;
  const [n1, n2] = twoNames(rng);
  const [emoji, , many] = rng.pick(THINGS);
  const a = rng.int(1, o.max - 1);
  const b = rng.int(1, o.max - a);
  return {
    kind: "join",
    text: `${n1} has ${a} ${many}. ${n2} gives ${n1} ${b} more. How many ${many} does ${n1} have now?`,
    answer: a + b,
    picture: pics(o, a + b) ? { emoji, counts: [a, b] } : undefined,
    work: o.difficulty >= 4,
  };
};

const separate: Template = (o) => {
  const { rng } = o;
  const [n1] = twoNames(rng);
  const [emoji, , many] = rng.pick(THINGS);
  const a = rng.int(2, o.max);
  const b = rng.int(1, a - 1);
  return {
    kind: "separate",
    text: `There are ${a} ${many} on the table. ${n1} takes ${b}. How many are left?`,
    answer: a - b,
    picture: pics(o, a) ? { emoji, counts: [a] } : undefined,
    work: o.difficulty >= 4,
  };
};

const shapePattern: Template = (o) => {
  const { rng } = o;
  const unit = rng.sample(SHAPES, o.difficulty <= 2 ? 2 : 3);
  if (o.difficulty >= 3 && rng.chance(0.5)) unit.splice(1, 0, unit[0]!); // AABC-style
  const seq = Array.from({ length: unit.length * 2 + 1 }, (_, i) => unit[i % unit.length]!);
  const answer = unit[seq.length % unit.length]!;
  return { kind: "pattern-shapes", text: `What comes next? ${seq.join(" ")} ___`, answer, work: false };
};

const compareMore: Template = (o) => {
  const { rng } = o;
  const [n1, n2] = twoNames(rng);
  const [emoji, , many] = rng.pick(THINGS);
  const a = rng.int(3, o.max);
  const b = rng.int(1, a - 1);
  return {
    kind: "compare",
    text: `${n1} has ${a} ${many}. ${n2} has ${b} ${many}. How many more does ${n1} have than ${n2}?`,
    answer: a - b,
    picture: pics(o, a) ? { emoji, counts: [a, b] } : undefined,
    work: true,
  };
};

const missingNumber: Template = (o) => {
  const { rng } = o;
  const c = rng.int(3, o.max);
  const a = rng.int(1, c - 1);
  return rng.chance(0.5)
    ? { kind: "missing", text: `${a} + ☐ = ${c}`, answer: c - a, work: false }
    : { kind: "missing", text: `☐ − ${a} = ${c - a}`, answer: c, work: false };
};

const numberPattern: Template = (o) => {
  const { rng } = o;
  const step = rng.pick(o.difficulty >= 7 ? [2, 3, 5, 10] : [1, 2]);
  const down = o.difficulty >= 6 && rng.chance(0.4);
  const start = down ? rng.int(step * 4, Math.max(step * 4, o.max)) : rng.int(0, Math.max(0, o.max - step * 4));
  const seq = Array.from({ length: 4 }, (_, i) => start + (down ? -i : i) * step);
  const next = start + (down ? -4 : 4) * step;
  return { kind: "pattern-numbers", text: `What is the rule? What comes next? ${seq.join(", ")}, ___`, answer: next, work: false };
};

const balance: Template = (o) => {
  const { rng } = o;
  const fruit = rng.pick(FRUIT);
  const k = o.difficulty >= 7 ? rng.int(2, 3) : 2;
  const each = rng.int(1, Math.max(1, Math.floor(o.max / k)));
  return {
    kind: "balance",
    text: `The scale is balanced: ${Array.from({ length: k }, () => fruit).join(" + ")} = ${each * k}. How much is one ${fruit}?`,
    answer: each,
    work: true,
  };
};

const balanceTwo: Template = (o) => {
  const { rng } = o;
  const [f1, f2] = rng.sample(FRUIT, 2) as [string, string];
  const x = rng.int(1, Math.max(1, Math.floor(o.max / 3)));
  const y = rng.int(1, Math.max(1, o.max - 2 * x));
  return {
    kind: "balance-two",
    text: `${f1} + ${f1} + ${f2} = ${2 * x + y}. ${f1} = ${x}. What is ${f2}?`,
    answer: y,
    work: true,
  };
};

const orderLogic: Template = (o) => {
  const { rng } = o;
  const people = rng.sample(NAMES, o.difficulty >= 8 ? 4 : 3);
  const [trait, most, least] = rng.pick([
    ["taller than", "tallest", "shortest"],
    ["faster than", "fastest", "slowest"],
    ["older than", "oldest", "youngest"],
  ] as const);
  const clues = people.slice(0, -1).map((p, i) => `${p} is ${trait} ${people[i + 1]}.`);
  const askMost = rng.chance(0.5);
  return {
    kind: "logic-order",
    text: `${rng.shuffle(clues).join(" ")} Who is the ${askMost ? most : least}?`,
    answer: askMost ? people[0]! : people[people.length - 1]!,
    work: true,
  };
};

const jumps: Template = (o) => {
  const { rng } = o;
  const start = rng.int(0, Math.floor(o.max / 2));
  const fwd = rng.int(1, Math.max(1, o.max - start));
  const back = rng.int(1, start + fwd);
  return {
    kind: "number-line",
    text: `A frog starts at ${start} on the number line. It jumps forward ${fwd}, then back ${back}. Where is it now?`,
    answer: start + fwd - back,
    work: true,
  };
};

const twoStep: Template = (o) => {
  const { rng } = o;
  const a = rng.int(3, o.max);
  const b = rng.int(1, a - 1);
  const c = rng.int(1, Math.max(1, o.max - (a - b)));
  return {
    kind: "two-step",
    text: `${a} birds sit on a tree. ${b} fly away. Then ${c} more land. How many birds are on the tree now?`,
    answer: a - b + c,
    work: true,
  };
};

const legs: Template = (o) => {
  const { rng } = o;
  const [x, y] = rng.sample(ANIMAL_LEGS, 2) as [(typeof ANIMAL_LEGS)[number], (typeof ANIMAL_LEGS)[number]];
  const nx = rng.int(1, 3);
  const ny = rng.int(1, 2);
  const label = (n: number, a: (typeof ANIMAL_LEGS)[number]) => `${n} ${n === 1 ? a[0] : a[1]}`;
  return {
    kind: "legs",
    text: `In the yard there are ${label(nx, x)} and ${label(ny, y)}. How many legs are there in all?`,
    answer: nx * x[2] + ny * y[2],
    work: true,
  };
};

const thinkBackwards: Template = (o) => {
  const { rng } = o;
  const secret = rng.int(1, Math.floor(o.max / 2));
  const add = rng.int(1, Math.floor(o.max / 2));
  const sub = rng.int(0, secret + add - 1);
  return {
    kind: "backwards",
    text: `I think of a number. I add ${add}, then take away ${sub}. Now I have ${secret + add - sub}. What was my number?`,
    answer: secret,
    work: true,
  };
};

/** [kind, template, minimum difficulty]. Kind names match ReasoningProblem.kind. */
const TEMPLATES: ReadonlyArray<readonly [string, Template, number]> = [
  ["join", join, 1],
  ["separate", separate, 1],
  ["pattern-shapes", shapePattern, 1],
  ["compare", compareMore, 3],
  ["missing", missingNumber, 3],
  ["pattern-numbers", numberPattern, 4],
  ["balance", balance, 4],
  ["logic-order", orderLogic, 5],
  ["number-line", jumps, 5],
  ["two-step", twoStep, 6],
  ["legs", legs, 7],
  ["balance-two", balanceTwo, 8],
  ["backwards", thinkBackwards, 9],
];

export const REASONING_KINDS: readonly string[] = TEMPLATES.map(([k]) => k);

export function reasoningProblems(opts: Opts): ReasoningProblem[] {
  const max = Math.max(5, opts.max);
  const o: Opts = { ...opts, max };
  const focus = new Set(opts.focusKinds ?? []);
  const available = TEMPLATES.filter(([, , min]) => opts.difficulty >= min);
  const count = scale(opts.difficulty, 4, 6);
  // Focused kinds lead (once each, any difficulty), then a shuffled deck so one sheet mixes many kinds.
  const focused = TEMPLATES.filter(([k]) => focus.has(k)).map(([, t]) => t);
  const deck = [...focused, ...opts.rng.shuffle(available.map(([, t]) => t))];
  return Array.from({ length: count }, (_, i) => deck[i % deck.length]!(o));
}
