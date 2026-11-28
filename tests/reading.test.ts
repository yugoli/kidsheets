import { describe, expect, it } from "vitest";
import { readingGenerators } from "../src/generators/reading/index.js";
import { ALPHABET, CVC_WORDS, LETTER_PICTURES, LOWER_ORDER, UPPER_ORDER } from "../src/generators/reading/data.js";
import { PASSAGES, pickPassage, tierFor } from "../src/generators/reading/passages.js";
import { levelsFor } from "../src/curriculum/ladders.js";
import type { TextService } from "../src/generators/types.js";
import { makeCtx } from "./helpers.js";

describe("reading data", () => {
  it("letter orders cover the whole alphabet exactly once", () => {
    expect([...UPPER_ORDER].sort()).toEqual(ALPHABET);
    expect([...LOWER_ORDER].sort()).toEqual(ALPHABET.map((l) => l.toLowerCase()));
  });
  it("every letter has a picture", () => {
    for (const l of ALPHABET) expect(LETTER_PICTURES[l]).toBeDefined();
  });
  it("CVC words are 3 letters", () => {
    for (const [w] of CVC_WORDS) expect(w).toMatch(/^[a-z]{3}$/);
  });
  it("passages exist for every tier", () => {
    for (const d of [1, 5, 10]) expect(pickPassage(d, 0).tier).toBe(tierFor(d));
    expect(PASSAGES.every((p) => p.questions.length >= 3)).toBe(true);
  });
});

describe("reading generators", () => {
  it("every reading level renders at difficulty 1, 5 and 10", async () => {
    for (const level of levelsFor("reading")) {
      for (const d of [1, 5, 10]) {
        const ctx = makeCtx("reading", level.id, { difficulty: d });
        const sheets = await readingGenerators[level.generator]!(ctx);
        expect(sheets.length, level.id).toBe(1);
        expect(sheets[0]!.body.length, level.id).toBeGreaterThan(100);
        expect(sheets[0]!.answers.length, level.id).toBeGreaterThan(0);
      }
    }
  });

  it("letter tracing advances through the alphabet across sheets", async () => {
    const first = await readingGenerators["reading.trace"]!(makeCtx("reading", "R-UPPER", { difficulty: 1, sheetIndex: 0 }));
    const second = await readingGenerators["reading.trace"]!(makeCtx("reading", "R-UPPER", { difficulty: 1, sheetIndex: 1 }));
    expect(first[0]!.answers[0]).not.toEqual(second[0]!.answers[0]);
  });

  it("uses an AI passage when available", async () => {
    const text: TextService = {
      generateJson: async ({ parse }) =>
        parse({
          title: "AI Story",
          text: "A small robot wanted to paint the sky. It mixed blue and white until the color was just right.",
          questions: [
            { q: "What did the robot want?", a: "to paint the sky" },
            { q: "Which colors?", a: "blue and white" },
          ],
        }),
    };
    const sheets = await readingGenerators["reading.passage"]!(makeCtx("reading", "R-PASSAGE", { ai: { text } }));
    expect(sheets[0]!.body).toContain("AI Story");
  });

  it("falls back to the built-in passage when AI fails, with a warning", async () => {
    const warnings: string[] = [];
    const text: TextService = {
      generateJson: async () => {
        throw new Error("boom");
      },
    };
    const sheets = await readingGenerators["reading.passage"]!(makeCtx("reading", "R-PASSAGE", { ai: { text }, warnings }));
    expect(sheets[0]!.body).toContain(pickPassage(5, 0).title);
    expect(warnings[0]).toMatch(/boom/);
  });

  it("rejects malformed AI output", async () => {
    const warnings: string[] = [];
    const text: TextService = { generateJson: async ({ parse }) => parse({ title: "x" }) };
    await readingGenerators["reading.passage"]!(makeCtx("reading", "R-PASSAGE", { ai: { text }, warnings }));
    expect(warnings).toHaveLength(1);
  });
});

describe("focus from photo reviews", () => {
  it("brings shaky letters back into tracing", async () => {
    const [s] = await readingGenerators["reading.trace"]!(makeCtx("reading", "R-LOWER", { difficulty: 3, focus: ["b", "d"] }));
    expect(s!.answers[0]).toMatch(/b d/);
  });
  it("brings missed sight words back", async () => {
    const [s] = await readingGenerators["reading.sight"]!(makeCtx("reading", "R-SIGHT", { difficulty: 2, sheetIndex: 3, focus: ["said"] }));
    expect(s!.answers[0]).toMatch(/^said/);
  });
});
