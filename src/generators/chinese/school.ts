import { z } from "zod";
import { scale } from "../../core/difficulty.js";
import { html, type RawHtml } from "../../core/html.js";
import { hanChars, type Sheet } from "../../core/schema.js";
import { choiceRow, writingLines } from "../../render/components.js";
import { sheetCode, type GenContext } from "../types.js";
import { CHAR_SETS } from "./charsets.js";
import { pinyinOf } from "./pinyin.js";
import { PASSAGES, SENTENCES, WORDS, type ChinesePassage } from "./school-data.js";
import { hanziCell, hasStrokes, strokeOrderStrip, strokesFor } from "./strokes.js";

/** Characters in the built-in ladder: the fallback "known" set when the config doesn't list one. */
const LADDER_CHARS = hanChars(Object.values(CHAR_SETS).flatMap((s) => s.map((e) => e[0])).join(""));
const LADDER_MEANING = new Map(Object.values(CHAR_SETS).flatMap((s) => s.map((e) => [e[0], e[1]] as const)));

/** Write-it-yourself cells per new character, before the 组词 boxes (fits a letter-size row). */
const PRACTICE_CELLS = 5;

/** Characters a passage may use that the child hasn't learned; each gets pinyin printed above it. */
export const MAX_UNKNOWN_IN_STORY = 3;

export interface CharPlan {
  /** Everything the sheet may ask the child to read. */
  readonly allowed: ReadonlySet<string>;
  /** Characters taught for the first time on this sheet. */
  readonly fresh: readonly string[];
  /** A character from photo reviews to practice again. */
  readonly review: readonly string[];
  /** Legacy bootstrap: characters from earlier sheets when `taught` wasn't recorded yet. */
  readonly priorBootstrap?: readonly string[];
}

/**
 * Which characters a sheet teaches and may use. New characters walk through `learning` in order
 * (skipping ones already known or already taught on earlier sheets); everything taught counts as readable.
 */
export function planChars(ctx: Pick<GenContext, "known" | "learning" | "sheetIndex" | "difficulty" | "focus" | "taught">): CharPlan {
  const known = ctx.known?.length ? ctx.known : LADDER_CHARS;
  const knownSet = new Set(known);
  const queue = (ctx.learning ?? []).filter((c) => !knownSet.has(c) && hasStrokes(c));
  const perSheet = ctx.difficulty <= 5 ? 2 : 3;
  // Prefer persisted taught characters so difficulty changes (2 ↔ 3 per sheet) never skip or repeat;
  // fall back to sheetIndex * perSheet for legacy progress files or direct calls without `taught`.
  const useTaught = ctx.taught !== undefined && (ctx.taught.length > 0 || ctx.sheetIndex === 0);
  let prior: readonly string[];
  let fresh: readonly string[];
  let priorBootstrap: readonly string[] | undefined;
  if (useTaught) {
    const taughtSet = new Set(ctx.taught);
    prior = ctx.taught!;
    fresh = queue.filter((c) => !taughtSet.has(c)).slice(0, perSheet);
  } else {
    const start = ctx.sheetIndex * perSheet;
    prior = queue.slice(0, start);
    fresh = queue.slice(start, start + perSheet);
    if (prior.length) priorBootstrap = prior;
  }
  const allowed = new Set([...known, ...prior, ...fresh]);
  const review = ctx.focus.filter((c) => allowed.has(c) && !fresh.includes(c) && hasStrokes(c)).slice(0, 1);
  return { allowed, fresh, review, ...(priorBootstrap ? { priorBootstrap } : {}) };
}

export const unknownChars = (text: string, allowed: ReadonlySet<string>): string[] => hanChars(text).filter((c) => !allowed.has(c));
const fits = (text: string, allowed: ReadonlySet<string>) => unknownChars(text, allowed).length === 0;

// ---------- Claude content ----------

