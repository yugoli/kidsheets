import { html, type RawHtml } from "../../core/html.js";
import type { Diagram, SplitProblem } from "./split.js";

/**
 * Number-bond branches drawn as SVG: the problem on top, each number that splits branches
 * down into two circles; the ones digits can join into their sum, which splits into a ten
 * and the rest. Empty circles are for the child to fill in.
 */
const W = 266;
const R = 19;
const TOP_Y = 22;
const BRANCH_Y = 30;
const ROW1_Y = 76;
const ROW2_Y = 134;
const ROW3_Y = 190;
const X_A = 60;
const X_OP = 122;
const X_B = 184;
const SPREAD = 32;
const SUB_SPREAD = 26;
/** SVG units per printed inch. */
const UNITS_PER_IN = 122;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Whether a circle shows its number: `slot` counts circles in drawing order. */
export type ShowCircle = (slot: number) => boolean;

function circle(p: Point, value: number, shown: boolean): RawHtml {
  return html`<circle cx="${p.x}" cy="${p.y}" r="${R}" class="bond-c"/>${shown ? html`<text x="${p.x}" y="${p.y + 5}" class="bond-t">${value}</text>` : ""}`;
}

const line = (from: Point, to: Point) => html`<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" class="bond-l"/>`;
/** From just under a circle (or number) to just above a circle below it. */
const branch = (from: Point, fromIsCircle: boolean, to: Point) => line({ x: from.x, y: fromIsCircle ? from.y + R : from.y }, { x: to.x, y: to.y - R });

/** Printed height of a problem's branch picture, in inches. */
export function bondHeightIn(g: Diagram): number {
  return heightOf(g) / UNITS_PER_IN;
}

function heightOf(g: Diagram): number {
  if (g.join?.parts) return ROW3_Y + R + 2;
  if (g.join || g.splitBOnes) return ROW2_Y + R + 2;
  return ROW1_Y + R + 2;
}

export function bondSvg(p: SplitProblem, show: ShowCircle): RawHtml {
  const g = p.diagram;
  const parts: RawHtml[] = [];
  let slot = 0;
  const put = (at: Point, value: number) => parts.push(circle(at, value, show(slot++)));
  const top = (x: number): Point => ({ x, y: BRANCH_Y });
  /** Where each number's ones digit sits: its right-hand circle, or the number itself. */
  let onesA: Point & { c: boolean } = { ...top(X_A), c: false };
  let onesB: Point & { c: boolean } = { ...top(X_B), c: false };

  const split = (x: number, pair: readonly [number, number]): [Point, Point] => {
    const kids: [Point, Point] = [
      { x: x - SPREAD, y: ROW1_Y },
      { x: x + SPREAD, y: ROW1_Y },
    ];
    kids.forEach((k, i) => {
      parts.push(branch(top(x), false, k));
      put(k, pair[i]!);
    });
    return kids;
  };
  if (g.splitA) onesA = { ...split(X_A, g.splitA)[1], c: true };
  if (g.splitB) onesB = { ...split(X_B, g.splitB)[1], c: true };

  if (g.splitBOnes) {
    const from = onesB;
    [-SUB_SPREAD, SUB_SPREAD].forEach((dx, i) => {
      const k = { x: from.x + dx, y: ROW2_Y };
      parts.push(branch(from, true, k));
      put(k, g.splitBOnes![i]!);
    });
  }
  if (g.join) {
    const at = { x: (onesA.x + onesB.x) / 2, y: ROW2_Y };
    parts.push(branch(onesA, onesA.c, at), branch(onesB, onesB.c, at));
    put(at, g.join.value);
    g.join.parts?.forEach((v, i) => {
      const k = { x: at.x + (i === 0 ? -SPREAD : SPREAD) * 0.85, y: ROW3_Y };
      parts.push(branch(at, true, k));
      put(k, v);
    });
  }
  const h = heightOf(g);
  return html`<svg class="bond-svg" viewBox="0 0 ${W} ${h}" style="height:${(h / UNITS_PER_IN).toFixed(2)}in"><text x="${X_A}" y="${TOP_Y}" class="bond-n">${p.a}</text><text x="${X_OP}" y="${TOP_Y}" class="bond-n">${p.op}</text><text x="${X_B}" y="${TOP_Y}" class="bond-n">${p.b}</text>${parts}</svg>`;
}
