import { html } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { drawBox, grid, writingLines } from "../../render/components.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { parseAiScienceTopic, SCIENCE_TOPIC_JSON_SCHEMA, SCIENCE_TOPICS, type ScienceTopic } from "./topics.js";

/** Bank first (in order); once a topic's bank is used up, ask Claude for a fresh variant. */
async function chooseTopic(ctx: GenContext): Promise<ScienceTopic> {
  const id = String(ctx.level.params?.topic ?? ctx.level.id);
  const bank = SCIENCE_TOPICS[id];
  if (!bank || bank.length === 0) throw new Error(`No science content for topic "${id}"`);
  const fromBank = bank[ctx.sheetIndex % bank.length]!;
  if (ctx.sheetIndex < bank.length || !ctx.ai.text) return fromBank;
  try {
    return await ctx.ai.text.generateJson({
      system:
        "You design playful, accurate, hands-on science worksheets for children aged 4-7. Use safe household materials only; any heat, sharp tools or small parts need 'with a grown-up'. Use emoji for pictures.",
      prompt: `Create a NEW worksheet variant on the topic "${ctx.level.title}" for a ${ctx.child.age}-year-old, different from: "${fromBank.title}". The sort activity has exactly 2 categories and 6-8 items, each with an emoji, a label and category 0 or 1. 2-3 short questions with answers, one prediction question.`,
      schema: SCIENCE_TOPIC_JSON_SCHEMA,
      parse: parseAiScienceTopic,
    });
  } catch (error) {
    ctx.warn(`AI science topic failed, using built-in content: ${(error as Error).message}`);
    return fromBank;
  }
}

const topicSheet: Generator = async (ctx): Promise<readonly Sheet[]> => {
  const d = ctx.difficulty;
  const t = await chooseTopic(ctx);
  const [c0, c1] = t.sort.categories;
  const sortCells = t.sort.items.map(
    ([emoji, label]) =>
      html`<div class="prob sort-item"><span class="big-emoji">${emoji}</span><div>${label}</div><div class="sort-boxes"><span><span class="tick"></span>${c0}</span><span><span class="tick"></span>${c1}</span></div></div>`,
  );
  const writing = d >= 4;
  const body = html`<div class="big-idea"><b>Big idea:</b> ${t.bigIdea}</div>
    <h3 class="sub">${t.sort.prompt} <span class="hint">Tick the right box.</span></h3>
    ${grid(t.sort.items.length > 6 ? 4 : 3, sortCells)}
    ${writing ? html`<div class="questions">${t.questions.map((q, i) => html`<div class="q">${i + 1}. ${q.q}${writingLines(1)}</div>`)}</div>` : ""}
    ${d >= 7 ? html`<div class="q"><b>Predict:</b> ${t.predict.q}<div class="frame">I think ____________ because ____________.</div>${writingLines(1)}</div>` : ""}
    <div class="experiment"><b>🔬 Try it: ${t.experiment.title}</b><ol>${t.experiment.steps.map((s) => html`<li>${s}</li>`)}</ol></div>
    ${drawBox(t.draw, writing ? 1.25 : 2.4)}`;
  const answers = [
    ...t.sort.items.map(([, label, cat]) => `${label}: ${t.sort.categories[cat]}`),
    ...(writing ? t.questions.map((q, i) => `${i + 1}. ${q.a}`) : t.questions.map((q) => `(ask aloud) ${q.q} → ${q.a}`)),
    ...(d >= 7 ? [`Predict: ${t.predict.a}`] : []),
  ];
  return [
    {
      code: sheetCode(ctx),
      subject: "science",
      title: t.title,
      instructions: "Listen to the big idea. Sort the pictures, then try the experiment together.",
      body: String(body),
      answers,
      scoreTotal: t.sort.items.length + (writing ? t.questions.length : 0),
      parentNote: "Do the experiment before checking answers — let them be surprised and explain what happened.",
      targetMinutes: ctx.level.targetMinutes,
    },
  ];
};

export const scienceGenerators: Readonly<Record<string, Generator>> = {
  "science.topic": topicSheet,
};