const WordItem = z.object({ word: z.string(), meaning: z.string() });
const SentenceItem = z.object({ sentence: z.string(), answer: z.string(), distractors: z.array(z.string()), meaning: z.string() });
const NewChar = z.object({ char: z.string(), meaning: z.string() });
const WordsContent = z.object({ newChars: z.array(NewChar), words: z.array(WordItem), sentences: z.array(SentenceItem) });
type WordsContent = z.infer<typeof WordsContent>;

const WORDS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["newChars", "words", "sentences"],
  properties: {
    newChars: { type: "array", items: { type: "object", additionalProperties: false, required: ["char", "meaning"], properties: { char: { type: "string" }, meaning: { type: "string" } } } },
    words: { type: "array", items: { type: "object", additionalProperties: false, required: ["word", "meaning"], properties: { word: { type: "string" }, meaning: { type: "string" } } } },
    sentences: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["sentence", "answer", "distractors", "meaning"],
        properties: { sentence: { type: "string" }, answer: { type: "string" }, distractors: { type: "array", items: { type: "string" } }, meaning: { type: "string" } },
      },
    },
  },
} as const;

const CHILD_SYSTEM =
  "You write Simplified Chinese practice content for a young child in a Mandarin immersion elementary program. Use natural, everyday Mandarin a child would hear at home and school. Only use characters from the allowed list the user gives you (Chinese punctuation is fine); the child cannot read anything else. Keep it warm and concrete; no brands, nothing scary.";

async function claudeWords(ctx: GenContext, plan: CharPlan, counts: { words: number; sentences: number }): Promise<WordsContent | undefined> {
  if (!ctx.ai.text) return undefined;
  try {
    return await ctx.ai.text.generateJson({
      cacheKey: `${ctx.child.id}/${sheetCode(ctx)}`,
      system: CHILD_SYSTEM,
      prompt: [
        `Allowed characters: ${[...plan.allowed].join("")}`,
        `New characters today: ${plan.fresh.join(" ") || "(none — review)"}`,
        `1. newChars: for each new character, a short English meaning (1-4 words).`,
        `2. words: ${counts.words + 4} common two-character words (only allowed characters). Use each new character in at least two words; the rest should mix recently learned characters.`,
        `3. sentences: ${counts.sentences + 2} short sentences (5-12 characters, only allowed characters) a ${ctx.child.age}-year-old would say. For each, "answer" is ONE character in the sentence to blank out, and "distractors" are two allowed characters that make the sentence clearly wrong (not just odd). Use the new characters as answers where natural. "meaning" is an English translation.`,
      ].join("\n"),
      schema: WORDS_JSON_SCHEMA,
      parse: (v) => WordsContent.parse(v),
    });
  } catch (error) {
    ctx.warn(`AI word practice failed, using built-in words: ${(error as Error).message}`);
    return undefined;
  }
}

// ---------- items ----------

interface FillWord {
  readonly word: string;
  readonly meaning: string;
  /** Index of the character to leave blank. */
  readonly blank: number;
}
interface FillSentence {
  readonly sentence: string;
  readonly answer: string;
  readonly options: readonly string[];
  readonly meaning: string;
}

function pickWords(ctx: GenContext, plan: CharPlan, ai: WordsContent | undefined, n: number): FillWord[] {
  const target = new Set([...plan.fresh, ...plan.review]);
  const candidates = [...(ai?.words ?? []).map((w) => [w.word.trim(), w.meaning.trim()] as const), ...ctx.rng.shuffle(WORDS)];
  const seen = new Set<string>();
  const ok = candidates.filter(([w]) => {
    const chars = [...w];
    const valid = chars.length >= 2 && chars.length <= 3 && hanChars(w).length === chars.length && fits(w, plan.allowed) && !seen.has(w);
    if (valid) seen.add(w);
    return valid;
  });
  // Words with today's characters first, so the new ones get practiced.
  const ordered = [...ok.filter(([w]) => [...w].some((c) => target.has(c))), ...ok.filter(([w]) => ![...w].some((c) => target.has(c)))];
  return ordered.slice(0, n).map(([word, meaning]) => {
    const chars = [...word];
    const hit = chars.findIndex((c) => target.has(c));
    return { word, meaning, blank: hit >= 0 ? hit : ctx.rng.int(0, chars.length - 1) };
  });
}

