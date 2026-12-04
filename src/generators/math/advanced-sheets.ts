import { html, raw, type RawHtml } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { answerBox, grid } from "../../render/components.js";
import { sheetCode, type GenContext } from "../types.js";
import {
  divProblems,
  formatMoney,
  fractionProblems,
  moneyProblems,
  multProblems,
  threeDigitProblems,
  timeProblems,
  type Coin,
  type FractionShape,
} from "./advanced.js";

function base(ctx: GenContext, title: string, instructions: string, body: RawHtml, answers: string[]): Sheet {
  return {
    scoreTotal: answers.length,
    code: sheetCode(ctx),
    subject: "math",
    title,
    instructions,
    body: String(body),
    answers,
    targetMinutes: ctx.level.targetMinutes,
  };
}

/* ── Inline B&W-crisp SVGs ───────────────────────────────────────────────── */

function dotArraySvg(rows: number, cols: number): RawHtml {
  const step = 14;
  const pad = 8;
  const w = pad * 2 + (cols - 1) * step;
  const h = pad * 2 + (rows - 1) * step;
  const dots: string[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dots.push(`<circle class="arr-dot" cx="${pad + c * step}" cy="${pad + r * step}" r="4.2"/>`);
    }
  }
  return raw(`<svg class="arr-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${dots.join("")}</svg>`);
}

function shareGroupsSvg(groups: number, each: number): RawHtml {
  const rings = Array.from({ length: groups }, () => {
    const dots = Array.from({ length: each }, () => `<span class="share-dot"></span>`).join("");
    return `<span class="share-box">${dots}</span>`;
  });
  return raw(`<div class="share-row">${rings.join("")}</div>`);
}

export function clockSvg(hour: number, minute: number, sizePx = 104): RawHtml {
  const cx = 60;
  const cy = 60;
  const r = 54;
  const ticks: string[] = [];
  for (let i = 0; i < 60; i++) {
    const a = ((i * 6 - 90) * Math.PI) / 180;
    const isHour = i % 5 === 0;
    const r1 = isHour ? r - 7 : r - 3.5;
    const x1 = (cx + r1 * Math.cos(a)).toFixed(1);
    const y1 = (cy + r1 * Math.sin(a)).toFixed(1);
    const x2 = (cx + r * Math.cos(a)).toFixed(1);
    const y2 = (cy + r * Math.sin(a)).toFixed(1);
    ticks.push(`<line class="${isHour ? "clk-tick-h" : "clk-tick-m"}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
  }
  const nums: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const a = ((h * 30 - 90) * Math.PI) / 180;
    const x = (cx + 39 * Math.cos(a)).toFixed(1);
    const y = (cy + 39 * Math.sin(a)).toFixed(1);
    nums.push(`<text class="clk-num" x="${x}" y="${y}">${h}</text>`);
  }
  const minAngle = ((minute * 6 - 90) * Math.PI) / 180;
  const hourAngle = ((((hour % 12) + minute / 60) * 30 - 90) * Math.PI) / 180;
  const mx = (cx + 36 * Math.cos(minAngle)).toFixed(1);
  const my = (cy + 36 * Math.sin(minAngle)).toFixed(1);
  const hx = (cx + 24 * Math.cos(hourAngle)).toFixed(1);
  const hy = (cy + 24 * Math.sin(hourAngle)).toFixed(1);

  return raw(
    `<svg class="clk-svg" viewBox="0 0 120 120" width="${sizePx}" height="${sizePx}">` +
      `<circle class="clk-face" cx="${cx}" cy="${cy}" r="${r}"/>` +
      ticks.join("") +
      nums.join("") +
      `<line class="clk-min" x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}"/>` +
      `<line class="clk-hour" x1="${cx}" y1="${cy}" x2="${hx}" y2="${hy}"/>` +
      `<circle class="clk-pin" cx="${cx}" cy="${cy}" r="3.2"/>` +
      `</svg>`,
  );
}

