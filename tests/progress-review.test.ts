import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { parseFamilyConfig } from "../src/core/config.js";
import { editSubject } from "../src/core/config-edit.js";
import { menuPages, menuText } from "../src/menu.js";
import { addDays, buildPacket } from "../src/packet.js";
import {
  addScore,
  bumpCounter,
  counterFor,
  createProgressStore,
  EMPTY_PROGRESS,
  subjectProgress,
  suggest,
  updateFocus,
  type ScoreEntry,
  type SheetRecord,
} from "../src/progress/store.js";
import { applyReview, feedbackCard, recommendedPatch } from "../src/review/apply.js";
import { gradeSheet, normalizeCode, ReviewResult, type ReviewResult as Review } from "../src/review/review.js";
import { htmlDocument, renderAnswerKey, renderSheet } from "../src/render/layout.js";

const YAML = `# my family
children:
  - id: sam # the big one
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: mixed }
      chinese: { level: C-NATURE, difficulty: 4 }
  - id: lily
    name: Lily
    age: 4
    subjects:
      reading: { level: R-UPPER, difficulty: 3 }
`;
const config = parseFamilyConfig(YAML);

const score = (correct: number, total = 10, minutes?: number): ScoreEntry => ({
  date: "2026-11-27",
  code: "M-ADD10 · 001",
  level: "M-ADD10",
  difficulty: 5,
  correct,
  total,
  minutes,
  source: "manual",
});

describe("progress helpers (immutable)", () => {
  it("bumps counters without mutating the input", () => {
    const next = bumpCounter(EMPTY_PROGRESS, "sam", "math", "M-ADD10");
    expect(counterFor(next, "sam", "math", "M-ADD10")).toBe(1);
    expect(counterFor(EMPTY_PROGRESS, "sam", "math", "M-ADD10")).toBe(0);
  });

  it("rejects impossible scores", () => {
    expect(() => addScore(EMPTY_PROGRESS, "sam", "math", score(11, 10))).toThrow(/impossible/);
  });

  it("focus: new first, mastered removed, deduped, capped", () => {
    let p = updateFocus(EMPTY_PROGRESS, "sam", "math", ["7+5", "8+6"]);
    p = updateFocus(p, "sam", "math", ["9+4", "7+5"], ["8+6"]);
    expect(subjectProgress(p, "sam", "math").focus).toEqual(["9+4", "7+5"]);
    p = updateFocus(p, "sam", "math", Array.from({ length: 20 }, (_, i) => `${i}+1`));
    expect(subjectProgress(p, "sam", "math").focus).toHaveLength(12);
  });

  it("suggests advance after 3 strong sheets, easier after 2 weak ones", () => {
    const strong = [9, 10, 10].reduce((p, c) => addScore(p, "a", "math", score(c, 10, 6)), EMPTY_PROGRESS);
    expect(suggest(subjectProgress(strong, "a", "math"), "M-ADD10", 8).kind).toBe("advance");
    const slow = [9, 10, 10].reduce((p, c) => addScore(p, "a", "math", score(c, 10, 20)), EMPTY_PROGRESS);
    expect(suggest(subjectProgress(slow, "a", "math"), "M-ADD10", 8).kind).toBe("harder");
    const weak = [5, 4].reduce((p, c) => addScore(p, "a", "math", score(c)), EMPTY_PROGRESS);
    expect(suggest(subjectProgress(weak, "a", "math"), "M-ADD10").kind).toBe("easier");
    expect(suggest(subjectProgress(EMPTY_PROGRESS, "a", "math"), "M-ADD10").kind).toBe("keep");
  });
});

describe("file store", () => {
  it("round-trips progress and sheet records", async () => {
    const store = createProgressStore(await mkdtemp(join(tmpdir(), "ks-data-")));
    expect(await store.load()).toEqual(EMPTY_PROGRESS);
    const p = bumpCounter(EMPTY_PROGRESS, "sam", "math", "M-ADD10");
    await store.save(p);
    expect(await store.load()).toEqual(p);
    const rec: SheetRecord = { code: "M-ADD10 · 001", childId: "sam", subject: "math", level: "M-ADD10", difficulty: 5, date: "2026-11-27", title: "t", instructions: "i", answers: ["(1) 3"] };
    await store.saveSheet(rec);
    expect(await store.findSheet("sam", "M-ADD10 · 001")).toEqual(rec);
    expect(await store.findSheet("sam", "nope")).toBeUndefined();
  });
});