function validSentence(s: { sentence: string; answer: string; distractors: readonly string[] }, allowed: ReadonlySet<string>): boolean {
  const answer = s.answer.trim();
  const ds = s.distractors.map((d) => d.trim());
  return (
    hanChars(answer).length === 1 &&
    [...answer].length === 1 &&
    s.sentence.split(answer).length === 2 &&
    hanChars(s.sentence).length >= 3 &&
    [...s.sentence].length <= 16 &&
    fits(s.sentence, allowed) &&
    ds.length >= 2 &&
    ds.every((d) => [...d].length === 1 && allowed.has(d) && d !== answer && !s.sentence.includes(d))
  );
}

function pickSentences(ctx: GenContext, plan: CharPlan, ai: WordsContent | undefined, n: number): FillSentence[] {
  const builtIn = ctx.rng.shuffle(SENTENCES).map(([marked, ds, meaning]) => {
    const answer = /\{(.)\}/u.exec(marked)?.[1] ?? "";
    return { sentence: marked.replace(/[{}]/g, ""), answer, distractors: [...ds], meaning };
  });
  const all = [...(ai?.sentences ?? []).map((s) => ({ ...s, sentence: s.sentence.trim(), answer: s.answer.trim() })), ...builtIn];
  const seen = new Set<string>();
  return all
    .filter((s) => validSentence(s, plan.allowed) && !seen.has(s.sentence) && (seen.add(s.sentence), true))
    .slice(0, n)
    .map((s) => ({ sentence: s.sentence, answer: s.answer, meaning: s.meaning, options: ctx.rng.shuffle([s.answer, ...s.distractors.slice(0, 2).map((d) => d.trim())]) }));
}

// ---------- rendering ----------

function newCharBlock(char: string, meaning: string, traces: number): RawHtml {
  const blanks = Math.max(0, PRACTICE_CELLS - traces);
  return html`<div class="hz-block">
    <div class="hz-head">
      ${hanziCell(char, "model")}
      <div class="hz-info"><div class="hz-pinyin">${pinyinOf(char)}</div><div>${meaning}</div><div class="hz-count">${strokesFor(char).length} 笔 strokes</div></div>
      ${strokeOrderStrip(char)}
    </div>
    <div class="hz-row">${[...Array.from({ length: traces }, () => hanziCell(char, "trace")), ...Array.from({ length: blanks }, () => hanziCell(char, "blank"))]}<span class="hz-zuci">组词 ${hanziCell(char, "model")}${hanziCell(char, "blank")}<span class="hz-gap"></span>${hanziCell(char, "blank")}${hanziCell(char, "model")}</span></div>
  </div>`;
}

function fillWordCell(w: FillWord, showMeaning: boolean): RawHtml {
  const cells = [...w.word].map((c, i) => hanziCell(c, i === w.blank ? "blank" : "model"));
  return html`<div class="hz-fill"><div class="hz-fill-py">${pinyinOf(w.word)}</div><div class="hz-row">${cells}</div>${showMeaning ? html`<div class="hz-fill-en">${w.meaning}</div>` : ""}</div>`;
}

function sentenceRow(s: FillSentence, i: number): RawHtml {
  const [before, after] = s.sentence.split(s.answer) as [string, string];
  return html`<div class="zh-sentence"><span class="zh-text">${i + 1}. ${before}<span class="zh-blank">（　）</span>${after}</span>${choiceRow(s.options)}</div>`;
}

function meaningOf(char: string, ai: WordsContent | undefined): string {
  return ai?.newChars.find((c) => c.char.trim() === char)?.meaning.trim() || LADDER_MEANING.get(char) || WORDS.find(([w]) => w.includes(char))?.[1] || "";
}

