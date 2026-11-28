import { describe, expect, it } from "vitest";
import { levelsFor } from "../src/curriculum/ladders.js";
import { scienceGenerators } from "../src/generators/science/index.js";
import { parseAiScienceTopic, SCIENCE_TOPICS, ScienceTopic } from "../src/generators/science/topics.js";
import { philosophyGenerators } from "../src/generators/philosophy/index.js";
import { PHILOSOPHY_THEMES, PhilosophyStory } from "../src/generators/philosophy/themes.js";
import type { TextService } from "../src/generators/types.js";
import { makeCtx } from "./helpers.js";

describe("science", () => {
  it("every science level has valid built-in content", () => {
    for (const l of levelsFor("science")) {
      const bank = SCIENCE_TOPICS[String(l.params?.topic)];
      expect(bank?.length, l.id).toBeGreaterThan(0);
      bank!.forEach((t) => expect(() => ScienceTopic.parse(t)).not.toThrow());
    }
  });

  it("adds writing at 4+ and prediction at 7+", async () => {
    const [low] = await scienceGenerators["science.topic"]!(makeCtx("science", "S-PLANTS", { difficulty: 2 }));
    const [mid] = await scienceGenerators["science.topic"]!(makeCtx("science", "S-PLANTS", { difficulty: 5 }));
    const [high] = await scienceGenerators["science.topic"]!(makeCtx("science", "S-PLANTS", { difficulty: 8 }));
    expect(low!.body).not.toContain("class=\"questions\"");
    expect(mid!.body).toContain("class=\"questions\"");
    expect(mid!.body).not.toContain("Predict");
    expect(high!.body).toContain("Predict");
  });

  it("asks AI for new variants after the bank is used, converting object items", async () => {
    const text: TextService = {
      generateJson: async ({ parse }) =>
        parse({
          title: "Magnets",
          bigIdea: "Magnets pull some metals toward them.",
          sort: {
            prompt: "Will a magnet pick it up?",
            categories: ["🧲 yes", "🚫 no"],
            items: [
              { emoji: "📎", label: "paper clip", category: 0 },
              { emoji: "🪵", label: "wood", category: 1 },
              { emoji: "🔩", label: "bolt", category: 0 },
              { emoji: "🧻", label: "paper", category: 1 },
            ],
          },
          experiment: { title: "Magnet hunt", steps: ["Get a fridge magnet.", "Test 5 things."] },
          draw: "Draw something a magnet sticks to.",
          questions: [{ q: "Does a magnet stick to wood?", a: "no" }, { q: "Name a metal.", a: "iron" }],
          predict: { q: "Will it work through paper?", a: "yes" },
        }),
    };
    const [s] = await scienceGenerators["science.topic"]!(makeCtx("science", "S-FORCES", { sheetIndex: 1, ai: { text } }));
    expect(s!.title).toBe("Magnets");
    expect(s!.answers[0]).toBe("paper clip: 🧲 yes");
  });

  it("rejects bad AI science output", () => {
    expect(() => parseAiScienceTopic({ title: "x" })).toThrow();
  });
});

describe("philosophy", () => {
  it("every theme has valid content", () => {
    for (const l of levelsFor("philosophy")) {
      const bank = PHILOSOPHY_THEMES[String(l.params?.theme)];
      expect(bank?.length, l.id).toBeGreaterThan(0);
      bank!.forEach((s) => expect(() => PhilosophyStory.parse(s)).not.toThrow());
    }
  });

  it("renders story, poll, and a sentence frame at 5+", async () => {
    const [low] = await philosophyGenerators["philosophy.theme"]!(makeCtx("philosophy", "P-FAIRNESS", { difficulty: 2 }));
    const [high] = await philosophyGenerators["philosophy.theme"]!(makeCtx("philosophy", "P-FAIRNESS", { difficulty: 6 }));
    expect(low!.body).toContain("poll");
    expect(low!.body).not.toContain("I think");
    expect(high!.body).toContain("I think");
  });

  it("falls back to the bank when AI fails", async () => {
    const warnings: string[] = [];
    const text: TextService = { generateJson: async () => Promise.reject(new Error("offline")) };
    const [s] = await philosophyGenerators["philosophy.theme"]!(makeCtx("philosophy", "P-REAL", { sheetIndex: 3, ai: { text }, warnings }));
    expect(s!.body).toContain("Dream Dragon");
    expect(warnings[0]).toMatch(/offline/);
  });
});

describe("pre-readers (reads: false)", () => {
  const preReader = (subject: "science" | "philosophy", level: string) => {
    const ctx = makeCtx(subject, level, { difficulty: 8, age: 4 });
    return { ...ctx, child: { ...ctx.child, reads: false } };
  };
  it("science becomes picture-pick with questions moved to the grown-up note", async () => {
    const [s] = await scienceGenerators["science.topic"]!(preReader("science", "S-SENSES"));
    expect(s!.body).toContain("pick-row");
    expect(s!.body).not.toContain("class=\"questions\"");
    expect(s!.body).not.toContain("Predict");
    expect(s!.parentNote).toMatch(/Ask aloud/);
  });
  it("philosophy drops the written poll for faces + drawing", async () => {
    const [s] = await philosophyGenerators["philosophy.theme"]!(preReader("philosophy", "P-FEELINGS"));
    expect(s!.body).toContain("faces");
    expect(s!.body).not.toContain("poll");
    expect(s!.body).not.toContain("I think");
    expect(s!.parentNote).toMatch(/thumbs up/);
  });
});
