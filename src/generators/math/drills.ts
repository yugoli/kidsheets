import { scale } from "../../core/difficulty.js";
import { html, type RawHtml } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { answerBox, emojiGroup, grid, tenFrames, traceRow } from "../../render/components.js";
import { sheetCode, type GenContext } from "../types.js";
import {
  arithFacts,
  bondProblems,
  compareProblems,
  groupProblems,
  sequenceRows,
  twoDigitProblems,
  type ArithOp,
  type Fact,
} from "./facts.js";

/** Kumon-style drill sheets: many small, similar problems, timed, scored. */

const COUNT_EMOJI = ["🍎", "🐟", "⭐", "🌸", "🐞", "🚗", "🎈", "🐥", "🍪", "⚽"];

function prefixedKeys(keys: ReadonlySet<string> | undefined, prefix: string): ReadonlySet<string> | undefined {
  if (!keys || keys.size === 0) return undefined;
  const out = new Set<string>();
  for (const k of keys) {
    if (k.startsWith(prefix)) out.add(k.slice(prefix.length));
  }
  return out.size > 0 ? out : undefined;
}

function base(
  ctx: GenContext,
  title: string,
  instructions: string,
  body: RawHtml,
  answers: string[],
  scored = true,
  usedKeys?: readonly string[],
): Sheet {
  return {
    scoreTotal: scored ? answers.length : undefined,
    code: sheetCode(ctx),
    subject: "math",
    title,
    instructions,
    body: String(body),
    answers,
    targetMinutes: ctx.level.targetMinutes,
    ...(usedKeys?.length ? { usedKeys } : {}),
  };
}

export function digitsSheet(ctx: GenContext): Sheet {
  const d = ctx.difficulty;
  const rows = scale(d, 6, 8);
  const traces = scale(d, 6, 2);
  const blanks = 8 - traces;
  // Walk through 0-9 in order across sheets (then 10-20 at high difficulty).
  const pool = d >= 8 ? Array.from({ length: 21 }, (_, i) => String(i)) : Array.from({ length: 10 }, (_, i) => String(i));
  const start = (ctx.sheetIndex * rows) % pool.length;
  const chars = Array.from({ length: rows }, (_, i) => pool[(start + i) % pool.length]!);
  const body = html`${chars.map((c) => traceRow(c, traces, blanks))}`;
  return base(ctx, "Writing numbers", "Trace the gray numbers, then write your own.", body, [`Digits practiced: ${chars.join(", ")}`], false);
}

export function countSheet(ctx: GenContext): Sheet {
  const d = ctx.difficulty;
  const max = scale(d, 5, 20);
  const n = scale(d, 6, 9);
  const pool = Array.from({ length: max }, (_, i) => i + 1);
  const counts = n <= max ? ctx.rng.sample(pool, n) : ctx.rng.shuffle([...pool, ...ctx.rng.sample(pool, n - max)]);
  const emojis = ctx.rng.sample(COUNT_EMOJI, n);
  const items = counts.map((count, i) => ({ emoji: emojis[i] ?? ctx.rng.pick(COUNT_EMOJI), count }));
  const cells = items.map(
    (it) =>
      html`<div class="prob count-prob">${it.count > 10 ? tenFrames(it.count) : emojiGroup(it.emoji, it.count)}<div class="count-ans">${answerBox()}</div></div>`,
  );
  return base(ctx, "Count and write", "Count the pictures. Write how many in the box.", grid(3, cells), items.map((it, i) => `${i + 1}. ${it.count}`));
}

export function sequenceSheet(ctx: GenContext): Sheet {
  const rows = sequenceRows(ctx.difficulty, ctx.rng, prefixedKeys(ctx.recentKeys, "seq:"));
  const body = html`${rows.map(
    (r) =>
      html`<div class="seq-row">${r.cells.map((c) => (c === null ? html`<span class="seq-cell seq-blank"></span>` : html`<span class="seq-cell">${c}</span>`))}</div>`,
  )}`;
  return base(
    ctx,
    "What number is missing?",
    "Look at the pattern. Fill in the missing numbers.",
    body,
    rows.map((r, i) => `${i + 1}. ${r.answers.join(", ")}`),
    true,
    rows.map((r) => `seq:${r.full.join(",")}`),
  );
}

