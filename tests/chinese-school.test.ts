import { describe, expect, it } from "vitest";
import { hanChars, SubjectSettings } from "../src/core/schema.js";
import { chineseGenerators } from "../src/generators/chinese/index.js";
import { PASSAGES, SENTENCES, WORDS } from "../src/generators/chinese/school-data.js";
import { checkStory, planChars, rubyText } from "../src/generators/chinese/school.js";
import type { TextService } from "../src/generators/types.js";
import { makeCtx } from "./helpers.js";

/** A typical end-of-kindergarten immersion set plus the start of first grade. */
const KNOWN = hanChars(
  "一二三十人口个大小天上中下四五六七八九日月山早白木水火土生手星今太雨耳牙心有头只左右鱼牛羊马多少力是车子爱花草男女儿好朋友在和也不可以我你他爸妈她工午拉会去了明几又的气它叶分半名门" +
    "什么叫字这那哪里哥姐弟妹爷奶样学校社区美地国方家动物植们住海要河湖球东西南北走为因做作业时所钟说晚听帮忙还话",
);
const LEARNING = hanChars("如果但朋友从到请问开起合才谁");

const fakeText = (value: unknown, calls: string[] = []): TextService => ({
  async generateJson(req) {
    calls.push(req.prompt);
    return req.parse(value);
  },
});
const failingText: TextService = {
  async generateJson() {
    throw new Error("offline");
  },
};

const hanIn = (lines: readonly string[], prefix: string) => hanChars(lines.filter((l) => l.startsWith(prefix)).map((l) => l.split("(")[0]).join(""));

describe("character settings", () => {
  it("reads a pasted character list, ignoring spaces and commas", () => {
    expect(hanChars("我 你，他、我")).toEqual(["我", "你", "他"]);
    expect(SubjectSettings.parse({ level: "C-WORDS", difficulty: 5, known: "我 你 他" }).known).toBe("我 你 他");
    expect(SubjectSettings.safeParse({ level: "C-WORDS", difficulty: 5, known: "我 abc" }).success).toBe(false);
  });

  it("walks through the learning list, skipping known characters, and counts earlier sheets as learned", () => {
    const first = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 0, difficulty: 5, focus: [] });
    expect(first.fresh).toEqual(["如", "果"]); // 朋 友 are already known
    const third = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 2, difficulty: 5, focus: ["山", "zz"] });
    expect(third.fresh).toEqual(["到", "请"]); // queue: 如果 但从 到请 …
    expect(third.allowed.has("从")).toBe(true);
    expect(third.allowed.has("问")).toBe(false);
    expect(third.review).toEqual(["山"]);
  });

  it("falls back to the built-in ladder characters when no list is set", () => {
    const plan = planChars({ sheetIndex: 0, difficulty: 5, focus: [] });
    expect(plan.allowed.has("山")).toBe(true);
    expect(plan.fresh).toEqual([]);
  });

  it("never skips or repeats characters when difficulty changes between 5 and 6", () => {
    // Queue (excluding KNOWN 朋友): 如果但从到请问开起合才谁
    const s0 = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 0, difficulty: 5, focus: [], taught: [] });
    expect(s0.fresh).toEqual(["如", "果"]);
    const s1 = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 1, difficulty: 5, focus: [], taught: s0.fresh });
    expect(s1.fresh).toEqual(["但", "从"]);
    // Auto-adjust bumps difficulty from 5 → 6 (2 → 3 chars/sheet): next must be 到 请 问, not skipping ahead!
    const taughtSoFar = [...s0.fresh, ...s1.fresh];
    const s2 = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 2, difficulty: 6, focus: [], taught: taughtSoFar });
    expect(s2.fresh).toEqual(["到", "请", "问"]);
    // Dropping back 6 → 5 continues from 开 起 without repeating!
    const s3 = planChars({ known: KNOWN, learning: LEARNING, sheetIndex: 3, difficulty: 5, focus: [], taught: [...taughtSoFar, ...s2.fresh] });
    expect(s3.fresh).toEqual(["开", "起"]);
  });
});

describe("built-in school content", () => {
  it("marks exactly one answer per sentence with distractors that aren't in it", () => {
    for (const [s, ds] of SENTENCES) {
      expect(s.match(/\{.\}/gu), s).toHaveLength(1);
      expect(ds.every((d) => !s.includes(d)), s).toBe(true);
    }
  });
  it("has two-character words and stories readable with a first-grade list", () => {
    expect(WORDS.every(([w]) => [...w].length === 2)).toBe(true);
    for (const p of PASSAGES) expect(() => checkStory(p, new Set(KNOWN)), p.title).not.toThrow();
  });
});

