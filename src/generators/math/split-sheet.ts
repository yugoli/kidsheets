import { scale } from "../../core/difficulty.js";
import { html, type RawHtml } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { sheetCode, type GenContext } from "../types.js";
import { bondHeightIn, bondSvg } from "./split-svg.js";
import { hardestKind, lineText, makeProblem, problemKey, shapeKeys, splitProblems, type Line, type SplitProblem } from "./split.js";

/** Worked examples, one per kind, shown filled in at the top of the sheet. */
const EXAMPLES = {
  "make-ten": [9, "+", 6],
  teen: [14, "+", 3],
  "sub-ten": [13, "−", 6],
  tens: [36, "+", 21],
  "tens-sub": [57, "−", 24],
  "tens-carry": [38, "+", 45],
  "tens-borrow": [52, "−", 18],
} as const;

/** Below this difficulty the first circle is filled in as a hint. */
const HINT_BELOW = 6;

/** Printed layout, in CSS px (96/in), measured from rendered sheets. */
const PX_PER_IN = 96;
const ROW_PAD_PX = 8;
const LINES_BASE_PX = 21;
const LINE_PX = 31;
const EXAMPLE_FRAME_PX = 6;
/** Room for the example plus problems so the sheet stays on one page (one photo per sheet). */
export const SPLIT_BUDGET_PX = 708;

/** Estimated printed height of one problem row: the taller of picture and equation lines. */
export function rowHeightPx(p: SplitProblem): number {
  return Math.max(bondHeightIn(p.diagram) * PX_PER_IN + ROW_PAD_PX, LINES_BASE_PX + LINE_PX * p.lines.length);
}

/**
 * Drop the easiest problems until the (optional) example and problems fit (keeping at least two).
 * Problems listed in `protect` (missed facts under review) go last.
 */
export function fitToPage(example: SplitProblem | undefined, problems: readonly SplitProblem[], protect: ReadonlySet<string> = new Set()): SplitProblem[] {
  const examplePx = example ? rowHeightPx(example) + EXAMPLE_FRAME_PX : 0;
  const total = (ps: readonly SplitProblem[]) => examplePx + ps.reduce((sum, p) => sum + rowHeightPx(p), 0);
  let kept = [...problems];
  while (kept.length > 2 && total(kept) > SPLIT_BUDGET_PX) {
    const drop = Math.max(0, kept.findIndex((p) => !protect.has(problemKey(p))));
    kept = kept.filter((_, i) => i !== drop);
  }
  return kept;
}

function lineHtml(line: Line, show: (i: number) => boolean): RawHtml {
  const cells = line.map((t, i) => (typeof t === "number" ? (show(i) ? html`<span class="split-num">${t}</span>` : html`<span class="split-box"></span>`) : html`<span class="split-op">${t}</span>`));
  return html`<div class="split-line"><span class="split-op">=</span>${cells}</div>`;
}

function problemHtml(p: SplitProblem, label: RawHtml, filled: boolean, hint: boolean): RawHtml {
  const svg = bondSvg(p, (slot) => filled || (hint && slot === 0));
  const lines = p.lines.map((l) => lineHtml(l, () => filled));
  return html`<div class="prob split"><div class="split-label">${label}</div><div class="split-pic">${svg}</div><div class="split-lines">${lines}</div></div>`;
}

const chainText = (p: SplitProblem) => [`${p.a} ${p.op} ${p.b}`, ...p.lines.map(lineText)].join(" = ");

/** The nth (1-based) split sheet of the day: "-SPLIT", then "-SPLIT2", "-SPLIT3", ... */
export const splitSuffix = (nth: number): string => (nth <= 1 ? "-SPLIT" : `-SPLIT${nth}`);

/** Options for one sheet in a day of several: which missed facts it reviews and what the day already used. */
interface SplitSheetOptions {
  readonly focus?: readonly string[];
  readonly avoid?: ReadonlySet<string>;
  readonly recent?: ReadonlySet<string>;
}

function recentSplitKeys(keys: ReadonlySet<string> | undefined): ReadonlySet<string> {
  if (!keys || keys.size === 0) return new Set();
  const out = new Set<string>();
  for (const k of keys) {
    if (k.startsWith("split:")) out.add(k.slice(6));
  }
  return out;
}

function buildSplitSheet(ctx: GenContext, nth: number, opts: SplitSheetOptions): { sheet: Sheet; used: SplitProblem[]; exampleKey?: string } {
  const d = ctx.difficulty;
  const showExample = nth <= 1;
  const [ea, eop, eb] = EXAMPLES[hardestKind(ctx.level.id, d)];
  const example = showExample ? makeProblem(ea, eop, eb)! : undefined;
  const exampleKey = example ? problemKey(example) : undefined;
  const avoid = new Set([...(opts.avoid ?? []), ...(exampleKey ? [exampleKey] : [])]);
  const focus = opts.focus ?? ctx.focus;
  const protect = new Set(focus.map((f) => f.replace(/\s+/g, "").replace("-", "−")));
  const count = showExample ? undefined : scale(d, 5, 6);
  const problems = fitToPage(example, splitProblems({ levelId: ctx.level.id, difficulty: d, rng: ctx.rng, focus, count, avoid, recent: opts.recent }), protect);
  const items = problems.map((p, i) => problemHtml(p, html`<span class="pnum">(${i + 1})</span>`, false, d < HINT_BELOW));
  const body = example ? html`<div class="split-example">${problemHtml(example, html`<b>Example</b>`, true, false)}</div>${items}` : html`${items}`;
  const sheet: Sheet = {
    code: sheetCode(ctx, splitSuffix(nth)),
    subject: "math",
    title: "Break it apart",
    instructions: "Fill in the circles to split each number into easy parts. Then write the parts in the boxes and add them up. Make a ten when you can!",
    body: String(body),
    answers: problems.map((p, i) => `(${i + 1}) ${chainText(p)}`),
    scoreTotal: problems.length,
    parentNote: "Have your child say each step out loud: “40 and 50 is 90, 7 and 7 is 14, that's 10 and 4.” Point to the branches as you go. The circles and middle lines matter more than the last box.",
    targetMinutes: 10,
    usedKeys: problems.map((p) => `split:${problemKey(p)}`),
  };
  return { sheet, used: problems, exampleKey };
}

export function splitSheet(ctx: GenContext, nth = 1): Sheet {
  return buildSplitSheet(ctx, nth, { recent: recentSplitKeys(ctx.recentKeys) }).sheet;
}

/** Math focus tokens like "78+66" go round-robin to the day's sheets, so each missed fact shows up once. */
const focusFor = (focus: readonly string[], nth: number, count: number) => {
  const facts = focus.filter((f) => !f.startsWith("kind:"));
  return count <= 1 ? facts : facts.filter((_, i) => i % count === nth - 1);
};

/**
 * A day's "Break it apart" sheets. No problem repeats across them, missed facts are spread out
 * rather than copied onto every sheet, and new problems avoid ones-digit patterns already used today.
 */
export function splitSheets(ctx: GenContext, count: number): Sheet[] {
  const out: Sheet[] = [];
  const recent = recentSplitKeys(ctx.recentKeys);
  let avoid: ReadonlySet<string> = new Set();
  for (let nth = 1; nth <= count; nth++) {
    const { sheet, used, exampleKey } = buildSplitSheet(ctx, nth, { focus: focusFor(ctx.focus, nth, count), avoid, recent });
    avoid = new Set([...avoid, ...(exampleKey ? [exampleKey] : []), ...used.map(problemKey), ...used.flatMap(shapeKeys)]);
    out.push(sheet);
  }
  return out;
}