describe("packet", () => {
  it("builds sheets per day, numbers them sequentially, and records answer keys", async () => {
    const child = config.children[0]!;
    const r = await buildPacket({ config, child, progress: EMPTY_PROGRESS, days: 2, startDate: "2026-11-30", ai: {} });
    // math mixed = 2 sheets/day, chinese = 1/day
    expect(r.sheets).toHaveLength(6);
    expect(r.sheets.map((s) => s.sheet.code)).toContain("M-ADD10 · 002");
    expect(r.records).toHaveLength(6);
    expect(counterFor(r.progress, "sam", "math", "M-ADD10")).toBe(2);
    expect(r.sheets[3]!.date).toBe("2026-12-01");
  });

  it("is deterministic for the same progress", async () => {
    const child = config.children[1]!;
    const a = await buildPacket({ config, child, progress: EMPTY_PROGRESS, days: 1, startDate: "2026-11-30", ai: {} });
    const b = await buildPacket({ config, child, progress: EMPTY_PROGRESS, days: 1, startDate: "2026-11-30", ai: {} });
    expect(a.sheets[0]!.sheet.body).toBe(b.sheets[0]!.sheet.body);
  });

  it("can limit subjects", async () => {
    const r = await buildPacket({ config, child: config.children[0]!, progress: EMPTY_PROGRESS, days: 1, startDate: "2026-11-30", ai: {}, subjects: ["chinese"] });
    expect(r.sheets.every((s) => s.sheet.subject === "chinese")).toBe(true);
  });

  it("addDays crosses month boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });
});

describe("config editing", () => {
  it("changes a subject while keeping comments", () => {
    const out = editSubject(YAML, "sam", "math", { difficulty: 7, style: "rsm" });
    expect(out).toContain("# my family");
    expect(out).toContain("# the big one");
    const cfg = parseFamilyConfig(out);
    expect(cfg.children[0]!.subjects.math).toMatchObject({ difficulty: 7, style: "rsm", level: "M-ADD10" });
  });
  it("adds and removes subjects", () => {
    const added = editSubject(YAML, "lily", "chinese", { level: "C-NUMBERS", difficulty: 2 });
    expect(parseFamilyConfig(added).children[1]!.subjects.chinese?.level).toBe("C-NUMBERS");
    const removed = editSubject(added, "lily", "chinese", null);
    expect(parseFamilyConfig(removed).children[1]!.subjects.chinese).toBeUndefined();
  });
  it("refuses invalid edits", () => {
    expect(() => editSubject(YAML, "sam", "math", { difficulty: 42 })).toThrow(/difficulty/);
    expect(() => editSubject(YAML, "nobody", "math", { difficulty: 2 })).toThrow(/No child/);
    expect(() => editSubject(YAML, "lily", "math", { difficulty: 2 })).toThrow(/needs both/);
  });
});

describe("menu", () => {
  it("lists every ladder and marks each child's spot", () => {
    const text = menuText(config);
    expect(text).toMatch(/M-ADD10.*◀ Sam \(d5, mixed\)/);
    expect(text).toMatch(/R-UPPER.*◀ Lily \(d3\)/);
    expect(text).toContain("P-RULES");
    expect(menuText(config, "chinese")).not.toContain("M-ADD10");
    expect(String(menuPages(config))).toContain('class="here"');
  });
});

const record: SheetRecord = {
  code: "M-ADD10 · 003",
  childId: "sam",
  subject: "math",
  level: "M-ADD10",
  difficulty: 5,
  date: "2026-11-27",
  title: "Adding within 10",
  instructions: "Write each answer.",
  answers: ["(1) 8", "(2) 12", "(3) 13"],
  targetMinutes: 8,
};

const review: Review = {
  sheetCode: "M-ADD10 · 003",
  correct: 8,
  total: 10,
  minutes: 7,
  items: [{ item: "(2) 7+5", childAnswer: "11", correct: false, note: "counted on from 7 including 7" }],
  strengths: ["neat digits"],
  struggles: ["counting on"],
  focusAdd: ["7+5", "8+6"],
  focusMastered: [],
  handwriting: "clear",
  stars: 2,
  kidFeedback: "Sam, you kept going on every problem! Next time, start counting AFTER the first number.",
  parentSummary: "Strong on facts within 10; miscounts when counting on past 10.",
  difficultyChange: 0,
  advanceLevel: false,
  confidence: "high",
};

describe("photo review loop", () => {
  it("normalizes sheet codes read from photos", () => {
    expect(normalizeCode("M-ADD10 · 3")).toBe("M-ADD10 · 003");
    expect(normalizeCode("m-add10-think 12")).toBe("M-ADD10-THINK · 012");
    expect(normalizeCode("sheet K-MATH-PAGE · 002 · kid:sam")).toBe("K-MATH-PAGE · 002");
    expect(normalizeCode("M-ADD10-003")).toBe("M-ADD10 · 003");
  });

  it("validates review JSON (the chat-import format)", () => {
    expect(ReviewResult.safeParse(review).success).toBe(true);
    expect(ReviewResult.safeParse({ ...review, stars: 5 }).success).toBe(false);
  });

  it("applying a review logs the score and feeds focus into the next sheets", async () => {
    const p = applyReview(EMPTY_PROGRESS, record, review, "2026-11-28");
    const sp = subjectProgress(p, "sam", "math");
    expect(sp.scores[0]).toMatchObject({ correct: 8, total: 10, minutes: 7, source: "review" });
    expect(sp.focus).toEqual(["7+5", "8+6"]);
    const next = await buildPacket({ config, child: config.children[0]!, progress: p, days: 1, startDate: "2026-11-28", ai: {}, subjects: ["math"] });
    expect(next.sheets[0]!.sheet.body).toMatch(/<span>7<\/span> \+ <span>5<\/span>/);
  });

  it("recommends config changes only when confident", () => {
    expect(recommendedPatch(record, review, { level: "M-ADD10", difficulty: 5 })).toBeUndefined();
    expect(recommendedPatch(record, { ...review, difficultyChange: 1 }, { level: "M-ADD10", difficulty: 5 })?.patch).toEqual({ difficulty: 6 });
    expect(recommendedPatch(record, { ...review, advanceLevel: true }, { level: "M-ADD10", difficulty: 5 })?.patch).toEqual({ level: "M-SUB10", difficulty: 3 });
    expect(recommendedPatch(record, { ...review, advanceLevel: true, confidence: "low" }, { level: "M-ADD10", difficulty: 5 })).toBeUndefined();
  });

  it("grades photos against the saved answer key via Claude", async () => {
    const seen: unknown[] = [];
    const client = {
      beta: { messages: { create: async (p: unknown) => (seen.push(p), { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...review, sheetCode: "garbled" }) }] }) } },
    } as unknown as MessagesClient;
    const out = await gradeSheet(client, { photos: [{ type: "image", mediaType: "image/jpeg", data: "AAAA" }], record, childName: "Sam", age: 6 });
    expect(out.sheetCode).toBe("M-ADD10 · 003");
    expect(JSON.stringify(seen[0])).toContain("(2) 12");
  });

  it("renders a kid feedback card", () => {
    const card = String(feedbackCard({ id: "sam", name: "Sam", age: 6 }, record, review));
    expect(card).toContain("⭐⭐☆");
    expect(card).toContain("Practicing next");
  });
});