export function compareSheet(ctx: GenContext): Sheet {
  const d = ctx.difficulty;
  const ps = compareProblems(d, ctx.rng, prefixedKeys(ctx.recentKeys, "cmp:"));
  const used = ps.map((p) => `cmp:${Math.min(p.left, p.right)}:${Math.max(p.left, p.right)}`);
  if (d <= 4) {
    const emoji = ctx.rng.pick(COUNT_EMOJI);
    const cells = ps.map(
      (p) => html`<div class="prob cmp-pic"><span class="cmp-side">${emojiGroup(emoji, p.left)}</span><span class="cmp-side">${emojiGroup(emoji, p.right)}</span></div>`,
    );
    return base(
      ctx,
      "Which has more?",
      "Circle the group that has MORE. If they are the same, draw a line under both.",
      grid(2, cells),
      ps.map((p, i) => `${i + 1}. ${p.answer === ">" ? "left" : p.answer === "<" ? "right" : "same"}`),
      true,
      used,
    );
  }
  const cells = ps.map((p) => html`<div class="prob big">${p.left} <span class="cmp-circle"></span> ${p.right}</div>`);
  return base(ctx, "Greater, less or equal", "Write > , < or = in each circle.", grid(2, cells), ps.map((p, i) => `${i + 1}. ${p.left} ${p.answer} ${p.right}`), true, used);
}

function factCell(f: Fact, index: number, pictures: boolean): RawHtml {
  const slot = (key: "a" | "b" | "c") => (f.missing === key ? answerBox() : html`<span>${f[key]}</span>`);
  const pic = pictures && f.op === "+" ? html`<div class="fact-pic">${tenFrames(f.a)} + ${tenFrames(f.b)}</div>` : "";
  return html`<div class="prob fact"><span class="pnum">(${index + 1})</span> ${slot("a")} ${f.op === "+" ? "+" : "−"} ${slot("b")} = ${slot("c")}${pic}</div>`;
}

const factKey = (f: Pick<Fact, "a" | "op" | "b">) => `${f.a}${f.op}${f.b}`;

/** Parse focus tokens like "7+5" or "12-4" into facts to re-practice, filtered to this sheet's op and range. */
export function focusFacts(focus: readonly string[], opts?: { op?: ArithOp; max?: number }): Fact[] {
  return focus.flatMap((token): Fact[] => {
    const m = /^(\d{1,2})\s*([+-])\s*(\d{1,2})$/.exec(token.trim());
    if (!m) return [];
    const a = Number(m[1]);
    const b = Number(m[3]);
    if (m[2] === "+") {
      if (opts?.op === "sub") return [];
      const c = a + b;
      if (opts?.max !== undefined && c > opts.max) return [];
      return [{ a, b, c, op: "+" as const, missing: "c" as const }];
    }
    if (opts?.op === "add" || a < b) return [];
    if (opts?.max !== undefined && a > opts.max) return [];
    return [{ a, b, c: a - b, op: "-" as const, missing: "c" as const }];
  });
}

export function arithSheet(ctx: GenContext): Sheet {
  const op = (ctx.level.params?.op ?? "add") as ArithOp;
  const max = Number(ctx.level.params?.max ?? 10);
  const pictures = max <= 10 && ctx.difficulty <= 3;
  const target = pictures ? 10 : scale(ctx.difficulty, 10, 30);
  const seenReview = new Set<string>();
  const review = focusFacts(ctx.focus, { op, max })
    .filter((f) => {
      const k = factKey(f);
      if (seenReview.has(k)) return false;
      seenReview.add(k);
      return true;
    })
    .slice(0, Math.floor(target / 3));
  const generated = arithFacts({
    op,
    max,
    difficulty: ctx.difficulty,
    rng: ctx.rng,
    count: target - review.length,
    avoid: seenReview,
    preferAvoid: prefixedKeys(ctx.recentKeys, "arith:"),
  });
  // Kumon-style repetition: missed facts come back, mixed in among new ones without duplicating them.
  const facts = ctx.rng.shuffle([...review, ...generated]);
  const cols = pictures ? 2 : facts.length > 20 ? 3 : 2;
  const title = op === "add" ? `Adding within ${max}` : op === "sub" ? `Subtracting within ${max}` : `Add and subtract within ${max}`;
  return base(
    ctx,
    title,
    "Work carefully and quickly. Write each answer in the box.",
    grid(cols, facts.map((f, i) => factCell(f, i, pictures))),
    facts.map((f, i) => `(${i + 1}) ${f[f.missing]}`),
    true,
    facts.map((f) => `arith:${factKey(f)}`),
  );
}