export function coinSvg(coin: Coin): RawHtml {
  if (coin === 100) {
    return raw(
      `<svg class="bill-svg" viewBox="0 0 68 34" width="68" height="34">` +
        `<rect class="bill-rect" x="2" y="2" width="64" height="30" rx="3"/>` +
        `<rect class="bill-inner" x="6" y="6" width="56" height="22" rx="1.5"/>` +
        `<text class="bill-txt" x="34" y="18">$1</text>` +
        `</svg>`,
    );
  }
  const spec: Record<1 | 5 | 10 | 25, { r: number; label: string; sub: string }> = {
    1: { r: 15, label: "1¢", sub: "P" },
    5: { r: 17, label: "5¢", sub: "N" },
    10: { r: 14, label: "10¢", sub: "D" },
    25: { r: 20, label: "25¢", sub: "Q" },
  };
  const { r, label } = spec[coin];
  const d = r * 2 + 4;
  const c = r + 2;
  return raw(
    `<svg class="coin-svg" viewBox="0 0 ${d} ${d}" width="${d}" height="${d}">` +
      `<circle class="coin-outer" cx="${c}" cy="${c}" r="${r}"/>` +
      `<circle class="coin-inner" cx="${c}" cy="${c}" r="${r - 3}"/>` +
      `<text class="coin-txt" x="${c}" y="${c + 0.5}">${label}</text>` +
      `</svg>`,
  );
}

export function fractionSvg(shape: FractionShape, num: number, den: number, sizePx = 78): RawHtml {
  if (shape === "bar") {
    const w = Math.round(sizePx * 1.9);
    const h = 34;
    const cellW = (w - 4) / den;
    const rects = Array.from({ length: den }, (_, i) => {
      const cls = i < num ? "frac-fill" : "frac-empty";
      return `<rect class="${cls}" x="${(2 + i * cellW).toFixed(1)}" y="3" width="${cellW.toFixed(1)}" height="${h - 6}"/>`;
    });
    return raw(`<svg class="frac-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${rects.join("")}</svg>`);
  }
  const c = 50;
  const r = 44;
  const slices = Array.from({ length: den }, (_, i) => {
    const a0 = (i / den) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / den) * Math.PI * 2 - Math.PI / 2;
    const x0 = (c + r * Math.cos(a0)).toFixed(2);
    const y0 = (c + r * Math.sin(a0)).toFixed(2);
    const x1 = (c + r * Math.cos(a1)).toFixed(2);
    const y1 = (c + r * Math.sin(a1)).toFixed(2);
    const cls = i < num ? "frac-fill" : "frac-empty";
    return `<path class="${cls}" d="M ${c} ${c} L ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1} Z"/>`;
  });
  return raw(`<svg class="frac-svg" viewBox="0 0 100 100" width="${sizePx}" height="${sizePx}">${slices.join("")}</svg>`);
}

function fracInline(num: RawHtml | number, den: RawHtml | number): RawHtml {
  return html`<span class="frac-inline"><span class="frac-n">${num}</span><span class="frac-d">${den}</span></span>`;
}

/* ── Sheet renderers ─────────────────────────────────────────────────────── */

export function threeDigitSheet(ctx: GenContext): Sheet {
  const ps = threeDigitProblems(ctx.difficulty, ctx.rng);
  const cells = ps.map(
    (p, i) =>
      html`<div class="prob vert"><span class="pnum">(${i + 1})</span><table class="col-math"><tr><td></td><td>${p.a}</td></tr><tr><td>${p.op === "+" ? "+" : "−"}</td><td>${p.b}</td></tr><tr class="col-ans"><td></td><td></td></tr></table></div>`,
  );
  return base(
    ctx,
    "Three-digit numbers",
    "Line up ones, tens and hundreds. Start from the ones place!",
    grid(4, cells),
    ps.map((p, i) => `(${i + 1}) ${p.c}`),
  );
}

export function multSheet(ctx: GenContext): Sheet {
  const ps = multProblems(ctx.difficulty, ctx.rng, ctx.focus);
  const isArray = ps[0]?.array ?? false;
  const cells = ps.map((f, i) => {
    const slot = (key: "a" | "b" | "c") => (f.missing === key ? answerBox() : html`<span>${f[key]}</span>`);
    if (f.array) {
      return html`<div class="prob arr-prob"><span class="pnum">(${i + 1})</span><div class="arr-wrap">${dotArraySvg(f.a, f.b)}</div><div class="arr-eq">${slot("a")} × ${slot("b")} = ${slot("c")}</div></div>`;
    }
    return html`<div class="prob fact"><span class="pnum">(${i + 1})</span> ${slot("a")} × ${slot("b")} = ${slot("c")}</div>`;
  });
  const cols = isArray ? 3 : ps.length > 20 ? 3 : 2;
  return base(
    ctx,
    isArray ? "Multiplication arrays" : "Multiplication facts",
    isArray ? "Count the rows and columns, then write the total." : "Work carefully and quickly. Write each missing number in the box.",
    grid(cols, cells),
    ps.map((f, i) => `(${i + 1}) ${f[f.missing]}`),
  );
}