describe("layout", () => {
  it("prints the sheet code and kid id in the header for photo matching", () => {
    const sheet = { code: "M-ADD10 · 003", subject: "math" as const, title: "T", instructions: "I", body: "<p>x</p>", answers: ["a"], scoreTotal: 1 };
    const out = String(renderSheet({ id: "sam", name: "Sam", age: 6 }, sheet, "2026-11-27"));
    expect(out).toContain("sheet M-ADD10 · 003 · kid:sam");
    expect(String(renderAnswerKey({ id: "sam", name: "Sam", age: 6 }, [{ sheet, date: "2026-11-27" }]))).toContain("Answer key");
    expect(htmlDocument("x<y>", [], "a4")).toContain("size: A4");
  });
});

describe("redo", () => {
  it("rewinds each level to its lowest sheet number for the given records", async () => {
    const { rewindForRedo } = await import("../src/progress/store.js");
    let p = bumpCounter(bumpCounter(bumpCounter(EMPTY_PROGRESS, "sam", "math", "M-ADD10"), "sam", "math", "M-ADD10"), "sam", "math", "M-ADD10");
    const rec = (code: string): SheetRecord => ({ ...record, childId: "sam", code });
    p = rewindForRedo(p, [rec("M-ADD10 · 003"), rec("M-ADD10-THINK · 002"), rec("M-ADD10 · 002")]);
    expect(counterFor(p, "sam", "math", "M-ADD10")).toBe(1);
  });
});

describe("layout for pre-readers", () => {
  it("marks instructions as read by a grown-up", () => {
    const sheet = { code: "X · 001", subject: "math" as const, title: "T", instructions: "Trace.", body: "", answers: [] };
    expect(String(renderSheet({ id: "lily", name: "Lily", age: 4, reads: false }, sheet, "2026-11-27"))).toContain("Grown-up reads");
    expect(String(renderSheet({ id: "sam", name: "Sam", age: 6 }, sheet, "2026-11-27"))).not.toContain("Grown-up reads");
  });
});

describe("store.deleteSheet", () => {
  it("removes a saved answer key and lists the rest", async () => {
    const store = createProgressStore(await mkdtemp(join(tmpdir(), "ks-del-")));
    await store.saveSheet({ ...record, childId: "sam", code: "M-ADD10 · 001" });
    await store.saveSheet({ ...record, childId: "sam", code: "M-ADD10 · 002" });
    await store.deleteSheet("sam", "M-ADD10 · 001");
    expect((await store.listSheets("sam")).map((r) => r.code)).toEqual(["M-ADD10 · 002"]);
    await expect(store.deleteSheet("sam", "missing")).resolves.toBeUndefined();
  });
});

describe("printer modes", () => {
  it("bw (default) adds the outline-emoji font and B&W layer; color does not", () => {
    const bw = htmlDocument("x", []);
    const color = htmlDocument("x", [], "letter", "color");
    expect(bw).toContain("Noto+Emoji");
    expect(bw).toContain('class="bw"');
    expect(color).not.toContain("Noto+Emoji");
    expect(color).not.toContain("BW_CSS");
    expect(parseFamilyConfig(YAML).output.printer).toBe("bw");
  });
});