export function bondsSheet(ctx: GenContext): Sheet {
  const bonds = bondProblems(ctx.difficulty, ctx.rng, prefixedKeys(ctx.recentKeys, "bond:"));
  const node = (v: number, hidden: boolean) => (hidden ? html`<span class="bond-node blank"></span>` : html`<span class="bond-node">${v}</span>`);
  const cells = bonds.map(
    (b) =>
      html`<div class="prob bond"><div class="bond-top">${node(b.whole, b.hidden === "whole")}</div><svg class="bond-lines" viewBox="0 0 100 30"><line x1="50" y1="0" x2="20" y2="30"/><line x1="50" y1="0" x2="80" y2="30"/></svg><div class="bond-bottom">${node(b.partA, b.hidden === "partA")}${node(b.partB, b.hidden === "partB")}</div></div>`,
  );
  return base(
    ctx,
    "Number bonds",
    "The two bottom numbers make the top number. Fill in the empty circle.",
    grid(3, cells),
    bonds.map((b, i) => `${i + 1}. ${b[b.hidden]}`),
    true,
    bonds.map((b) => `bond:${b.whole}-${b.partA}-${b.hidden}`),
  );
}

export function twoDigitSheet(ctx: GenContext): Sheet {
  const ps = twoDigitProblems(ctx.difficulty, ctx.rng, prefixedKeys(ctx.recentKeys, "twodigit:"));
  const cells = ps.map(
    (p, i) =>
      html`<div class="prob vert"><span class="pnum">(${i + 1})</span><table class="col-math"><tr><td></td><td>${p.a}</td></tr><tr><td>${p.op === "+" ? "+" : "−"}</td><td>${p.b}</td></tr><tr class="col-ans"><td></td><td></td></tr></table></div>`,
  );
  return base(
    ctx,
    "Two-digit numbers",
    "Line up the ones and tens. Start with the ones!",
    grid(4, cells),
    ps.map((p, i) => `(${i + 1}) ${p.c}`),
    true,
    ps.map((p) => `twodigit:${p.a}${p.op}${p.b}`),
  );
}

export function groupsSheet(ctx: GenContext): Sheet {
  const ps = groupProblems(ctx.difficulty, ctx.rng, prefixedKeys(ctx.recentKeys, "grp:"));
  const emoji = ctx.rng.pick(COUNT_EMOJI);
  const cells = ps.map((p, i) => {
    if (p.form === "picture") {
      const groups = Array.from({ length: p.groups }, () => html`<span class="group-ring">${emojiGroup(emoji, p.size)}</span>`);
      return html`<div class="prob"><div>${groups}</div><div>${p.groups} groups of ${p.size} = ${answerBox()}</div></div>`;
    }
    if (p.form === "skip") {
      const seq = Array.from({ length: p.groups }, (_, k) => (k < 2 ? html`<span class="seq-cell">${(k + 1) * p.size}</span>` : html`<span class="seq-cell seq-blank"></span>`));
      return html`<div class="prob"><span class="pnum">(${i + 1})</span> Count by ${p.size}s: <div class="seq-row">${seq}</div></div>`;
    }
    return html`<div class="prob fact"><span class="pnum">(${i + 1})</span> ${p.groups} × ${p.size} = ${answerBox()}</div>`;
  });
  return base(
    ctx,
    "Equal groups",
    "Count the groups. How many in all?",
    grid(ps[0]?.form === "fact" ? 3 : 2, cells),
    ps.map((p, i) => (p.form === "skip" ? `(${i + 1}) ends at ${p.answer}` : `(${i + 1}) ${p.answer}`)),
    true,
    ps.map((p) => `grp:${p.groups}x${p.size}`),
  );
}
