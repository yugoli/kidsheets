import { describe, expect, it } from "vitest";
import { createRng } from "../src/core/rng.js";
import { binderNumber } from "../src/curriculum/binder.js";
import { mathGenerators } from "../src/generators/math/index.js";
import { fitToPage, rowHeightPx, SPLIT_BUDGET_PX, splitSheets } from "../src/generators/math/split-sheet.js";
import { diagramFor, evalLine, lineText, makeProblem, shapeKeys, splitApplies, splitChain, splitProblems } from "../src/generators/math/split.js";
import { makeCtx } from "./helpers.js";

const chain = (a: number, op: "+" | "−", b: number) => splitChain(a, op, b)!.map(lineText);

describe("splitChain", () => {
  it("splits two-digit addition into tens and ones, then makes a ten", () => {
    expect(chain(47, "+", 57)).toEqual(["40 + 50 + 7 + 7", "40 + 50 + 10 + 4", "104"]);
    expect(chain(42, "+", 35)).toEqual(["40 + 30 + 2 + 5", "70 + 7", "77"]);
    expect(chain(13, "+", 5)).toEqual(["10 + 3 + 5", "10 + 8", "18"]);
  });

  it("makes a ten for one-digit facts that cross ten, starting from the bigger number", () => {
    expect(chain(8, "+", 7)).toEqual(["8 + 2 + 5", "10 + 5", "15"]);
    expect(chain(5, "+", 9)).toEqual(["9 + 1 + 4", "10 + 4", "14"]);
  });

  it("subtracts down to a ten, then the rest", () => {
    expect(chain(15, "−", 7)).toEqual(["15 − 5 − 2", "10 − 2", "8"]);
    expect(chain(12, "−", 9)).toEqual(["12 − 2 − 7", "10 − 7", "3"]);
    expect(chain(17, "−", 4)).toEqual(["10 + 7 − 4", "10 + 3", "13"]);
  });

  it("takes away tens first, then ones, for two-digit subtraction", () => {
    expect(chain(68, "−", 23)).toEqual(["68 − 20 − 3", "48 − 3", "45"]);
    expect(chain(64, "−", 27)).toEqual(["64 − 20 − 7", "44 − 7", "40 − 3", "37"]);
  });

  it("skips facts with nothing to split", () => {
    expect(splitChain(3, "+", 4)).toBeNull();
    expect(splitChain(9, "−", 3)).toBeNull();
  });
});

describe("diagramFor (split branches)", () => {
  it("splits both two-digit numbers, then joins the ones and splits off a ten", () => {
    expect(diagramFor(47, "+", 57)).toEqual({ splitA: [40, 7], splitB: [50, 7], join: { value: 14, parts: [10, 4] } });
    expect(diagramFor(42, "+", 35)).toEqual({ splitA: [40, 2], splitB: [30, 5] });
    expect(diagramFor(12, "+", 8)).toEqual({ splitA: [10, 2], join: { value: 10 } });
  });

  it("splits the smaller number to make a ten", () => {
    expect(diagramFor(8, "+", 7)).toEqual({ splitB: [2, 5] });
    expect(diagramFor(5, "+", 9)).toEqual({ splitA: [1, 4] });
    expect(diagramFor(13, "+", 5)).toEqual({ splitA: [10, 3] });
  });

  it("splits what is taken away so it lands on a ten", () => {
    expect(diagramFor(15, "−", 7)).toEqual({ splitB: [5, 2] });
    expect(diagramFor(17, "−", 4)).toEqual({ splitA: [10, 7] });
    expect(diagramFor(68, "−", 23)).toEqual({ splitB: [20, 3] });
    expect(diagramFor(64, "−", 27)).toEqual({ splitB: [20, 7], splitBOnes: [4, 3] });
  });

  it("matches the parts used in the equation lines", () => {
    for (let d = 1; d <= 10; d++) {
      for (const p of splitProblems({ levelId: "M-2DIGIT", difficulty: d, rng: createRng(d), focus: [] })) {
        const g = p.diagram;
        if (g.splitA) expect(g.splitA[0] + g.splitA[1]).toBe(p.a);
        if (g.splitB) expect(g.splitB[0] + g.splitB[1]).toBe(p.b);
        if (g.splitBOnes) expect(g.splitBOnes[0] + g.splitBOnes[1]).toBe(g.splitB![1]);
        if (g.join?.parts) expect(g.join.parts[0] + g.join.parts[1]).toBe(g.join.value);
      }
    }
  });
});

