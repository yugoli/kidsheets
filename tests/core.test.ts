import { describe, expect, it } from "vitest";
import { createRng, seedFrom } from "../src/core/rng.js";
import { scale, scaleFloat, clampDifficulty } from "../src/core/difficulty.js";
import { esc, html } from "../src/core/html.js";
import { parseFamilyConfig } from "../src/core/config.js";

describe("rng", () => {
  it("is deterministic for the same seed", () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, () => a.int(0, 100));
    const seqB = Array.from({ length: 5 }, () => b.int(0, 100));
    expect(seqA).toEqual(seqB);
  });

  it("int stays within inclusive bounds", () => {
    const r = createRng(1);
    for (let i = 0; i < 500; i++) {
      const v = r.int(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
    }
  });

  it("shuffle returns a new array with same members", () => {
    const r = createRng(7);
    const src = [1, 2, 3, 4, 5];
    const out = r.shuffle(src);
    expect(out).not.toBe(src);
    expect([...out].sort()).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5]);
  });

  it("pick throws on empty list", () => {
    expect(() => createRng(1).pick([])).toThrow();
  });

  it("seedFrom hashes strings stably", () => {
    expect(seedFrom("older", "math", 3)).toBe(seedFrom("older", "math", 3));
    expect(seedFrom("older", "math", 3)).not.toBe(seedFrom("older", "math", 4));
  });
});

describe("difficulty", () => {
  it("maps 1 -> lo and 10 -> hi", () => {
    expect(scale(1, 5, 20)).toBe(5);
    expect(scale(10, 5, 20)).toBe(20);
  });
  it("works with descending ranges", () => {
    expect(scale(1, 6, 2)).toBe(6);
    expect(scale(10, 6, 2)).toBe(2);
  });
  it("is monotonic", () => {
    let prev = -Infinity;
    for (let d = 1; d <= 10; d++) {
      const v = scale(d, 0, 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it("clamps out-of-range difficulty", () => {
    expect(clampDifficulty(0)).toBe(1);
    expect(clampDifficulty(99)).toBe(10);
    expect(scaleFloat(5.5, 0, 9)).toBeCloseTo(4.5);
  });
});

describe("html", () => {
  it("escapes interpolated values", () => {
    expect(esc(`<b a="1">&'`)).toBe("&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
    expect(String(html`<p>${"<x>"}</p>`)).toBe("<p>&lt;x&gt;</p>");
  });
  it("does not double-escape raw fragments or arrays", () => {
    const inner = html`<i>${"a&b"}</i>`;
    expect(String(html`<div>${inner}${[html`<b>1</b>`, html`<b>2</b>`]}</div>`)).toBe(
      "<div><i>a&amp;b</i><b>1</b><b>2</b></div>",
    );
  });
});

describe("config", () => {
  const valid = `
children:
  - id: older
    name: Big Sis
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: mixed }
      reading: { level: R-PASSAGE, difficulty: 4 }
`;
  it("parses a valid config with defaults", () => {
    const cfg = parseFamilyConfig(valid);
    expect(cfg.children[0]?.subjects.math?.difficulty).toBe(5);
    expect(cfg.children[0]?.subjects.reading?.style).toBe("mixed");
    expect(cfg.children[0]?.subjects.reading?.sheetsPerDay).toBe(1);
    expect(cfg.children[0]?.subjects.math?.splitPerDay).toBe(1);
    expect(cfg.output.paper).toBe("letter");
  });
  it("accepts splitPerDay 0-4 for break-it-apart sheets", () => {
    const two = valid.replace("style: mixed }", "style: mixed, splitPerDay: 2 }");
    expect(parseFamilyConfig(two).children[0]?.subjects.math?.splitPerDay).toBe(2);
    expect(() => parseFamilyConfig(valid.replace("style: mixed }", "style: mixed, splitPerDay: 5 }"))).toThrow(/splitPerDay/);
  });
  it("rejects difficulty outside 1-10", () => {
    const bad = valid.replace("difficulty: 5", "difficulty: 11");
    expect(() => parseFamilyConfig(bad)).toThrow(/difficulty/);
  });
  it("rejects unknown subjects", () => {
    const bad = valid.replace("reading:", "astrology:");
    expect(() => parseFamilyConfig(bad)).toThrow();
  });
  it("rejects unknown levels with a helpful message", () => {
    const bad = valid.replace("M-ADD10", "M-NOPE");
    expect(() => parseFamilyConfig(bad)).toThrow(/M-NOPE/);
  });
  it("rejects duplicate child ids", () => {
    const dup = `${valid}
  - id: older
    name: Again
    age: 4
    subjects: {}
`;
    expect(() => parseFamilyConfig(dup)).toThrow(/duplicate/i);
  });
});
