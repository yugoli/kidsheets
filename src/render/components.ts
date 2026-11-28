import { html, type RawHtml } from "../core/html.js";

/** Reusable printable building blocks. All sizes are in CSS units suited to print. */

export type GlyphMode = "model" | "trace" | "blank";

/** One handwriting cell with top / dashed mid / base guide lines. */
export function glyphCell(char: string, mode: GlyphMode, size: "lg" | "md" = "lg"): RawHtml {
  return html`<span class="glyph glyph-${size} glyph-${mode}"><span>${mode === "blank" ? "" : char}</span></span>`;
}

/** A row: one solid model, `traces` gray copies to trace, `blanks` empty cells. */
export function traceRow(char: string, traces: number, blanks: number, size: "lg" | "md" = "lg"): RawHtml {
  const cells = [
    glyphCell(char, "model", size),
    ...Array.from({ length: traces }, () => glyphCell(char, "trace", size)),
    ...Array.from({ length: blanks }, () => glyphCell(char, "blank", size)),
  ];
  return html`<div class="trace-row">${cells}</div>`;
}

/** A whole word on handwriting lines: solid model, gray trace, or blank space. */
export function wordCell(word: string, mode: GlyphMode): RawHtml {
  return html`<span class="word word-${mode}" style="--chars:${word.length}"><span>${mode === "blank" ? "" : word}</span></span>`;
}

export function answerBox(wide = false): RawHtml {
  return html`<span class="ans${wide ? " ans-wide" : ""}"></span>`;
}

/** Emoji repeated n times, wrapped in rows of 5 so groups are easy to count. */
export function emojiGroup(emoji: string, n: number): RawHtml {
  const rows = Array.from({ length: Math.ceil(n / 5) }, (_, r) =>
    html`<span class="eg-row">${Array.from({ length: Math.min(5, n - r * 5) }, () => html`<span>${emoji}</span>`)}</span>`,
  );
  return html`<span class="emoji-group">${rows}</span>`;
}

/** Ten-frame(s) with n filled dots; supports up to 20. */
export function tenFrames(n: number): RawHtml {
  const frames = n > 10 ? [10, n - 10] : [n];
  return html`<span class="tenframes">${frames.map(
    (filled) =>
      html`<span class="tenframe">${Array.from({ length: 10 }, (_, i) =>
        html`<span class="tf-cell">${i < filled ? html`<span class="dot"></span>` : ""}</span>`,
      )}</span>`,
  )}</span>`;
}

export function workBox(label: string, heightIn = 1.1): RawHtml {
  return html`<div class="work" style="height:${heightIn}in"><span class="work-label">${label}</span></div>`;
}

export function writingLines(count: number): RawHtml {
  return html`<div class="lines">${Array.from({ length: count }, () => html`<div class="line"></div>`)}</div>`;
}

export function drawBox(label: string, heightIn = 2.4): RawHtml {
  return html`<div class="draw" style="height:${heightIn}in"><span class="work-label">${label}</span></div>`;
}

/** Grid with a fixed number of columns. */
export function grid(cols: number, items: readonly RawHtml[], extraClass = ""): RawHtml {
  return html`<div class="grid ${extraClass}" style="--cols:${cols}">${items}</div>`;
}

export function choiceRow(options: readonly string[]): RawHtml {
  return html`<span class="choices">${options.map((o) => html`<span class="choice">${o}</span>`)}</span>`;
}

export function section(title: string, body: RawHtml | readonly RawHtml[]): RawHtml {
  return html`<section class="sec"><h3>${title}</h3>${body}</section>`;
}
