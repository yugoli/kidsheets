import { scale } from "../../core/difficulty.js";
import { html } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { CHAR_SETS, PHRASES, type CharEntry } from "./charsets.js";
import { pinyinOf } from "./pinyin.js";
import { storySheet, wordsSheet } from "./school.js";
import { hanziCell, strokeOrderStrip, strokesFor } from "./strokes.js";

export { pinyinOf };

const CELLS_PER_ROW = 8;

function charBlock(entry: CharEntry, traces: number, showStrokes: boolean) {
  const [char, meaning, emoji] = entry;
  const blanks = CELLS_PER_ROW - 1 - traces;
  return html`<div class="hz-block">
    <div class="hz-head">
      ${hanziCell(char, "model")}
      <div class="hz-info"><div class="hz-pinyin">${pinyinOf(char)}</div><div>${emoji} ${meaning}</div><div class="hz-count">${strokesFor(char).length} 笔 strokes</div></div>
      ${showStrokes ? strokeOrderStrip(char) : ""}
    </div>
    <div class="hz-row">${[
      ...Array.from({ length: traces }, () => hanziCell(char, "trace")),
      ...Array.from({ length: blanks }, () => hanziCell(char, "blank")),
    ]}</div>
  </div>`;
}

function phraseBlock(phrase: string, meaning: string) {
  const chars = [...phrase];
  return html`<div class="hz-phrase"><div class="hz-phrase-label">${pinyinOf(phrase)} · ${meaning}</div><div class="hz-row">${[
    ...chars.map((c) => hanziCell(c, "trace")),
    ...chars.map((c) => hanziCell(c, "blank")),
  ]}</div></div>`;
}

function matchBlock(entries: readonly CharEntry[], rngShuffle: <T>(x: readonly T[]) => T[]) {
  const right = rngShuffle(entries);
  return html`<div class="match hz-match">${entries.map(
    (e, i) => html`<div class="match-row"><span class="match-item hz-big">${e[0]}<span class="match-dot"></span></span><span class="match-gap"></span><span class="match-item"><span class="match-dot"></span><span class="big-emoji">${right[i]![2]}</span></span></div>`,
  )}</div>`;
}

const hanziSheet: Generator = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const setName = String(ctx.level.params?.set ?? "numbers");
  const set = CHAR_SETS[setName];
  if (!set) throw new Error(`Unknown Chinese character set "${setName}"`);

  const perSheet = scale(d, 2, 4);
  const start = (ctx.sheetIndex * perSheet) % set.length;
  const fresh = Array.from({ length: perSheet }, (_, i) => set[(start + i) % set.length]!);
  // Characters flagged in photo reviews come back first (from any set already taught).
  const allEntries = Object.values(CHAR_SETS).flat();
  const repeat = ctx.focus.flatMap((c) => allEntries.filter((e) => e[0] === c).slice(0, 1)).slice(0, 2);
  const entries = [...new Map([...repeat, ...fresh].map((e) => [e[0], e])).values()].slice(0, perSheet);
  const traces = scale(d, 5, 2);
  const showStrokes = d <= 8;

  const phrases = d >= 6 ? ctx.rng.sample(PHRASES[setName] ?? [], d >= 9 ? 2 : 1) : [];
  const matching = d >= 3 && perSheet <= 3 ? matchBlock(entries, ctx.rng.shuffle) : "";
  const body = html`${entries.map((e) => charBlock(e, traces, showStrokes))}
    ${phrases.length ? html`<h3 class="sub">词语 Words</h3>${phrases.map(([p, m]) => phraseBlock(p, m))}` : ""}
    ${matching ? html`<h3 class="sub">连一连 Match</h3>${matching}` : ""}`;

  return [
    {
      code: sheetCode(ctx),
      subject: "chinese",
      title: `写汉字 · ${ctx.level.title}`,
      instructions: "Say the character aloud. Follow the stroke order, trace the gray ones, then write your own in the grid.",
      body: String(body),
      answers: [
        entries.map((e) => `${e[0]} ${pinyinOf(e[0])} (${e[1]})`).join(", "),
        ...phrases.map(([p, m]) => `${p} ${pinyinOf(p)} — ${m}`),
      ],
      parentNote: "Stroke order basics: top before bottom, left before right, horizontal before vertical.",
      targetMinutes: ctx.level.targetMinutes,
    },
  ];
};

export const chineseGenerators: Readonly<Record<string, Generator>> = {
  "chinese.hanzi": hanziSheet,
  "chinese.words": wordsSheet,
  "chinese.story": storySheet,
};
