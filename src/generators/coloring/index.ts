import { scale } from "../../core/difficulty.js";
import { html, raw } from "../../core/html.js";
import type { Rng } from "../../core/rng.js";
import type { Sheet } from "../../core/schema.js";
import { findLevel } from "../../curriculum/ladders.js";
import { hanziCell } from "../chinese/strokes.js";
import { CHAR_SETS } from "../chinese/charsets.js";
import { ALPHABET, LETTER_PICTURES, UPPER_ORDER } from "../reading/data.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { buildMosaic, colorCount, PALETTE, PATTERNS, type Mosaic } from "./mosaic.js";

const PATTERN_NAMES = Object.keys(PATTERNS);

/** A fact whose answer is `value`, using the child's math settings. */
function factFor(value: number, op: string, rng: Rng): string {
  const useSub = op === "sub" || (op === "mixed" && rng.chance(0.5));
  if (useSub) {
    const b = rng.int(0, 9);
    return `${value + b}−${b}`;
  }
  const a = rng.int(0, value);
  return `${a}+${value - a}`;
}

function mathSettings(ctx: GenContext): { op: string; max: number } {
  const math = ctx.siblings.math;
  const level = math ? findLevel("math", math.level) : undefined;
  const op = String(level?.params?.op ?? "add");
  const max = Number(level?.params?.max ?? 10);
  return { op, max: Math.max(5, Math.min(max, 20)) };
}

function renderMosaic(m: Mosaic) {
  const keyItems = m.key.map((k) => {
    const [name, hex] = PALETTE[k.colorKey]!;
    return html`<span class="key-item"><span class="swatch" style="background:${hex}"></span><b>${k.label}</b> = ${name}</span>`;
  });
  const cols = m.cells[0]?.length ?? 8;
  const cells = m.cells.flat().map((c) => html`<span class="mz-cell${c.color === "." ? " mz-blank" : ""}">${c.label}</span>`);
  return html`<div class="mz-key">${keyItems}<span class="hint bw-only">Grown-up: color each key box with its crayon first.</span></div><div class="mosaic" style="--cols:${cols}">${cells}</div>`;
}

const mosaicSheet: Generator = async (ctx): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const mode = String(ctx.level.params?.mode ?? "digits");
  const pattern = PATTERN_NAMES[ctx.sheetIndex % PATTERN_NAMES.length]!;
  // Single-color pictures get a numbered background so there's always a choice to make.
  const sky = d >= 6 || colorCount(pattern, false) < 2;
  const k = colorCount(pattern, sky);
  let values: (string | number)[];
  let labelFor: (v: string | number, rng: Rng) => string;
  let how: string;

  if (mode === "letters") {
    const pool = d >= 5 ? ALPHABET.map((l) => l.toLowerCase()) : ALPHABET;
    values = ctx.rng.sample(pool, k);
    labelFor = (v) => String(v);
    how = "Find each letter. Color it using the key.";
  } else if (mode === "math") {
    const { op, max } = mathSettings(ctx);
    values = ctx.rng.sample(Array.from({ length: max }, (_, i) => i + 1), k);
    labelFor = (v, rng) => factFor(Number(v), op, rng);
    how = "Solve each problem. Color the square with the answer's color.";
  } else {
    const maxDigit = Math.max(k, scale(d, 3, 9));
    values = ctx.rng.sample(Array.from({ length: maxDigit }, (_, i) => i + 1), k);
    labelFor = (v) => String(v);
    how = "Find each number. Color it using the key.";
  }

  const mosaic = buildMosaic({ pattern, values, labelFor, sky, rng: ctx.rng });
  // With an image model available, every other day also gets a themed coloring page.
  const bonus = ctx.ai.images && ctx.sheetIndex % 2 === 1 ? await pageSheet(ctx) : [];
  return [
    ...bonus,
    {
      code: sheetCode(ctx),
      subject: "coloring",
      title: "Mystery picture!",
      instructions: `${how} What picture appears?`,
      body: String(renderMosaic(mosaic)),
      answers: [`Picture: ${pattern}`, ...mosaic.key.map((kk) => `${kk.label} → ${PALETTE[kk.colorKey]![0]}`)],
      targetMinutes: ctx.level.targetMinutes,
    },
  ];
};

/** Outline art that needs no image model: a giant hollow letter and a hollow Chinese character. */
function outlinePage(ctx: GenContext) {
  const letter = UPPER_ORDER[ctx.sheetIndex % UPPER_ORDER.length]!;
  const [emoji, word] = LETTER_PICTURES[letter]!;
  const chars = Object.values(CHAR_SETS).flat();
  const hanzi = chars[ctx.sheetIndex % chars.length]!;
  return {
    subject: `${letter} is for ${word}`,
    body: html`<div class="outline-page"><div class="outline-letter">${letter}${letter.toLowerCase()}</div><div class="outline-caption">${emoji} ${letter} is for ${word}. Color the letters and draw a ${word} inside!</div><div class="outline-hanzi">${hanziCell(hanzi[0], "trace")}<div>${hanzi[0]} · ${hanzi[1]}</div></div></div>`,
  };
}

function themeFor(ctx: GenContext): string {
  const sci = ctx.siblings.science ? findLevel("science", ctx.siblings.science.level) : undefined;
  if (sci && ctx.sheetIndex % 2 === 0) return sci.title.toLowerCase();
  const letter = UPPER_ORDER[ctx.sheetIndex % UPPER_ORDER.length]!;
  return `a ${LETTER_PICTURES[letter]![1]} (for the letter ${letter})`;
}

async function pageSheet(ctx: GenContext): Promise<readonly Sheet[]> {
  const base = { code: sheetCode(ctx, ctx.level.id === "K-PAGES" ? "" : "-PAGE"), subject: "coloring" as const, title: "Coloring page", targetMinutes: ctx.level.targetMinutes };
  if (ctx.ai.images) {
    const theme = themeFor(ctx);
    try {
      const dataUrl = await ctx.ai.images.coloringPage(theme, ctx.child.age);
      if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) throw new Error("image service returned an invalid data URL");
      return [{ ...base, instructions: `Color the picture: ${theme}.`, body: String(html`<div class="page-img">${raw(`<img src="${dataUrl}" alt="coloring page"/>`)}</div>`), answers: [`Theme: ${theme}`] }];
    } catch (error) {
      ctx.warn(`Coloring image failed, using outline page: ${(error as Error).message}`);
    }
  }
  const page = outlinePage(ctx);
  return [{ ...base, instructions: "Color the big letters. Add your own drawing!", body: String(page.body), answers: [`Theme: ${page.subject}`] }];
}

export const coloringGenerators: Readonly<Record<string, Generator>> = {
  "coloring.mosaic": mosaicSheet,
  "coloring.page": pageSheet,
};
