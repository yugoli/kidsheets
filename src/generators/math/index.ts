import { html } from "../../core/html.js";
import type { Sheet } from "../../core/schema.js";
import { choiceRow, emojiGroup, workBox } from "../../render/components.js";
import { sheetCode, type GenContext, type Generator } from "../types.js";
import { arithSheet, bondsSheet, compareSheet, countSheet, digitsSheet, groupsSheet, sequenceSheet, twoDigitSheet } from "./drills.js";
import { divSheet, fractionSheet, moneySheet, multSheet, threeDigitSheet, timeSheet } from "./advanced-sheets.js";
import { reasoningProblems } from "./reasoning.js";
import { splitSheet } from "./split-sheet.js";
import { splitApplies } from "./split.js";

/** Number range for reasoning problems at each math level. */
const REASONING_MAX: Readonly<Record<string, number>> = {
  "M-DIGITS": 5,
  "M-COUNT": 5,
  "M-SEQUENCE": 10,
  "M-COMPARE": 10,
  "M-ADD5": 5,
  "M-ADD10": 10,
  "M-SUB10": 10,
  "M-BONDS": 10,
  "M-ADDSUB20": 20,
  "M-2DIGIT": 50,
  "M-GROUPS": 50,
  "M-3DIGIT": 100,
  "M-MULT": 60,
  "M-DIV": 60,
  "M-TIME": 60,
  "M-MONEY": 100,
  "M-FRACTIONS": 60,
};

export function reasoningSheet(ctx: GenContext): Sheet {
  const max = REASONING_MAX[ctx.level.id] ?? 10;
  const focusKinds = ctx.focus.filter((f) => f.startsWith("kind:")).map((f) => f.slice(5));
  const problems = reasoningProblems({ difficulty: ctx.difficulty, max, rng: ctx.rng, focusKinds });
  const items = problems.map(
    (p, i) => html`<div class="reason">
      <div class="reason-q"><span class="pnum">${i + 1}.</span> ${p.text}</div>
      ${p.picture ? html`<div class="reason-pic">${p.picture.counts.map((c) => emojiGroup(p.picture!.emoji, c))}</div>` : ""}
      <div class="reason-row">${p.work ? workBox("Show your thinking (draw, count, or write)", 0.8) : html`<span class="spacer"></span>`}<div class="reason-ans">Answer: <span class="ans ans-wide"></span></div></div>
    </div>`,
  );
  const reflect = ctx.difficulty >= 4 ? html`<div class="reflect">Which problem was the trickiest? Circle it. ${choiceRow(["😀 easy", "🤔 thinking", "😤 tough"])}</div>` : "";
  return {
    code: sheetCode(ctx, "-THINK"),
    subject: "math",
    title: "Think it through",
    instructions: "Read each problem (or listen). Draw or write how you figured it out.",
    body: String(html`${items}${reflect}`),
    answers: problems.map((p, i) => `${i + 1}. ${p.answer}`),
    scoreTotal: problems.length,
    parentNote:
      "Russian-math style: ask “How do you know?” and “Can you show it another way?” before checking answers. Reading the problem aloud is fine.",
    targetMinutes: 15,
  };
}

type Drill = (ctx: GenContext) => Sheet;

/**
 * Wrap a drill so the child's style decides drill / reasoning / both. From adding within 20
 * on, every style also gets "Break it apart" sheets (split into tens and ones, make a ten):
 * one a day by default, `splitPerDay` to change.
 */
const withStyle =
  (drill: Drill): Generator =>
  async (ctx) => {
    const count = splitApplies(ctx.level.id) ? (ctx.splitPerDay ?? 1) : 0;
    const split = Array.from({ length: count }, (_, i) => splitSheet(ctx, i + 1));
    if (ctx.style === "kumon") return [drill(ctx), ...split];
    if (ctx.style === "rsm") return [...split, reasoningSheet(ctx)];
    return [drill(ctx), ...split, reasoningSheet(ctx)];
  };

export const mathGenerators: Readonly<Record<string, Generator>> = {
  "math.digits": withStyle(digitsSheet),
  "math.count": withStyle(countSheet),
  "math.sequence": withStyle(sequenceSheet),
  "math.compare": withStyle(compareSheet),
  "math.arith": withStyle(arithSheet),
  "math.bonds": withStyle(bondsSheet),
  "math.twodigit": withStyle(twoDigitSheet),
  "math.groups": withStyle(groupsSheet),
  "math.threedigit": withStyle(threeDigitSheet),
  "math.mult": withStyle(multSheet),
  "math.div": withStyle(divSheet),
  "math.time": withStyle(timeSheet),
  "math.money": withStyle(moneySheet),
  "math.fractions": withStyle(fractionSheet),
};