export function divSheet(ctx: GenContext): Sheet {
  const ps = divProblems(ctx.difficulty, ctx.rng, ctx.focus);
  const isVisual = ps[0]?.visual ?? false;
  const hasRemainder = ps.some((p) => p.remainder > 0);
  const cells = ps.map((f, i) => {
    if (f.visual) {
      return html`<div class="prob share-prob"><span class="pnum">(${i + 1})</span> Share ${f.dividend} into ${f.divisor} groups:${shareGroupsSvg(f.divisor, f.quotient)}<div class="arr-eq">${f.dividend} ÷ ${f.divisor} = ${answerBox()}</div></div>`;
    }
    if (f.remainder > 0) {
      return html`<div class="prob fact"><span class="pnum">(${i + 1})</span> ${f.dividend} ÷ ${f.divisor} = ${answerBox()} <span class="rem-r">R</span> ${answerBox()}</div>`;
    }
    const slot = (key: "dividend" | "divisor" | "quotient") => (f.missing === key ? answerBox() : html`<span>${f[key]}</span>`);
    return html`<div class="prob fact"><span class="pnum">(${i + 1})</span> ${slot("dividend")} ÷ ${slot("divisor")} = ${slot("quotient")}</div>`;
  });
  const cols = isVisual ? 2 : hasRemainder ? 2 : ps.length > 18 ? 3 : 2;
  const instructions = isVisual
    ? "Count how many are in each equal group."
    : hasRemainder
      ? "Divide. When there is a leftover, write the remainder after R."
      : "Divide carefully. Write each missing number in the box.";
  return base(
    ctx,
    isVisual ? "Equal sharing" : hasRemainder ? "Division with remainders" : "Division facts",
    instructions,
    grid(cols, cells),
    ps.map((f, i) => (f.remainder > 0 ? `(${i + 1}) ${f.quotient} R ${f.remainder}` : `(${i + 1}) ${f[f.missing]}`)),
  );
}

export function timeSheet(ctx: GenContext): Sheet {
  const ps = timeProblems(ctx.difficulty, ctx.rng);
  const hasElapsed = ps.some((p) => p.kind === "elapsed");
  const hasAfter = ps.some((p) => p.kind === "after");
  const cells = ps.map((p, i) => {
    if (p.kind === "read") {
      return html`<div class="prob clk-prob"><span class="pnum">(${i + 1})</span><div class="clk-wrap">${clockSvg(p.hour, p.minute, 102)}</div><div class="clk-ans">${answerBox()} : ${answerBox()}</div></div>`;
    }
    if (p.kind === "after") {
      return html`<div class="prob clk-prob"><span class="pnum">(${i + 1})</span><div class="clk-wrap">${clockSvg(p.hour, p.minute, 92)}</div><div class="clk-prompt">In <b>${p.addMinutes} min</b>, what time is it?</div><div class="clk-ans">${answerBox()} : ${answerBox()}</div></div>`;
    }
    return html`<div class="prob clk-prob"><span class="pnum">(${i + 1})</span><div class="clk-pair">${clockSvg(p.startHour, p.startMinute, 84)}<span class="clk-arrow">→</span>${clockSvg(p.endHour, p.endMinute, 84)}</div><div class="clk-prompt">How many minutes passed?</div><div class="clk-ans">${answerBox()} min</div></div>`;
  });
  const cols = hasElapsed || hasAfter ? 2 : 3;
  const instructions = hasElapsed
    ? "Read the clocks carefully. Write the new time or how many minutes passed."
    : hasAfter
      ? "Read each clock. On 'In __ min' problems, count forward to find the new time."
      : "Look at the short hour hand and long minute hand. Write the time.";
  return base(
    ctx,
    hasElapsed ? "Elapsed time" : "Telling time",
    instructions,
    grid(cols, cells),
    ps.map((p, i) => `(${i + 1}) ${p.answer}`),
  );
}

