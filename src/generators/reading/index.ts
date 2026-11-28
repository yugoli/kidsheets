import { scale } from "../../core/difficulty.js";
import { html, type RawHtml } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { choiceRow, grid, traceRow, wordCell, writingLines } from "../../render/components.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { ALPHABET, CVC_WORDS, LETTER_PICTURES, LOWER_ORDER, SENTENCES, SIGHT_WORDS, UPPER_ORDER } from "./data.js";
import { generatePassage, pickPassage, type Passage } from "./passages.js";

/** Tracing / sight-word practice sheets are not item-scored. */
const UNSCORED = new Set(["reading.trace", "reading.sight"]);

function sheet(ctx: GenContext, title: string, instructions: string, body: RawHtml, answers: readonly string[], parentNote?: string): Sheet {
  const scoreTotal = UNSCORED.has(ctx.level.generator) ? undefined : answers.length;
  return { code: sheetCode(ctx), subject: "reading", title, instructions, body: String(body), answers, parentNote, targetMinutes: ctx.level.targetMinutes, scoreTotal };
}

/** Sequential window over a list, wrapping around (Kumon: work through in order). */
function windowAt<T>(list: readonly T[], sheetIndex: number, size: number): T[] {
  const start = (sheetIndex * size) % list.length;
  return Array.from({ length: size }, (_, i) => list[(start + i) % list.length]!);
}

const traceLetters = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const upper = ctx.level.params?.case !== "lower";
  const order = upper ? UPPER_ORDER : LOWER_ORDER;
  const shaky = ctx.focus.filter((f) => f.length === 1).map((f) => (upper ? f.toUpperCase() : f.toLowerCase())).filter((f) => order.includes(f));
  const fresh = windowAt(order, ctx.sheetIndex, scale(d, 2, 5));
  const letters = [...new Set([...shaky.slice(0, 2), ...fresh])].slice(0, Math.max(fresh.length, 2));
  const traces = scale(d, 6, 2);
  const rows = letters.map((l) => {
    const [emoji, word] = LETTER_PICTURES[l.toUpperCase()]!;
    return html`<div class="letter-block"><div class="letter-pic"><span class="big-emoji">${emoji}</span><span>${l.toUpperCase()}${l.toLowerCase()} is for <b>${word}</b></span></div>${traceRow(l, traces, 7 - traces)}</div>`;
  });
  return [sheet(ctx, upper ? "Capital letters" : "Lowercase letters", "Say the letter's sound. Trace the gray letters, then write your own.", html`${rows}`, [`Letters: ${letters.join(" ")}`], "Say the sound, not just the name: “B says /b/ like bear.”")];
};

const matchLetters = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const n = scale(ctx.difficulty, 4, 8);
  const letters = ctx.rng.sample(ALPHABET, n);
  const right = ctx.rng.shuffle(letters);
  const body = html`<div class="match">${letters.map(
    (l, i) => html`<div class="match-row"><span class="match-item">${l}<span class="match-dot"></span></span><span class="match-gap"></span><span class="match-item"><span class="match-dot"></span>${right[i]!.toLowerCase()}</span></div>`,
  )}</div>`;
  return [sheet(ctx, "Big letter, small letter", "Draw a line from each capital letter to its lowercase partner.", body, letters.map((l) => `${l} → ${l.toLowerCase()}`))];
};

const firstSounds = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const choices = scale(d, 2, 4);
  const pool = ALPHABET.filter((l) => l !== "X");
  const targets = ctx.rng.sample(pool, scale(d, 6, 10));
  const cells = targets.map((l) => {
    const [emoji, word] = LETTER_PICTURES[l]!;
    const options = ctx.rng.shuffle([l, ...ctx.rng.sample(pool.filter((x) => x !== l), choices - 1)]);
    return html`<div class="prob sound"><span class="big-emoji" title="${word}">${emoji}</span>${choiceRow(options.map((o) => o.toLowerCase()))}</div>`;
  });
  return [sheet(ctx, "First sounds", "Say the picture's name. Circle the letter it starts with.", grid(2, cells), targets.map((l, i) => `${i + 1}. ${LETTER_PICTURES[l]![1]} → ${l.toLowerCase()}`), "Name each picture aloud first (e.g. “insect”, “octopus”) so the word is clear.")];
};