/**
 * C-WORDS: two pages, each with its own code so each photo grades on its own.
 * "C-WORDS · 001" teaches today's new characters; "C-WORDS-READ · 001" has fill-in words and sentences.
 */
export async function wordsSheet(ctx: GenContext): Promise<readonly Sheet[]> {
  const d = ctx.difficulty;
  const plan = planChars(ctx);
  const counts = { words: scale(d, 6, 8), sentences: scale(d, 4, 6) };
  const ai = await claudeWords(ctx, plan, counts);
  const words = pickWords(ctx, plan, ai, counts.words);
  const sentences = pickSentences(ctx, plan, ai, counts.sentences);
  const teach = [...plan.review, ...plan.fresh];
  if (words.length < 2) ctx.warn(`only ${words.length} practice word(s) fit the known characters`);
  const sheets: Sheet[] = [];

  if (teach.length) {
    const traces = scale(d, 3, 1);
    sheets.push({
      code: sheetCode(ctx),
      subject: "chinese",
      title: "学新字 New characters",
      instructions: "Say each character. Follow the stroke order, trace the gray ones, then write your own. 组词: finish two words that use the character.",
      body: String(html`${teach.map((c) => newCharBlock(c, meaningOf(c, ai), traces))}`),
      answers: [
        ...teach.map((c) => `${c} ${pinyinOf(c)}${meaningOf(c, ai) ? ` (${meaningOf(c, ai)})` : ""}${plan.review.includes(c) ? " — review" : ""}`),
        "组词: any real word that uses the character counts",
      ],
      parentNote: "Watch the stroke order on the first one. Count 组词 as right for any real word with the character.",
      targetMinutes: 10,
      taught: plan.fresh.length ? [...plan.fresh] : undefined,
      taughtPrior: plan.priorBootstrap,
    });
  }

  const bank = ctx.rng.shuffle(words.map((w) => [...w.word][w.blank]!));
  const body = html`
    ${words.length ? html`<h3 class="sub">填一填 Fill in the missing character</h3><div class="hz-bank">字库 Word bank: ${choiceRow(bank)}</div><div class="hz-fill-grid">${words.map((w) => fillWordCell(w, d <= 7))}</div>` : ""}
    ${sentences.length ? html`<h3 class="sub">读一读 Read aloud, then circle the right character</h3>${sentences.map(sentenceRow)}` : ""}`;
  sheets.push({
    code: sheetCode(ctx, "-READ"),
    subject: "chinese",
    title: "读一读 Words & sentences",
    instructions: "Fill in each missing character (use the word bank). Then read every sentence aloud and circle the character that fits.",
    body: String(body),
    answers: [
      ...words.map((w, i) => `Fill ${i + 1}. ${[...w.word][w.blank]} — ${w.word} (${w.meaning})`),
      ...sentences.map((s, i) => `Sentence ${i + 1}. ${s.answer} — ${s.sentence} (${s.meaning})`),
    ],
    parentNote: "Have your child read each sentence aloud before circling.",
    targetMinutes: ctx.level.targetMinutes,
  });
  return sheets;
}

// ---------- story ----------

const StoryContent = z.object({
  title: z.string().min(1).max(12),
  text: z.string().min(20).max(400),
  questions: z.array(z.object({ q: z.string().min(2), a: z.string().min(1), en: z.string() })).min(2).max(4),
});

const STORY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "text", "questions"],
  properties: {
    title: { type: "string" },
    text: { type: "string" },
    questions: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["q", "a", "en"], properties: { q: { type: "string" }, a: { type: "string" }, en: { type: "string" } } },
    },
  },
} as const;

const storyLength = (d: number) => (d <= 3 ? "40-60" : d <= 7 ? "70-100" : "110-150");

