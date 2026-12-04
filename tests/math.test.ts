import { describe, expect, it } from "vitest";
import { createRng } from "../src/core/rng.js";
import {
  arithFacts,
  bondProblems,
  compareProblems,
  groupProblems,
  sequenceRows,
  twoDigitProblems,
} from "../src/generators/math/facts.js";
import { reasoningProblems } from "../src/generators/math/reasoning.js";
import { makeCtx } from "./helpers.js";
import { mathGenerators } from "../src/generators/math/index.js";

const rng = () => createRng(123);

describe("arithFacts", () => {
  it("addition answers are correct and within max", () => {
    for (let d = 1; d <= 10; d++) {
      for (const f of arithFacts({ op: "add", max: 10, difficulty: d, rng: rng() })) {
        expect(f.a + f.b).toBe(f.c);
        expect(f.c).toBeLessThanOrEqual(10);
        expect(f.op).toBe("+");
      }
    }
  });

  it("subtraction never goes negative", () => {
    for (const f of arithFacts({ op: "sub", max: 10, difficulty: 10, rng: rng() })) {
      expect(f.a - f.b).toBe(f.c);
      expect(f.c).toBeGreaterThanOrEqual(0);
    }
  });

  it("problem count grows with difficulty", () => {
    const easy = arithFacts({ op: "add", max: 10, difficulty: 1, rng: rng() });
    const hard = arithFacts({ op: "add", max: 10, difficulty: 10, rng: rng() });
    expect(hard.length).toBeGreaterThan(easy.length);
  });

  it("low difficulty keeps the second number small (Kumon +1, +2 steps)", () => {
    for (const f of arithFacts({ op: "add", max: 10, difficulty: 1, rng: rng() })) {
      expect(f.b).toBeLessThanOrEqual(2);
    }
  });

  it("missing-number forms only appear at difficulty >= 7", () => {
    expect(arithFacts({ op: "mixed", max: 20, difficulty: 6, rng: rng() }).every((f) => f.missing === "c")).toBe(true);
    expect(arithFacts({ op: "mixed", max: 20, difficulty: 10, rng: rng() }).some((f) => f.missing !== "c")).toBe(true);
  });
});

describe("twoDigitProblems", () => {
  it("has no regrouping at difficulty <= 5", () => {
    for (const p of twoDigitProblems(5, rng())) {
      expect(p.op === "+" ? p.a + p.b : p.a - p.b).toBe(p.c);
      if (p.op === "+") expect((p.a % 10) + (p.b % 10)).toBeLessThan(10);
      else expect(p.a % 10).toBeGreaterThanOrEqual(p.b % 10);
    }
  });
  it("includes regrouping at high difficulty", () => {
    const ps = twoDigitProblems(10, rng());
    expect(ps.some((p) => (p.op === "+" ? (p.a % 10) + (p.b % 10) >= 10 : p.a % 10 < p.b % 10))).toBe(true);
  });
});

describe("other math facts", () => {
  it("bonds: parts add to whole", () => {
    for (const b of bondProblems(8, rng())) expect(b.partA + b.partB).toBe(b.whole);
  });
  it("sequences: blanks are filled by the answer list", () => {
    for (const row of sequenceRows(9, rng())) {
      const blanks = row.cells.filter((c) => c === null).length;
      expect(row.answers.length).toBe(blanks);
      const full = row.cells.map((c, i) => c ?? row.full[i]);
      expect(full).toEqual(row.full);
      const step = row.full[1]! - row.full[0]!;
      row.full.forEach((v, i) => i > 0 && expect(v - row.full[i - 1]!).toBe(step));
    }
  });
  it("compare: answer matches values", () => {
    for (const p of compareProblems(7, rng())) {
      const expected = p.left > p.right ? ">" : p.left < p.right ? "<" : "=";
      expect(p.answer).toBe(expected);
    }
  });
  it("groups: answer = groups x size", () => {
    for (const p of groupProblems(9, rng())) expect(p.groups * p.size).toBe(p.answer);
  });
});