export function moneySheet(ctx: GenContext): Sheet {
  const ps = moneyProblems(ctx.difficulty, ctx.rng);
  const hasChange = ps.some((p) => p.kind === "change");
  const allChange = ps.every((p) => p.kind === "change");
  const cells = ps.map((p, i) => {
    if (p.kind === "count") {
      return html`<div class="prob money-prob"><span class="pnum">(${i + 1})</span><div class="coin-row">${p.coins.map((c) => coinSvg(c))}</div><div class="money-ans">Total = ${answerBox(true)}</div></div>`;
    }
    const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
    const itemDesc = p.items.map((it) => `${withArticle(it.name)} (${formatMoney(it.cents)})`).join(" and ");
    return html`<div class="prob money-prob"><span class="pnum">(${i + 1})</span><div class="money-q">You pay <b>${formatMoney(p.paidCents)}</b> for ${itemDesc}.</div><div class="money-ans">Change = ${answerBox(true)}</div></div>`;
  });
  const instructions = allChange
    ? "Find the change after buying the item(s). Write ¢ or $ in your answer."
    : hasChange
      ? "Count the coins and bills, or find the change. Include ¢ or $."
      : "Count the coins carefully. Write the total (with ¢ or $).";
  return base(
    ctx,
    allChange ? "Making change" : "Coins and money",
    instructions,
    grid(2, cells),
    ps.map((p, i) => `(${i + 1}) ${p.answer}`),
  );
}

export function fractionSheet(ctx: GenContext): Sheet {
  const ps = fractionProblems(ctx.difficulty, ctx.rng);
  const kindSet = new Set(ps.map((p) => p.kind));
  const cells = ps.map((p, i) => {
    if (p.kind === "identify") {
      return html`<div class="prob frac-prob"><span class="pnum">(${i + 1})</span><div class="frac-vis">${fractionSvg(p.shape, p.num, p.den, 74)}</div><div class="frac-q">Shaded = ${fracInline(html`<span class="frac-box"></span>`, html`<span class="frac-box"></span>`)}</div></div>`;
    }
    if (p.kind === "shade") {
      return html`<div class="prob frac-prob"><span class="pnum">(${i + 1})</span><div class="frac-vis">${fractionSvg(p.shape, 0, p.den, 74)}</div><div class="frac-q">Shade ${fracInline(p.num, p.den)} of the shape</div></div>`;
    }
    if (p.kind === "compare") {
      if (p.showVisual) {
        return html`<div class="prob frac-cmp"><span class="pnum">(${i + 1})</span><div class="frac-cmp-row"><div class="frac-side">${fractionSvg(p.shape, p.aNum, p.aDen, 56)}${fracInline(p.aNum, p.aDen)}</div><span class="cmp-circle"></span><div class="frac-side">${fractionSvg(p.shape, p.bNum, p.bDen, 56)}${fracInline(p.bNum, p.bDen)}</div></div></div>`;
      }
      return html`<div class="prob big frac-cmp-num"><span class="pnum">(${i + 1})</span> ${fracInline(p.aNum, p.aDen)} <span class="cmp-circle"></span> ${fracInline(p.bNum, p.bDen)}</div>`;
    }
    if (p.kind === "equiv") {
      const rightNum = p.missing === "bNum" ? html`<span class="frac-box"></span>` : p.bNum;
      const rightDen = p.missing === "bDen" ? html`<span class="frac-box"></span>` : p.bDen;
      return html`<div class="prob big frac-eq"><span class="pnum">(${i + 1})</span> ${fracInline(p.aNum, p.aDen)} = ${fracInline(rightNum, rightDen)}</div>`;
    }
    return html`<div class="prob big frac-eq"><span class="pnum">(${i + 1})</span> ${fracInline(p.num, p.den)} of ${p.total} = ${answerBox()}</div>`;
  });
  const cols = 2;
  const title = kindSet.has("equiv")
    ? "Equivalent fractions & parts of a set"
    : kindSet.has("compare")
      ? "Comparing fractions"
      : "Fractions";
  const instructions = kindSet.has("equiv")
    ? "Fill in each missing number to make equal fractions or find the fraction of a group."
    : kindSet.has("compare")
      ? "Write >, < or = in each circle to compare the fractions."
      : "Write the fraction that is shaded (top = shaded parts, bottom = all equal parts), or shade the fraction shown.";
  return base(
    ctx,
    title,
    instructions,
    grid(cols, cells),
    ps.map((p, i) => `(${i + 1}) ${p.answer}`),
  );
}