/** Throws when the story leans on more unlearned characters than pinyin can reasonably carry. */
export function checkStory(story: ChinesePassage, allowed: ReadonlySet<string>): ChinesePassage {
  const all = [story.title, story.text, ...story.questions.flatMap((q) => [q.q, q.a])].join("");
  const extra = unknownChars(all, allowed);
  if (extra.length > MAX_UNKNOWN_IN_STORY) throw new Error(`story uses ${extra.length} characters outside the known list (${extra.join("")})`);
  return story;
}

async function claudeStory(ctx: GenContext, allowed: ReadonlySet<string>): Promise<ChinesePassage | undefined> {
  if (!ctx.ai.text) return undefined;
  const theme = ctx.rng.pick(["家人", "学校", "动物朋友", "下雨天", "公园里", "帮忙", "大海", "植物长大"]);
  try {
    return await ctx.ai.text.generateJson({
      cacheKey: `${ctx.child.id}/${sheetCode(ctx)}`,
      system: CHILD_SYSTEM,
      prompt: [
        `Allowed characters: ${[...allowed].join("")}`,
        `Write one short story (about ${storyLength(ctx.difficulty)} characters) for a ${ctx.child.age}-year-old, loosely about: ${theme}. Short sentences, a little plot, a warm ending. Title: at most 6 characters.`,
        `Then 3 questions in Chinese: two about what happened, one "为什么" question. "a" is a short answer using words from the story; "en" is an English gloss of the question and answer for the parent.`,
        `Use only allowed characters everywhere (title, story, questions, answers).`,
      ].join("\n"),
      schema: STORY_JSON_SCHEMA,
      parse: (v) => checkStory(StoryContent.parse(v), allowed),
    });
  } catch (error) {
    ctx.warn(`AI Chinese story failed, using a built-in story: ${(error as Error).message}`);
    return undefined;
  }
}

function builtInStory(ctx: GenContext, allowed: ReadonlySet<string>): ChinesePassage {
  const fitting = PASSAGES.filter((p) => {
    try {
      checkStory(p, allowed);
      return true;
    } catch {
      return false;
    }
  });
  const pool = fitting.length ? fitting : PASSAGES;
  return pool[ctx.sheetIndex % pool.length]!;
}

/** Chinese text with pinyin over characters the child hasn't learned (or over everything for beginners). */
export function rubyText(text: string, allowed: ReadonlySet<string>, all = false): RawHtml {
  return html`${[...text].map((c) => (/\p{Script=Han}/u.test(c) && (all || !allowed.has(c)) ? html`<ruby>${c}<rt>${pinyinOf(c)}</rt></ruby>` : c))}`;
}

/** C-READ: a short story in characters the child knows, with questions to answer in Chinese. */
export async function storySheet(ctx: GenContext): Promise<readonly Sheet[]> {
  const allowed = new Set(ctx.known?.length ? ctx.known : LADDER_CHARS);
  const story = (await claudeStory(ctx, allowed)) ?? builtInStory(ctx, allowed);
  const allPinyin = ctx.difficulty <= 2;
  const body = html`<article class="passage zh-passage"><h2>${rubyText(story.title, allowed, allPinyin)}</h2><p>${rubyText(story.text, allowed, allPinyin)}</p></article>
    <div class="questions">${story.questions.map((q, i) => html`<div class="q zh-q"><div>${i + 1}. ${rubyText(q.q, allowed, allPinyin)}</div>${writingLines(1)}</div>`)}</div>
    <div class="reflect">读给大人听 Read the story aloud to a grown-up ☐</div>`;
  return [
    {
      code: sheetCode(ctx),
      subject: "chinese",
      title: "读短文 Short story",
      instructions: "Read the story aloud. Then answer each question — write in characters, or pinyin for a character you can't write yet.",
      body: String(body),
      answers: story.questions.map((q, i) => `${i + 1}. ${q.a}  (${q.en})`),
      parentNote: "Pinyin over a character means it isn't on the known list yet. Accept pinyin in answers for characters your child can read but not write yet.",
      targetMinutes: ctx.level.targetMinutes,
    },
  ];
}