describe("reasoning (Russian-math style)", () => {
  it("produces word problems with numeric or text answers within range", () => {
    for (let d = 1; d <= 10; d++) {
      const ps = reasoningProblems({ difficulty: d, max: 20, rng: createRng(d) });
      expect(ps.length).toBeGreaterThanOrEqual(4);
      for (const p of ps) {
        expect(p.text.length).toBeGreaterThan(5);
        expect(String(p.answer).length).toBeGreaterThan(0);
        if (typeof p.answer === "number") {
          expect(Number.isInteger(p.answer)).toBe(true);
          expect(p.answer).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
  it("uses more problem types at higher difficulty", () => {
    const kinds = (d: number) =>
      new Set(
        Array.from({ length: 8 }, (_, s) => reasoningProblems({ difficulty: d, max: 20, rng: createRng(s) }))
          .flat()
          .map((p) => p.kind),
      );
    expect(kinds(10).size).toBeGreaterThan(kinds(1).size);
  });
  it("uses monochrome-distinct geometric shapes in pattern-shapes (B&W laser safe)", () => {
    const shapeProblems = Array.from({ length: 20 }, (_, s) => reasoningProblems({ difficulty: 2, max: 10, rng: createRng(s) }))
      .flat()
      .filter((p) => p.kind === "pattern-shapes");
    expect(shapeProblems.length).toBeGreaterThan(0);
    for (const p of shapeProblems) {
      expect(p.text).not.toMatch(/[🔴🔵🟡]/u);
      expect(String(p.answer)).toMatch(/^[●○▲■★◆]$/u);
    }
  });
});

describe("math generators", () => {
  it("mixed style yields a drill sheet and a reasoning sheet", async () => {
    const sheets = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADD10", { style: "mixed" }));
    expect(sheets).toHaveLength(2);
    expect(sheets[1]!.code).toContain("THINK");
    expect(sheets.every((s) => s.answers.length > 0)).toBe(true);
  });
  it("kumon style yields only drill; rsm only reasoning", async () => {
    const k = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADD10", { style: "kumon" }));
    const r = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADD10", { style: "rsm" }));
    expect(k).toHaveLength(1);
    expect(r).toHaveLength(1);
    expect(r[0]!.code).toContain("THINK");
  });
  it("every math generator renders HTML at each difficulty", async () => {
    const levels = [
      "M-DIGITS",
      "M-COUNT",
      "M-SEQUENCE",
      "M-COMPARE",
      "M-ADD5",
      "M-BONDS",
      "M-ADDSUB20",
      "M-2DIGIT",
      "M-GROUPS",
      "M-3DIGIT",
      "M-MULT",
      "M-DIV",
      "M-TIME",
      "M-MONEY",
      "M-FRACTIONS",
    ];
    for (const id of levels) {
      for (const d of [1, 5, 10]) {
        const ctx = makeCtx("math", id, { difficulty: d, style: "kumon" });
        const sheets = await mathGenerators[ctx.level.generator]!(ctx);
        expect(sheets[0]!.body.length, id).toBeGreaterThan(100);
      }
    }
  });
});

describe("focus from photo reviews", () => {
  it("re-practices missed facts on the next arithmetic sheet", async () => {
    const [sheet] = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADD10", { style: "kumon", focus: ["7+3", "6+4", "junk"] }));
    expect(sheet!.body).toMatch(/<span>7<\/span> \+ <span>3<\/span>/);
    expect(sheet!.body).toMatch(/<span>6<\/span> \+ <span>4<\/span>/);
  });
  it("leads with focused reasoning kinds", () => {
    const ps = reasoningProblems({ difficulty: 2, max: 10, rng: createRng(5), focusKinds: ["balance"] });
    expect(ps[0]!.kind).toBe("balance");
  });
});