describe("C-WORDS sheet", () => {
  it("teaches the next characters and only asks the child to read known ones (offline)", async () => {
    const [write, s] = await chineseGenerators["chinese.words"]!(makeCtx("chinese", "C-WORDS", { known: KNOWN, learning: LEARNING, difficulty: 6 }));
    const allowed = new Set([...KNOWN, "如", "果", "但"]);
    expect(write!.code).toBe("C-WORDS · 001");
    expect(s!.code).toBe("C-WORDS-READ · 001");
    expect(write!.answers.slice(0, 3).join(" ")).toMatch(/^如 rú.*果 guǒ.*但 dàn/);
    expect(write!.body).toContain("组词");
    expect(hanIn(s!.answers, "Fill").every((c) => allowed.has(c))).toBe(true);
    expect(hanIn(s!.answers, "Sentence").every((c) => allowed.has(c))).toBe(true);
    expect(s!.answers.filter((a) => a.startsWith("Fill")).length).toBeGreaterThanOrEqual(4);
    expect(s!.answers.filter((a) => a.startsWith("Sentence")).length).toBeGreaterThanOrEqual(3);
  });

  it("uses Claude's words and sentences first but drops any with unlearned characters", async () => {
    const calls: string[] = [];
    const ai = {
      newChars: [{ char: "如", meaning: "if / like" }],
      words: [{ word: "如果", meaning: "if" }, { word: "猫咪", meaning: "kitty (unknown chars)" }],
      sentences: [
        { sentence: "如果下雨，我们在家。", answer: "雨", distractors: ["牛", "耳"], meaning: "If it rains, we stay home." },
        { sentence: "我有一只猫。", answer: "猫", distractors: ["牛", "耳"], meaning: "unknown char" },
        { sentence: "我去学校。", answer: "去", distractors: ["学", "耳"], meaning: "distractor already in the sentence" },
      ],
    };
    const [write, s] = await chineseGenerators["chinese.words"]!(makeCtx("chinese", "C-WORDS", { known: KNOWN, learning: LEARNING, difficulty: 5, ai: { text: fakeText(ai, calls) } }));
    expect(calls[0]).toContain("New characters today: 如 果");
    expect(write!.answers[0]).toBe("如 rú (if / like)");
    expect(s!.answers.find((a) => a.startsWith("Fill 1."))).toContain("如果");
    expect(s!.answers.find((a) => a.startsWith("Sentence 1."))).toContain("如果下雨");
    expect(s!.answers.join("\n")).not.toMatch(/猫|我去学校/);
  });

  it("falls back to built-in content with a warning when Claude fails", async () => {
    const warnings: string[] = [];
    const [, s] = await chineseGenerators["chinese.words"]!(makeCtx("chinese", "C-WORDS", { known: KNOWN, learning: LEARNING, ai: { text: failingText }, warnings }));
    expect(warnings[0]).toMatch(/built-in words/);
    expect(s!.answers.some((a) => a.startsWith("Fill"))).toBe(true);
  });

  it("only makes the reading page once the learning list runs out", async () => {
    const sheets = await chineseGenerators["chinese.words"]!(makeCtx("chinese", "C-WORDS", { known: KNOWN, learning: ["如"], sheetIndex: 3 }));
    expect(sheets.map((x) => x.code)).toEqual(["C-WORDS-READ · 004"]);
  });
});

describe("C-READ sheet", () => {
  const story = (text: string) => ({ title: "小鱼", text, questions: [{ q: "小鱼在哪里？", a: "水里", en: "Where is the fish? — in the water" }, { q: "小鱼好不好？", a: "好", en: "Is the fish good? — yes" }] });

  it("prints pinyin over the few characters the child hasn't learned", async () => {
    const [s] = await chineseGenerators["chinese.story"]!(makeCtx("chinese", "C-READ", { known: KNOWN, ai: { text: fakeText(story("小鱼在水里，它很快乐。我们爱小鱼，小鱼也爱我们。")) } }));
    expect(s!.body).toContain("<ruby>很<rt>hěn</rt></ruby>");
    expect(s!.body).not.toContain("<ruby>鱼");
    expect(s!.answers[0]).toBe("1. 水里  (Where is the fish? — in the water)");
  });

  it("rejects a story with too many unlearned characters and uses a built-in one", async () => {
    const warnings: string[] = [];
    const [s] = await chineseGenerators["chinese.story"]!(makeCtx("chinese", "C-READ", { known: KNOWN, warnings, ai: { text: fakeText(story("猫狗鸡鸭鹅都很快乐，它们是好朋友，在一起玩。")) } }));
    expect(warnings[0]).toMatch(/outside the known list/);
    expect(PASSAGES.map((p) => p.questions[0]!.a)).toContain(s!.answers[0]!.split("  ")[0]!.slice(3));
  });

  it("shows pinyin on every character at the lowest difficulty", () => {
    expect(String(rubyText("我你", new Set(["我", "你"]), true))).toContain("<ruby>我<rt>wǒ</rt></ruby>");
  });
});
