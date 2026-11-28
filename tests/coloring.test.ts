import { describe, expect, it } from "vitest";
import { createRng } from "../src/core/rng.js";
import { buildMosaic, colorCount, PALETTE, PATTERNS } from "../src/generators/coloring/mosaic.js";
import { coloringGenerators } from "../src/generators/coloring/index.js";
import { makeCtx } from "./helpers.js";

describe("mosaic", () => {
  it("all patterns are rectangular and use known palette colors", () => {
    for (const [name, rows] of Object.entries(PATTERNS)) {
      expect(new Set(rows.map((r) => r.length)).size, name).toBe(1);
      for (const ch of rows.join("")) if (ch !== ".") expect(PALETTE[ch], `${name}:${ch}`).toBeDefined();
    }
  });

  it("each color gets one value and every math fact in a cell equals its color's value", () => {
    const m = buildMosaic({
      pattern: "house",
      values: [3, 5, 7, 9],
      labelFor: (v, rng) => {
        const a = rng.int(0, Number(v));
        return `${a}+${Number(v) - a}`;
      },
      sky: false,
      rng: createRng(1),
    });
    const valueByColor = new Map(m.key.map((k) => [k.colorKey, Number(k.label)]));
    for (const cell of m.cells.flat()) {
      if (cell.color === ".") continue;
      const [a, b] = cell.label.split("+").map(Number);
      expect(a! + b!).toBe(valueByColor.get(cell.color));
    }
  });

  it("sky mode numbers the background", () => {
    expect(colorCount("heart", true)).toBe(colorCount("heart", false) + 1);
  });

  it("throws when there are fewer values than colors", () => {
    expect(() => buildMosaic({ pattern: "house", values: [1], labelFor: String, sky: false, rng: createRng(1) })).toThrow();
  });
});

describe("coloring generators", () => {
  it("renders every mosaic mode", async () => {
    for (const id of ["K-DIGITS", "K-LETTERS", "K-MATH"]) {
      for (const d of [1, 10]) {
        const [s] = await coloringGenerators["coloring.mosaic"]!(
          makeCtx("coloring", id, { difficulty: d, siblings: { math: { level: "M-SUB10", difficulty: 5 } } }),
        );
        expect(s!.body).toContain("mz-cell");
        expect(s!.answers[0]).toMatch(/Picture/);
      }
    }
  });

  it("color-by-answer uses subtraction when the child's math level is subtraction", async () => {
    const [s] = await coloringGenerators["coloring.mosaic"]!(
      makeCtx("coloring", "K-MATH", { siblings: { math: { level: "M-SUB10", difficulty: 5 } } }),
    );
    expect(s!.body).toContain("−");
  });

  it("uses the image service for coloring pages when present", async () => {
    const images = { coloringPage: async () => "data:image/png;base64,iVBORw0KGgo=" };
    const [s] = await coloringGenerators["coloring.page"]!(makeCtx("coloring", "K-PAGES", { ai: { images } }));
    expect(s!.body).toContain("<img");
  });

  it("falls back to an outline page when images fail or return junk", async () => {
    const warnings: string[] = [];
    const images = { coloringPage: async () => "javascript:alert(1)" };
    const [s] = await coloringGenerators["coloring.page"]!(makeCtx("coloring", "K-PAGES", { ai: { images }, warnings }));
    expect(s!.body).toContain("outline-letter");
    expect(s!.body).not.toContain("javascript:");
    expect(warnings).toHaveLength(1);
  });
});

describe("bonus coloring page", () => {
  it("adds a themed page every other mosaic sheet when images are available", async () => {
    const images = { coloringPage: async () => "data:image/jpeg;base64,/9j/4AAQ" };
    const even = await coloringGenerators["coloring.mosaic"]!(makeCtx("coloring", "K-DIGITS", { sheetIndex: 0, ai: { images } }));
    const odd = await coloringGenerators["coloring.mosaic"]!(makeCtx("coloring", "K-DIGITS", { sheetIndex: 1, ai: { images } }));
    expect(even).toHaveLength(1);
    expect(odd).toHaveLength(2);
    expect(odd[0]!.code).toContain("K-DIGITS-PAGE");
  });
});
