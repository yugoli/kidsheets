import { html, raw, type RawHtml } from "../core/html.js";
import type { ChildRef, Sheet } from "../core/schema.js";
import { binderNumber, SECTIONS, sectionLabel } from "../curriculum/binder.js";
import { sheetQrSvg } from "../qr.js";
import { BW_CSS, BW_FONT_LINK, CSS, FONT_LINK } from "./styles.js";

export type Paper = "letter" | "a4";
export type Printer = "bw" | "color";

/** Page margins in inches; the wider left margin leaves room for hole punching. */
const MARGIN_IN = { top: 0.45, right: 0.45, bottom: 0.45, left: 0.75 } as const;
const PAPER_IN: Readonly<Record<Paper, { readonly w: number; readonly h: number }>> = {
  letter: { w: 8.5, h: 11 },
  a4: { w: 8.27, h: 11.69 },
};
const CSS_PX_PER_IN = 96;

/** Printable area inside the margins, in CSS px. */
export function printableArea(paper: Paper): { readonly widthPx: number; readonly heightPx: number } {
  const { w, h } = PAPER_IN[paper];
  return { widthPx: (w - MARGIN_IN.left - MARGIN_IN.right) * CSS_PX_PER_IN, heightPx: (h - MARGIN_IN.top - MARGIN_IN.bottom) * CSS_PX_PER_IN };
}

/** Smallest zoom used to squeeze a long sheet onto one page; below this text gets too small. */
export const MIN_FIT_SCALE = 0.6;

/** Zoom that makes a sheet of `heightPx` fit within `limitPx` (1 when it already fits). */
export function fitScale(heightPx: number, limitPx: number): number {
  return heightPx <= limitPx ? 1 : Math.max(MIN_FIT_SCALE, limitPx / heightPx);
}

const SUBJECT_ICON: Readonly<Record<string, string>> = {
  math: "🔢",
  reading: "📖",
  chinese: "🀄",
  science: "🔬",
  philosophy: "💭",
  coloring: "🎨",
};

/** Big colored binder tab: section + curriculum-based sheet number (e.g. M09-001). */
export function binderTab(sheet: Sheet): RawHtml {
  const section = SECTIONS[sheet.subject];
  return html`<div class="btab" style="--tab:${section.color}"><div class="btab-sec">${sectionLabel(sheet.subject)}</div><div class="btab-no">${binderNumber(sheet.subject, sheet.code)}</div></div>`;
}

export function sheetHeader(child: ChildRef, sheet: Sheet, date: string): RawHtml {
  return html`<div class="hdr-row">${binderTab(sheet)}<div class="hdr">
      <div><div class="lbl">Name</div><div class="f">${child.name}</div></div>
      <div><div class="lbl">Date</div><div class="f">${date}</div></div>
      <div><div class="lbl">Time${sheet.targetMinutes ? html` (goal ${sheet.targetMinutes}m)` : ""}</div><div class="f">&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;&nbsp;→&nbsp;&nbsp;&nbsp;&nbsp;:</div></div>
      <div><div class="lbl">Score</div><div class="f">${sheet.scoreTotal ? html`&nbsp;&nbsp;&nbsp;&nbsp;/ ${sheet.scoreTotal}` : html`⭐ ⭐ ⭐`}</div></div>
    </div>${sheetQrSvg(child.id, sheet.code)}</div>
    <div class="meta"><span>${SUBJECT_ICON[sheet.subject] ?? ""} ${sheet.subject.toUpperCase()}</span><span>sheet ${sheet.code} · kid:${child.id}</span></div>`;
}

export function renderSheet(child: ChildRef, sheet: Sheet, date: string): RawHtml {
  return html`<section class="sheet">
    ${sheetHeader(child, sheet, date)}
    <h1>${sheet.title}</h1>
    <div class="instructions">${child.reads === false ? html`<b>🔊 Grown-up reads:</b> ` : ""}${sheet.instructions}</div>
    ${raw(sheet.body)}
    ${sheet.parentNote ? html`<div class="parent-note">For grown-ups: ${sheet.parentNote}</div>` : ""}
  </section>`;
}

export function renderAnswerKey(child: ChildRef, sheets: readonly { sheet: Sheet; date: string }[]): RawHtml {
  return html`<section class="sheet">
    <h1>Answer key · ${child.name}</h1>
    <div class="key-sheet">${sheets.map(
      ({ sheet, date }) => html`<div class="key-block"><h3>${binderNumber(sheet.subject, sheet.code)} · ${sheet.title} <span class="hint">${date}</span></h3><ul>${sheet.answers.map((a) => html`<li>${a}</li>`)}</ul></div>`,
    )}</div>
  </section>`;
}

export function htmlDocument(title: string, pages: RawHtml | readonly RawHtml[], paper: Paper = "letter", printer: Printer = "bw"): string {
  const size = paper === "a4" ? "A4" : "Letter";
  const bw = printer === "bw";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/[<>&"]/g, "")}</title>${FONT_LINK}${bw ? BW_FONT_LINK : ""}<style>@page { size: ${size}; margin: ${MARGIN_IN.top}in ${MARGIN_IN.right}in ${MARGIN_IN.bottom}in ${MARGIN_IN.left}in; }${CSS}${bw ? BW_CSS : ""}</style></head><body class="${printer}">${String(html`${pages}`)}</body></html>`;
}
