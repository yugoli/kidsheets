import { createRequire } from "node:module";
import { z } from "zod";
import { html, raw, type RawHtml } from "../../core/html.js";

/**
 * Stroke outlines from hanzi-writer-data (Make Me a Hanzi, Arphic Public License).
 * Coordinates are a 1024 box with y flipped, hence the transform below.
 */
const require = createRequire(import.meta.url);
const CharData = z.object({ strokes: z.array(z.string().regex(/^[MLQCZ0-9 .\-]+$/)).min(1) });
const cache = new Map<string, readonly string[]>();

export function strokesFor(char: string): readonly string[] {
  const hit = cache.get(char);
  if (hit) return hit;
  if ([...char].length !== 1) throw new Error(`strokesFor expects one character, got "${char}"`);
  let data: unknown;
  try {
    data = require(`hanzi-writer-data/${char}.json`);
  } catch {
    throw new Error(`No stroke data for "${char}"`);
  }
  const strokes = CharData.parse(data).strokes;
  cache.set(char, strokes);
  return strokes;
}

export function hasStrokes(char: string): boolean {
  try {
    strokesFor(char);
    return true;
  } catch {
    return false;
  }
}

const GRID = raw(
  `<rect x="2" y="2" width="1020" height="1020" class="tzg-border"/><line x1="0" y1="512" x2="1024" y2="512" class="tzg-guide"/><line x1="512" y1="0" x2="512" y2="1024" class="tzg-guide"/>`,
);

function svg(inner: RawHtml | string, cls: string): RawHtml {
  return html`<svg class="${cls}" viewBox="0 0 1024 1024">${GRID}<g transform="translate(0, 900) scale(1, -1)">${typeof inner === "string" ? raw(inner) : inner}</g></svg>`;
}

/** 田字格 cell. mode: model = black, trace = light gray, blank = empty grid. */
export function hanziCell(char: string, mode: "model" | "trace" | "blank"): RawHtml {
  if (mode === "blank") return svg("", "tzg");
  const paths = strokesFor(char)
    .map((d) => `<path d="${d}"/>`)
    .join("");
  return svg(raw(`<g class="tzg-${mode}">${paths}</g>`), "tzg");
}

/** Stroke-order strip: step i shows strokes 1..i with the newest stroke highlighted. */
export function strokeOrderStrip(char: string): RawHtml {
  const strokes = strokesFor(char);
  const steps = strokes.map((_, i) => {
    const done = strokes
      .slice(0, i)
      .map((d) => `<path d="${d}" class="so-done"/>`)
      .join("");
    return svg(raw(`${done}<path d="${strokes[i]}" class="so-new"/>`), "tzg tzg-sm");
  });
  return html`<div class="stroke-strip">${steps}</div>`;
}