describe("splitProblems", () => {
  const levels = ["M-ADDSUB20", "M-2DIGIT", "M-GROUPS"];

  it("every line of every chain equals the answer", () => {
    for (const levelId of levels) {
      for (let d = 1; d <= 10; d++) {
        for (const p of splitProblems({ levelId, difficulty: d, rng: createRng(d * 7), focus: [] })) {
          for (const line of p.lines) expect(evalLine(line), `${p.a}${p.op}${p.b}: ${lineText(line)}`).toBe(p.answer);
        }
      }
    }
  });

  it("stays within 20 at low difficulty and stretches to two-digit numbers later", () => {
    const easy = splitProblems({ levelId: "M-ADDSUB20", difficulty: 3, rng: createRng(1), focus: [] });
    expect(easy.every((p) => p.answer <= 20 && p.a <= 20)).toBe(true);
    const d7 = splitProblems({ levelId: "M-ADDSUB20", difficulty: 7, rng: createRng(1), focus: [] });
    expect(d7.some((p) => p.kind === "tens-carry")).toBe(true);
  });

  it("brings back missed facts from photo reviews", () => {
    const ps = splitProblems({ levelId: "M-ADDSUB20", difficulty: 7, rng: createRng(1), focus: ["12-9", "junk", "3+4"] });
    expect(ps.filter((p) => p.a === 12 && p.op === "−" && p.b === 9)).toHaveLength(1);
  });

  it("only applies from add-and-subtract-to-20 onward", () => {
    expect(splitApplies("M-ADD10")).toBe(false);
    expect(splitApplies("M-DIGITS")).toBe(false);
    expect(splitApplies("M-ADDSUB20")).toBe(true);
    expect(splitApplies("M-GROUPS")).toBe(true);
  });
});

describe("Break it apart sheet", () => {
  it("adds a split sheet between the drill and the reasoning sheet", async () => {
    const sheets = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADDSUB20", { style: "mixed", difficulty: 7 }));
    expect(sheets.map((s) => s.code)).toEqual(["M-ADDSUB20 · 001", "M-ADDSUB20-SPLIT · 001", "M-ADDSUB20-THINK · 001"]);
    const split = sheets[1]!;
    expect(split.title).toBe("Break it apart");
    expect(split.scoreTotal).toBe(split.answers.length);
    expect(split.answers[0]).toMatch(/^\(1\) \d+ [+−] \d+ = .+ = \d+$/);
    expect(split.body).toContain("Example");
    expect(split.body).toContain("<svg");
    expect(split.answers.length).toBeLessThanOrEqual(4);
  });

  it("is added for kumon style too, but not below the to-20 level", async () => {
    const k = await mathGenerators["math.twodigit"]!(makeCtx("math", "M-2DIGIT", { style: "kumon" }));
    expect(k.map((s) => s.code)).toEqual(["M-2DIGIT · 001", "M-2DIGIT-SPLIT · 001"]);
    const low = await mathGenerators["math.arith"]!(makeCtx("math", "M-ADD10", { style: "mixed" }));
    expect(low).toHaveLength(2);
  });

  it("drops the easiest problems when tall branch pictures would spill onto a second page", () => {
    const ex = makeProblem(38, "+", 45)!;
    const tall = ["47+57", "38+46", "29+57", "66+78", "13+5"].map((t) => t.split("+").map(Number)).map(([a, b]) => makeProblem(a!, "+", b!)!);
    const kept = fitToPage(ex, tall);
    expect(kept.length).toBeLessThan(tall.length);
    expect(rowHeightPx(ex) + kept.reduce((s, p) => s + rowHeightPx(p), 0)).toBeLessThanOrEqual(SPLIT_BUDGET_PX);
    expect(kept.at(-1)!.a).toBe(13); // order kept, earliest dropped
  });

  it("files under the binder number with an S suffix", () => {
    expect(binderNumber("math", "M-ADDSUB20-SPLIT · 002")).toBe("M09-002S");
    expect(binderNumber("math", "M-ADDSUB20-SPLIT2 · 002")).toBe("M09-002S2");
  });

  it("makes several split sheets a day when splitPerDay asks, each with its own code and problems", async () => {
    const sheets = await mathGenerators["math.arith"]!({ ...makeCtx("math", "M-ADDSUB20", { style: "mixed", difficulty: 7 }), splitPerDay: 2 });
    expect(sheets.map((s) => s.code)).toEqual(["M-ADDSUB20 · 001", "M-ADDSUB20-SPLIT · 001", "M-ADDSUB20-SPLIT2 · 001", "M-ADDSUB20-THINK · 001"]);
    expect(sheets[1]!.answers).not.toEqual(sheets[2]!.answers);
  });

  it("skips split sheets when splitPerDay is 0", async () => {
    const sheets = await mathGenerators["math.arith"]!({ ...makeCtx("math", "M-ADDSUB20", { style: "kumon" }), splitPerDay: 0 });
    expect(sheets.map((s) => s.code)).toEqual(["M-ADDSUB20 · 001"]);
  });
});

