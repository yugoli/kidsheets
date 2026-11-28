import { describe, expect, it } from "vitest";
import { binderNumber, SECTION_ORDER, stepOf } from "../src/curriculum/binder.js";
import { binderPages } from "../src/binder.js";
import { parseFamilyConfig } from "../src/core/config.js";
import { renderSheet } from "../src/render/layout.js";
import type { SheetRecord } from "../src/progress/store.js";

describe("binder numbering", () => {
  it("encodes section letter, curriculum step and sheet number", () => {
    expect(stepOf("math", "M-ADDSUB20")).toBe(9);
    expect(binderNumber("math", "M-ADDSUB20 · 001")).toBe("M09-001");
    expect(binderNumber("math", "M-ADDSUB20-THINK · 012")).toBe("M09-012T");
    expect(binderNumber("coloring", "K-MATH-PAGE · 002")).toBe("K03-002P");
    expect(binderNumber("chinese", "C-NUMBERS · 004")).toBe("C02-004");
    expect(binderNumber("reading", "R-UPPER · 010")).toBe("R01-010");
  });
  it("falls back to the raw code when it cannot parse", () => {
    expect(binderNumber("math", "weird")).toBe("weird");
    expect(binderNumber("math", "M-NOPE · 001")).toBe("M-NOPE · 001");
  });
  it("sorts correctly as text within a section", () => {
    const nos = ["M09-010", "M01-002", "M09-002T", "M09-002"].sort();
    expect(nos).toEqual(["M01-002", "M09-002", "M09-002T", "M09-010"]);
  });
  it("sections cover every subject in a fixed order", () => {
    expect(SECTION_ORDER).toEqual(["math", "reading", "chinese", "science", "philosophy", "coloring"]);
  });
});

describe("binder pages", () => {
  const cfg = parseFamilyConfig(`children:
  - id: sam
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADDSUB20, difficulty: 7 }
      chinese: { level: C-NATURE, difficulty: 4 }
`);
  const rec = (code: string, subject: "math" | "chinese", level: string): SheetRecord => ({ code, childId: "sam", subject, level, difficulty: 5, date: "2026-11-27", title: "T", instructions: "", answers: [] });

  it("has a cover, then a divider + log per open subject in section order", () => {
    const pages = binderPages(cfg.children[0]!, [rec("M-ADDSUB20 · 002", "math", "M-ADDSUB20"), rec("M-ADDSUB20 · 001", "math", "M-ADDSUB20")]).map(String);
    expect(pages).toHaveLength(5);
    expect(pages[0]).toContain("Sam's Learning Binder");
    expect(pages[1]).toContain("◀ now (difficulty 7)");
    expect(pages[2]!.indexOf("M09-001")).toBeLessThan(pages[2]!.indexOf("M09-002"));
    expect(pages[3]).toContain("Chinese");
  });

  it("prints the binder tab on every sheet", () => {
    const sheet = { code: "M-ADDSUB20 · 003", subject: "math" as const, title: "T", instructions: "", body: "", answers: [] };
    expect(String(renderSheet({ id: "sam", name: "Sam", age: 6 }, sheet, "2026-11-27"))).toContain("M09-003");
  });
});
