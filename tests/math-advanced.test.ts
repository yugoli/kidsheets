import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { html } from "../src/core/html.js";
import { createRng } from "../src/core/rng.js";
import { binderNumber } from "../src/curriculum/binder.js";
import { LADDERS } from "../src/curriculum/ladders.js";
import {
  addTime,
  divProblems,
  focusDivFacts,
  focusMultFacts,
  formatMoney,
  formatTime,
  fractionProblems,
  moneyProblems,
  multProblems,
  threeDigitProblems,
  timeProblems,
} from "../src/generators/math/advanced.js";
import { mathGenerators } from "../src/generators/math/index.js";
import { REASONING_KINDS, reasoningProblems } from "../src/generators/math/reasoning.js";
import { htmlDocument, renderSheet } from "../src/render/layout.js";
import { createPdfRenderer } from "../src/render/pdf.js";
import { makeCtx } from "./helpers.js";

const rng = (seed = 42) => createRng(seed);

describe("threeDigitProblems", () => {
  it("computes exact sums/differences with no regrouping below d6", () => {
    for (let d = 1; d <= 5; d++) {
      for (const p of threeDigitProblems(d, rng(d))) {
        expect(p.op === "+" ? p.a + p.b : p.a - p.b).toBe(p.c);
        expect(p.a).toBeGreaterThanOrEqual(100);
        expect(p.c).toBeLessThanOrEqual(999);
        if (p.op === "+") {
          expect((p.a % 10) + (p.b % 10)).toBeLessThan(10);
          expect(Math.floor((p.a % 100) / 10) + Math.floor((p.b % 100) / 10)).toBeLessThan(10);
        } else {
          expect(p.a % 10).toBeGreaterThanOrEqual(p.b % 10);
          expect(Math.floor((p.a % 100) / 10)).toBeGreaterThanOrEqual(Math.floor((p.b % 100) / 10));
        }
      }
    }
  });

  it("includes regrouping at d6–d10 and stays within 3 digits", () => {
    const ps = threeDigitProblems(9, rng(9));
    expect(ps.length).toBeGreaterThanOrEqual(14);
    for (const p of ps) {
      expect(p.op === "+" ? p.a + p.b : p.a - p.b).toBe(p.c);
      expect(p.c).toBeLessThanOrEqual(999);
      expect(p.c).toBeGreaterThanOrEqual(10);
    }
    const hasRegroup = ps.some((p) =>
      p.op === "+"
        ? (p.a % 10) + (p.b % 10) >= 10 || Math.floor((p.a % 100) / 10) + Math.floor((p.b % 100) / 10) >= 10
        : p.a % 10 < p.b % 10 || Math.floor((p.a % 100) / 10) < Math.floor((p.b % 100) / 10),
    );
    expect(hasRegroup).toBe(true);
  });
});

describe("multProblems", () => {
  it("keeps products exact, uses arrays at d<=3, and unlocks missing factors at d>=7", () => {
    const easy = multProblems(2, rng(2));
    expect(easy.every((f) => f.array && f.a * f.b === f.c && f.missing === "c")).toBe(true);

    const mid = multProblems(5, rng(5));
    expect(mid.every((f) => !f.array && f.a <= 7 && f.b <= 7 && f.a * f.b === f.c)).toBe(true);

    const hard = multProblems(9, rng(9));
    expect(hard.every((f) => f.a * f.b === f.c)).toBe(true);
    expect(hard.some((f) => f.missing !== "c")).toBe(true);
    expect(hard.some((f) => f.a >= 8 || f.b >= 8)).toBe(true);
  });

  it("parses and mixes in multiplication focus tokens", () => {
    expect(focusMultFacts(["6x7", "8×9", "4*5", "junk", "20x3"])).toHaveLength(3);
    const ps = multProblems(6, rng(1), ["7x8", "6×9"]);
    expect(ps.some((f) => f.a === 7 && f.b === 8)).toBe(true);
    expect(ps.some((f) => f.a === 6 && f.b === 9)).toBe(true);
  });
});

