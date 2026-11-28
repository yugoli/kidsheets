import { z } from "zod";
import { claudeJson, type MessagesClient } from "../ai/claude.js";
import type { WeekReport } from "./data.js";

export const Insights = z.object({
  headline: z.string().min(5).max(200),
  children: z.array(
    z.object({
      name: z.string(),
      wins: z.array(z.string()).max(4),
      watch: z.array(z.string()).max(4),
      nextWeek: z.array(z.string()).max(4),
    }),
  ),
  forParents: z.array(z.string()).max(4),
});
export type Insights = z.infer<typeof Insights>;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "children", "forParents"],
  properties: {
    headline: { type: "string" },
    children: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "wins", "watch", "nextWeek"],
        properties: {
          name: { type: "string" },
          wins: { type: "array", items: { type: "string" } },
          watch: { type: "array", items: { type: "string" } },
          nextWeek: { type: "array", items: { type: "string" } },
        },
      },
    },
    forParents: { type: "array", items: { type: "string" } },
  },
} as const;

/** Compact, number-first summary for the model (no photos, no raw answers). */
export function summarizeForModel(week: WeekReport) {
  return {
    week: `${week.start} to ${week.end}`,
    children: week.children.map((c) => ({
      name: c.name,
      age: c.age,
      sheetsPrinted: c.assigned,
      sheetsGraded: c.graded,
      accuracyPct: c.accuracy,
      onTimePct: c.onTime,
      bySubject: c.subjects.map((s) => ({ subject: s.name, graded: s.graded, pct: s.pct })),
      trendBySubject: Object.fromEntries(c.trend.map((t) => [t.name, t.points])),
      currentLevels: c.levels.map((l) => `${l.subject}: ${l.title} (difficulty ${l.difficulty})`),
      practiceItems: c.focus,
      adjustmentsMade: c.adjustments.map((a) => `${a.subject}: ${a.from.level} d${a.from.difficulty} → ${a.to.level} d${a.to.difficulty} — ${a.reason}${a.applied ? "" : " (suggested only)"}`),
      graderNotedStrengths: c.strengths,
      graderNotedStruggles: c.struggles,
      sheetsNotTurnedIn: c.missed,
    })),
  };
}

export async function writeInsights(client: MessagesClient, week: WeekReport): Promise<Insights> {
  return claudeJson(client, {
    purpose: "insights",
    system:
      "You are an experienced early-childhood educator writing a short weekly progress note to two parents about their children's home worksheets (Kumon-style drills, Russian-math reasoning, reading, Chinese, science, philosophy). Be specific and grounded ONLY in the numbers and notes given; never invent results. Warm, plain language, no jargon, no praise inflation. Each bullet under 25 words. If little was graded, say so and suggest how to get photos in.",
    parts: [{ type: "text", text: `Week data (JSON):\n${JSON.stringify(summarizeForModel(week), null, 2)}\n\nWrite: a one-sentence headline; per child up to 3 wins, up to 3 things to watch, up to 3 concrete focus points for next week (mention any adjustments made and why); up to 3 tips for the parents.` }],
    schema: SCHEMA,
    parse: (v) => Insights.parse(v),
    maxTokens: 8000,
  });
}

/** Deterministic fallback when Claude is unavailable. */
export function basicInsights(week: WeekReport): Insights {
  return {
    headline: `${week.children.reduce((a, c) => a + c.graded, 0)} sheets graded this week.`,
    children: week.children.map((c) => {
      const graded = c.subjects.filter((s) => s.pct !== null);
      const best = [...graded].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0];
      const worst = [...graded].sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))[0];
      return {
        name: c.name,
        wins: best ? [`Strongest: ${best.name} at ${best.pct}%`] : [],
        watch: [...(worst && worst !== best ? [`${worst.name} at ${worst.pct}%`] : []), ...(c.missed.length ? [`${c.missed.length} sheet(s) not turned in`] : [])],
        nextWeek: c.adjustments.map((a) => `${a.subject}: ${a.reason}`),
      };
    }),
    forParents: [],
  };
}
