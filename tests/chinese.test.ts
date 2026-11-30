import { describe, expect, it } from "vitest";
import { CHAR_SETS, PHRASES } from "../src/generators/chinese/charsets.js";
import { hasStrokes, hanziCell, strokeOrderStrip, strokesFor } from "../src/generators/chinese/strokes.js";
import { chineseGenerators, pinyinOf } from "../src/generators/chinese/index.js";
import { levelsFor } from "../src/curriculum/ladders.js";
import { makeCtx } from "./helpers.js";

describe("chinese data", () => {
  it("every character and phrase character has stroke data", () => {
    const chars = new Set([
      ...Object.values(CHAR_SETS).flatMap((s) => s.map((e) => e[0])),
      ...Object.values(PHRASES).flatMap((p) => p.flatMap(([w]) => [...w])),
    ]);
    const missing = [...chars].filter((c) => !hasStrokes(c));
    expect(missing).toEqual([]);
  });
  it("every chinese level points at an existing set", () => {
    for (const l of levelsFor("chinese").filter((l) => l.generator === "chinese.hanzi")) expect(CHAR_SETS[String(l.params?.set)], l.id).toBeDefined();
  });
  it("gives pinyin with tone marks", () => {
    expect(pinyinOf("山")).toBe("shān");
  });
});

describe("stroke rendering", () => {
  it("一 has 1 stroke and 我 has 7", () => {
    expect(strokesFor("一")).toHaveLength(1);
    expect(strokesFor("我")).toHaveLength(7);
  });
  it("throws for unknown or multi-char input", () => {
    expect(() => strokesFor("ab")).toThrow();
    expect(() => strokesFor("A")).toThrow(/No stroke data/);
  });
  it("renders tracing cells and one stroke-order step per stroke", () => {
    expect(String(hanziCell("山", "trace"))).toContain("tzg-trace");
    expect(String(hanziCell("山", "blank"))).not.toContain("<path");
    const strip = String(strokeOrderStrip("山"));
    expect(strip.match(/so-new/g)).toHaveLength(strokesFor("山").length);
  });
});

describe("chinese generator", () => {
  it("renders every level at low and high difficulty", async () => {
    for (const l of levelsFor("chinese").filter((l) => l.generator === "chinese.hanzi")) {
      for (const d of [1, 10]) {
        const sheets = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", l.id, { difficulty: d }));
        expect(sheets[0]!.body).toContain("tzg");
      }
    }
  });
  it("adds phrase practice at difficulty >= 6", async () => {
    const low = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", "C-NATURE", { difficulty: 3 }));
    const high = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", "C-NATURE", { difficulty: 7 }));
    expect(low[0]!.body).not.toContain("hz-phrase");
    expect(high[0]!.body).toContain("hz-phrase");
  });
  it("walks through the set across sheets", async () => {
    const a = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", "C-NUMBERS", { difficulty: 1, sheetIndex: 0 }));
    const b = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", "C-NUMBERS", { difficulty: 1, sheetIndex: 1 }));
    expect(a[0]!.answers[0]).toContain("一");
    expect(b[0]!.answers[0]).toContain("三");
  });
});

describe("focus from photo reviews", () => {
  it("repeats flagged characters first", async () => {
    const [s] = await chineseGenerators["chinese.hanzi"]!(makeCtx("chinese", "C-ANIMALS", { difficulty: 3, focus: ["山"] }));
    expect(s!.answers[0]!.startsWith("山")).toBe(true);
  });
});