describe("divProblems", () => {
  it("maintains dividend = divisor * quotient + remainder across all difficulties", () => {
    for (let d = 1; d <= 10; d++) {
      const ps = divProblems(d, rng(d * 3));
      for (const f of ps) {
        expect(f.divisor * f.quotient + f.remainder).toBe(f.dividend);
        expect(f.remainder).toBeGreaterThanOrEqual(0);
        expect(f.remainder).toBeLessThan(f.divisor);
      }
    }
    expect(divProblems(2, rng()).every((f) => f.visual && f.remainder === 0)).toBe(true);
    expect(divProblems(8, rng()).some((f) => f.missing !== "quotient")).toBe(true);
    expect(divProblems(10, rng()).some((f) => f.remainder > 0)).toBe(true);
  });

  it("parses and mixes in division focus tokens", () => {
    expect(focusDivFacts(["56/7", "42÷6", "10/3", "junk"])).toHaveLength(2);
    const ps = divProblems(6, rng(1), ["56/7", "42÷6"]);
    expect(ps.some((f) => f.dividend === 56 && f.divisor === 7)).toBe(true);
  });
});

describe("timeProblems", () => {
  it("formats and wraps 12-hour clock arithmetic accurately", () => {
    expect(formatTime(12, 5)).toBe("12:05");
    expect(addTime(11, 45, 30)).toEqual({ hour: 12, minute: 15 });
    expect(addTime(12, 50, 20)).toEqual({ hour: 1, minute: 10 });
  });

  it("progresses from whole hours to 5-min, after, and elapsed clocks", () => {
    expect(timeProblems(1, rng()).every((p) => p.kind === "read" && p.minute === 0)).toBe(true);
    expect(timeProblems(4, rng()).every((p) => p.kind === "read" && p.minute % 15 === 0)).toBe(true);
    expect(timeProblems(6, rng()).every((p) => p.kind === "read" && p.minute % 5 === 0)).toBe(true);
    const d8 = timeProblems(8, rng(7));
    expect(d8.some((p) => p.kind === "after")).toBe(true);
    const d10 = timeProblems(10, rng(7));
    expect(d10.some((p) => p.kind === "elapsed")).toBe(true);
    for (const p of d10) {
      if (p.kind === "elapsed") {
        expect(addTime(p.startHour, p.startMinute, p.elapsedMinutes)).toEqual({ hour: p.endHour, minute: p.endMinute });
        expect(p.answer).toBe(`${p.elapsedMinutes} min`);
      }
    }
  });
});

describe("moneyProblems", () => {
  it("formats cents and dollars cleanly and computes exact totals & change", () => {
    expect(formatMoney(45)).toBe("45¢");
    expect(formatMoney(105)).toBe("$1.05");
    for (let d = 1; d <= 10; d++) {
      for (const p of moneyProblems(d, rng(d * 5))) {
        if (p.kind === "count") {
          expect(p.coins.reduce((s, c) => s + c, 0)).toBe(p.cents);
          expect(p.answer).toBe(formatMoney(p.cents));
        } else {
          const spent = p.items.reduce((s, it) => s + it.cents, 0);
          expect(p.paidCents - spent).toBe(p.changeCents);
          expect(p.changeCents).toBeGreaterThan(0);
          expect(p.answer).toBe(formatMoney(p.changeCents));
        }
      }
    }
    expect(moneyProblems(2, rng()).every((p) => p.kind === "count" && p.coins.every((c) => c === 1 || c === 5))).toBe(true);
    expect(moneyProblems(10, rng()).every((p) => p.kind === "change")).toBe(true);
  });
});

