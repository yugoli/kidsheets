import { html } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { drawBox, writingLines } from "../../render/components.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { PHILOSOPHY_JSON_SCHEMA, PHILOSOPHY_THEMES, PhilosophyStory } from "./themes.js";

async function chooseStory(ctx: GenContext): Promise<PhilosophyStory> {
  const id = String(ctx.level.params?.theme ?? ctx.level.id);
  const bank = PHILOSOPHY_THEMES[id];
  if (!bank || bank.length === 0) throw new Error(`No philosophy content for theme "${id}"`);
  const fromBank = bank[ctx.sheetIndex % bank.length]!;
  if (ctx.sheetIndex < bank.length || !ctx.ai.text) return fromBank;
  try {
    return await ctx.ai.text.generateJson({
      cacheKey: `${ctx.child.id}/${sheetCode(ctx)}`,
      system:
        "You write Philosophy for Children (P4C) discussion sheets for ages 4-7: a gentle, original 4-6 sentence story that raises a genuine open question with no single right answer. Warm tone, varied names, nothing frightening.",
      prompt: `Theme: "${ctx.level.title}". Child age ${ctx.child.age}. Write a new story (not "${fromBank.title}"), one big question, 3 follow-up questions, 3 short statements for an agree/not sure/disagree poll, a drawing prompt, and 1-3 emoji for the picture.`,
      schema: PHILOSOPHY_JSON_SCHEMA,
      parse: (v) => PhilosophyStory.parse(v),
    });
  } catch (error) {
    ctx.warn(`AI philosophy story failed, using built-in content: ${(error as Error).message}`);
    return fromBank;
  }
}

/** Talk-and-draw version for children who can't read yet. */
function preReaderSheet(ctx: GenContext, s: PhilosophyStory): Sheet {
  const faces = ["😀", "😐", "😢", "😠", "😮"];
  const body = html`<div class="story"><span class="story-emoji">${s.emoji}</span><div><h2>🔊 ${s.title}</h2><p>${s.story}</p></div></div>
    <div class="big-question">🤔 ${s.bigQuestion}</div>
    <h3 class="sub">How does the story make you feel? <span class="hint">Circle a face.</span></h3>
    <div class="faces">${faces.map((f) => html`<span class="face">${f}</span>`)}</div>
    ${drawBox(`✏️ ${s.draw}`, 3.6)}`;
  return {
    code: sheetCode(ctx),
    subject: "philosophy",
    title: `Big questions: ${ctx.level.title}`,
    instructions: "Listen to the story. Circle a face, then draw your answer. Tell a grown-up WHY.",
    body: String(body),
    answers: [`Talk-about questions: ${s.questions.join(" · ")}`],
    parentNote: `Read the story twice. Ask: ${s.questions.join(" · ")} Then thumbs up / down: ${s.poll.join(" · ")} Write their words next to the drawing.`,
    targetMinutes: ctx.level.targetMinutes,
  };
}

const themeSheet: Generator = async (ctx): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const s = await chooseStory(ctx);
  if (ctx.child.reads === false) return [preReaderSheet(ctx, s)];
  const writes = d >= 5;
  const body = html`<div class="story"><span class="story-emoji">${s.emoji}</span><div><h2>${s.title}</h2><p>${s.story}</p></div></div>
    <div class="big-question">🤔 ${s.bigQuestion}</div>
    <h3 class="sub">What do you think? <span class="hint">Color a face for each.</span></h3>
    <table class="poll"><tr><th></th><th>😀 agree</th><th>😐 not sure</th><th>🙁 disagree</th></tr>
      ${s.poll.map((p) => html`<tr><td>${p}</td><td><span class="tick"></span></td><td><span class="tick"></span></td><td><span class="tick"></span></td></tr>`)}
    </table>
    ${writes ? html`<div class="q"><b>My answer to the big question:</b><div class="frame">I think ____________ because ____________.</div>${writingLines(d >= 8 ? 3 : 2)}</div>` : ""}
    ${drawBox(s.draw, writes ? 1.35 : 2.6)}`;
  return [
    {
      code: sheetCode(ctx),
      subject: "philosophy",
      title: `Big questions: ${ctx.level.title}`,
      instructions: "Listen to the story. Talk about the big question — there is no wrong answer, but always say WHY.",
      body: String(body),
      answers: [`Talk-about questions: ${s.questions.join(" · ")}`],
      parentNote:
        "Ask “Why do you think that?”, “Can you give an example?”, “Has anyone ever thought differently?”. Share your own view last, and praise good reasons, not 'right' answers.",
      targetMinutes: ctx.level.targetMinutes,
    },
  ];
};

export const philosophyGenerators: Readonly<Record<string, Generator>> = {
  "philosophy.theme": themeSheet,
};