describe("several split sheets in one day", () => {
  const problemsOf = (answers: readonly string[]) => answers.map((a) => /^\(\d+\) (\d+ [+−] \d+) =/.exec(a)![1]!);

  it("never repeats a problem across the day's sheets, missed facts included", async () => {
    for (let seed = 0; seed < 20; seed++) {
      const ctx = { ...makeCtx("math", "M-ADDSUB20", { difficulty: 7, sheetIndex: seed, focus: ["78+66", "16-12", "17-9", "kind:missing"] }), splitPerDay: 3 };
      const all = splitSheets(ctx, 3).flatMap((s) => problemsOf(s.answers));
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it("spreads missed facts over the day's sheets instead of repeating them on each", () => {
    const ctx = makeCtx("math", "M-ADDSUB20", { difficulty: 7, focus: ["78+66", "16-12", "17-9"] });
    const [first, second] = splitSheets(ctx, 2).map((s) => problemsOf(s.answers));
    const focus = ["78 + 66", "16 − 12", "17 − 9"];
    expect([...first!, ...second!].filter((p) => focus.includes(p)).sort()).toEqual([...focus].sort());
    expect(second!.some((p) => focus.includes(p))).toBe(true);
  });

  it("keeps up to two missed facts on a single daily sheet", () => {
    const ctx = makeCtx("math", "M-ADDSUB20", { difficulty: 7, focus: ["78+66", "16-12", "17-9"] });
    const [only] = splitSheets(ctx, 1).map((s) => problemsOf(s.answers));
    expect(only).toEqual(expect.arrayContaining(["78 + 66", "16 − 12"]));
  });

  it("omits the worked example on the 2nd+ split sheet and fills the space with more problems", () => {
    for (const d of [3, 6, 7, 10]) {
      const [first, second] = splitSheets(makeCtx("math", "M-ADDSUB20", { difficulty: d }), 2);
      expect(first!.body).toContain("split-example");
      expect(second!.body).not.toContain("split-example");
      expect(second!.body).not.toContain("Example");
      expect(second!.answers.length).toBeGreaterThan(first!.answers.length);
      const secondHeight = problemsOf(second!.answers)
        .map((p) => p.split(" "))
        .reduce((sum, [a, op, b]) => sum + rowHeightPx(makeProblem(Number(a), op as "+" | "−", Number(b))!), 0);
      expect(secondHeight).toBeLessThanOrEqual(SPLIT_BUDGET_PX);
    }
  });

  it("varies the middle step so no two problems in a day split the same way", () => {
    for (let seed = 0; seed < 20; seed++) {
      const ctx = makeCtx("math", "M-ADDSUB20", { difficulty: 7, sheetIndex: seed });
      const shapes = splitSheets({ ...ctx, rng: createRng(seed) }, 2)
        .flatMap((s) => problemsOf(s.answers))
        .map((p) => p.split(" "))
        .flatMap(([a, op, b]) => shapeKeys(makeProblem(Number(a), op as "+" | "−", Number(b))!));
      expect(new Set(shapes).size).toBe(shapes.length);
    }
  });
});