describe("fractionProblems", () => {
  it("produces mathematically valid identify, shade, compare, equiv and of-set items", () => {
    for (let d = 1; d <= 10; d++) {
      for (const p of fractionProblems(d, rng(d * 11))) {
        if (p.kind === "identify" || p.kind === "shade") {
          expect(p.num).toBeGreaterThanOrEqual(1);
          expect(p.num).toBeLessThan(p.den);
        } else if (p.kind === "compare") {
          const diff = p.aNum * p.bDen - p.bNum * p.aDen;
          expect(p.answer).toBe(diff > 0 ? ">" : diff < 0 ? "<" : "=");
        } else if (p.kind === "equiv") {
          expect(p.aNum * p.bDen).toBe(p.bNum * p.aDen);
          expect(p.answer).toBe(p.missing === "bNum" ? p.bNum : p.bDen);
        } else {
          expect((p.total * p.num) % p.den).toBe(0);
          expect(p.answer).toBe((p.total * p.num) / p.den);
        }
      }
    }
    expect(fractionProblems(2, rng()).every((p) => p.kind === "identify")).toBe(true);
    expect(fractionProblems(6, rng()).every((p) => p.kind === "compare" && p.showVisual)).toBe(true);
    const hard = fractionProblems(10, rng(3));
    expect(hard.some((p) => p.kind === "equiv")).toBe(true);
    expect(hard.some((p) => p.kind === "of-set")).toBe(true);
  });
});

describe("upper math ladder, binder numbers & advanced RSM reasoning", () => {
  const newLevels = ["M-3DIGIT", "M-MULT", "M-DIV", "M-TIME", "M-MONEY", "M-FRACTIONS"] as const;

  it("appends the 6 new levels at steps 12–17 without moving existing steps", () => {
    expect(binderNumber("math", "M-ADDSUB20 · 001")).toBe("M09-001");
    expect(binderNumber("math", "M-GROUPS · 001")).toBe("M11-001");
    expect(binderNumber("math", "M-3DIGIT · 001")).toBe("M12-001");
    expect(binderNumber("math", "M-FRACTIONS · 002")).toBe("M17-002");
    expect(LADDERS.math).toHaveLength(17);
  });

  it("renders every new math sheet (with SVGs and answers) across d=1, 5, 8, 10", async () => {
    for (const id of newLevels) {
      for (const d of [1, 5, 8, 10]) {
        const ctx = makeCtx("math", id, { difficulty: d, style: "mixed" });
        const sheets = await mathGenerators[ctx.level.generator]!(ctx);
        // drill + split + reasoning
        expect(sheets, `${id} d${d}`).toHaveLength(3);
        const drill = sheets[0]!;
        expect(drill.answers.length).toBeGreaterThan(0);
        expect(drill.scoreTotal).toBe(drill.answers.length);
        expect(drill.body.length).toBeGreaterThan(150);
        if (id === "M-TIME" || (id === "M-MONEY" && d <= 8) || (id === "M-FRACTIONS" && d <= 6)) {
          expect(drill.body).toContain("<svg");
        }
      }
    }
  });

  it("generates all 6 new RSM reasoning templates cleanly via focusKinds", () => {
    const added = ["equal-share", "money-puzzle", "elapsed-time", "balance-system", "grid-perimeter", "venn"];
    for (const kind of added) {
      expect(REASONING_KINDS).toContain(kind);
      for (let seed = 1; seed <= 5; seed++) {
        const [p] = reasoningProblems({ difficulty: 10, max: 60, rng: rng(seed), focusKinds: [kind] });
        expect(p!.kind).toBe(kind);
        expect(p!.text.length).toBeGreaterThan(15);
        expect(p!.work).toBe(true);
        if (kind === "elapsed-time") {
          expect(String(p!.answer)).toMatch(/^\d{1,2}:\d{2}$/);
        } else {
          expect(typeof p!.answer).toBe("number");
          expect(Number(p!.answer)).toBeGreaterThan(0);
        }
      }
    }
  });

  it("renders every new math level cleanly onto one Letter page per sheet", async () => {
    const rendered = [];
    for (const id of newLevels) {
      for (const d of [2, 6, 10]) {
        const ctx = makeCtx("math", id, { difficulty: d, style: "kumon" });
        const [drill] = await mathGenerators[ctx.level.generator]!(ctx);
        rendered.push(renderSheet(ctx.child, drill!, ctx.date));
      }
    }
    const doc = htmlDocument("Upper Math Fit Check", html`${rendered}`, "letter", "bw");
    const out = join(await mkdtemp(join(tmpdir(), "kidsheets-upper-math-")), "upper.pdf");
    const renderer = await createPdfRenderer();
    try {
      await renderer.render(doc, out, "letter");
    } finally {
      await renderer.close();
    }
    const pdf = (await readFile(out)).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBe(rendered.length);
  }, 60_000);
});