const cvc = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const n = scale(d, 6, 10);
  const review = CVC_WORDS.filter(([w]) => ctx.focus.includes(w)).slice(0, 3);
  const words = [...review, ...ctx.rng.sample(CVC_WORDS.filter((e) => !review.includes(e)), n - review.length)];
  const hide = d <= 3 ? 0 : d <= 6 ? 1 : -1; // first letter, vowel, or whole word
  const cells = words.map(([w, emoji]) => {
    const boxes = w.split("").map((ch, i) => (hide === -1 || i === hide ? html`<span class="letter-box"></span>` : html`<span class="letter-box filled">${ch}</span>`));
    return html`<div class="prob cvc"><span class="big-emoji">${emoji}</span><span class="letter-boxes">${boxes}</span></div>`;
  });
  const how = hide === 0 ? "Write the first letter." : hide === 1 ? "Write the missing middle sound." : "Sound it out and write the whole word.";
  return [sheet(ctx, "Three-letter words", `Say the picture's name slowly. ${how}`, grid(2, cells), words.map(([w], i) => `${i + 1}. ${w}`))];
};

const sight = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const tier = d <= 4 ? 0 : d <= 7 ? 1 : 2;
  const list = SIGHT_WORDS[tier]!;
  const count = scale(d, 4, 6);
  const review = ctx.focus.filter((f) => list.includes(f)).slice(0, 2);
  const words = [...new Set([...review, ...windowAt(list, ctx.sheetIndex, count)])].slice(0, count);
  const rows = words.map((w) => {
    const distractors = ctx.rng.sample(list.filter((x) => x !== w), 3);
    const row = ctx.rng.shuffle([w, w, ...distractors]);
    return html`<div class="sight-row"><div class="sight-write">${wordCell(w, "model")}${wordCell(w, "trace")}${wordCell(w, "blank")}</div><div class="sight-find">Circle <b>${w}</b>: ${choiceRow(row)}</div></div>`;
  });
  return [sheet(ctx, "Sight words", "Read the word. Trace it, write it, then circle it every time you see it.", html`${rows}`, words.map((w) => `${w} (appears twice in its row)`))];
};

const sentences = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const picks = ctx.rng.sample(SENTENCES, scale(d, 4, 7));
  const copy = d >= 7;
  const rows = picks.map(([s, correct, wrong]) => {
    const options = ctx.rng.shuffle([correct, ...wrong]);
    return html`<div class="sentence-row"><div class="sentence">${s}</div>${choiceRow(options)}${copy ? writingLines(1) : ""}</div>`;
  });
  return [sheet(ctx, "Read and match", `Read each sentence. Circle the picture that matches.${copy ? " Then copy the sentence." : ""}`, html`${rows}`, picks.map(([s, c], i) => `${i + 1}. ${c}  (${s})`))];
};

const passage = async (ctx: GenContext): Promise<readonly Sheet[]> => {
  let p: Passage = pickPassage(ctx.difficulty, ctx.sheetIndex);
  if (ctx.ai.text) {
    try {
      p = await generatePassage(ctx.ai.text, { age: ctx.child.age, difficulty: ctx.difficulty, rng: ctx.rng, cacheKey: `${ctx.child.id}/${sheetCode(ctx)}` });
    } catch (error) {
      ctx.warn(`AI passage failed, using built-in passage: ${(error as Error).message}`);
    }
  }
  const lineCount = ctx.difficulty <= 3 ? 1 : 2;
  const body = html`<article class="passage"><h2>${p.title}</h2>${p.text.split(/\n+/).map((para) => html`<p>${para}</p>`)}</article>
    <div class="questions">${p.questions.map((q, i) => html`<div class="q"><div>${i + 1}. ${q.q}</div>${writingLines(lineCount)}</div>`)}</div>
    <div class="reflect">Draw your favorite part on the back! ✏️</div>`;
  return [sheet(ctx, "Read a story", "Read the story (out loud is great). Then answer the questions.", body, p.questions.map((q, i) => `${i + 1}. ${q.a}`), "Ask the child to point to where the story says the answer.")];
};

export const readingGenerators: Readonly<Record<string, Generator>> = {
  "reading.trace": traceLetters,
  "reading.match": matchLetters,
  "reading.sounds": firstSounds,
  "reading.cvc": cvc,
  "reading.sight": sight,
  "reading.sentences": sentences,
  "reading.passage": passage,
};
