import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { runGenerate } from "../src/commands/generate.js";
import { runFeedbackImport } from "../src/commands/review.js";
import { parseFamilyConfig } from "../src/core/config.js";
import { editSubject } from "../src/core/config-edit.js";
import { menuPages, menuText } from "../src/menu.js";
import { addDays, buildPacket } from "../src/packet.js";
import {
  addScore,
  addTaught,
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
import { applyReview, feedbackCard } from "../src/review/apply.js";
import { recentCorrectionHints } from "../src/review/fix.js";
import { gradeSheet, normalizeCode, reconcileReviewScore, ReviewResult, type ReviewResult as Review } from "../src/review/review.js";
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

let scoreSeq = 0;
const score = (correct: number, total = 10, minutes?: number): ScoreEntry => ({
  date: "2026-11-27",
  code: `M-ADD10 · ${String(++scoreSeq).padStart(3, "0")}`,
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
    expect(normalizeCode("M-ADDSUB20-SPLIT2 · 4")).toBe("M-ADDSUB20-SPLIT2 · 004");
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

  it("grades photos against the saved answer key via Claude and includes correction hints", async () => {
    const seen: { system?: unknown; messages?: unknown }[] = [];
    const client = {
      beta: { messages: { create: async (p: { system?: unknown; messages?: unknown }) => (seen.push(p), { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...review, sheetCode: "garbled" }) }] }) } },
    } as unknown as MessagesClient;
    const hints = recentCorrectionHints(
      [
        { ts: "2026-11-26T10:00:00Z", day: "2026-11-26", childId: "sam", code: "M-ADD10 · 002", subject: "math", gradedAt: "2026-11-26", before: { correct: 8, total: 10 }, after: { correct: 9, total: 10 }, flipped: ["(3) 4+5 → right"], note: "child's 9 can look like 4" },
        { ts: "2026-11-26T10:00:00Z", day: "2026-11-26", childId: "lily", code: "R-UPPER · 001", subject: "reading", gradedAt: "2026-11-26", before: { correct: 5, total: 6 }, after: { correct: 6, total: 6 }, flipped: ["A → right"] },
      ],
      "sam",
      "math",
    );
    expect(hints).toEqual(["M-ADD10 · 002: (3) 4+5 → right — note: child's 9 can look like 4"]);
    const out = await gradeSheet(client, { photos: [{ type: "image", mediaType: "image/jpeg", data: "AAAA" }], record, childName: "Sam", age: 6, hints });
    expect(out.sheetCode).toBe("M-ADD10 · 003");
    expect(JSON.stringify(seen[0]!.messages)).toContain("(2) 12");
    expect(JSON.stringify(seen[0]!.messages)).toContain("child's 9 can look like 4");
    expect(JSON.stringify(seen[0]!.system)).not.toContain("child's 9 can look like 4"); // keeps system prompt cacheable
  });

  it("reconciles Claude's score against item-by-item marks", () => {
    const fullMismatch: Review = {
      ...review,
      correct: 3,
      total: 3,
      items: [
        { item: "1", childAnswer: "5", correct: true, note: "" },
        { item: "2", childAnswer: "6", correct: false, note: "off by 1" },
        { item: "3", childAnswer: "9", correct: true, note: "" },
      ],
    };
    expect(reconcileReviewScore(fullMismatch).correct).toBe(2);
    const partialMismatch: Review = {
      ...review,
      correct: 10,
      total: 10,
      items: [{ item: "2", childAnswer: "6", correct: false, note: "wrong" }],
    };
    expect(reconcileReviewScore(partialMismatch).correct).toBe(9);
  });

  it("feedback-import does not modify config unless --apply is passed, and only writes feedback PDFs when enabled", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-noapply-"));
    const cfgPath = join(root, "family.yaml");
    const dataDir = join(root, "data");
    const outDir = join(root, "out");
    await writeFile(
      cfgPath,
      `children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5, style: kumon }\noutput: { dir: ${JSON.stringify(outDir)} }\n`,
    );
    const store = createProgressStore(dataDir);
    await store.saveSheet({ ...record, code: "M-ADD10 · 001" });
    await store.saveSheet({ ...record, code: "M-ADD10 · 002" });
    const weak = { ...review, correct: 4, total: 10, items: [], difficultyChange: -1 };
    const r1 = join(root, "r1.json");
    const r2 = join(root, "r2.json");
    await writeFile(r1, JSON.stringify({ ...weak, sheetCode: "M-ADD10 · 001" }));
    await writeFile(r2, JSON.stringify({ ...weak, sheetCode: "M-ADD10 · 002" }));
    await runFeedbackImport("sam", r1, { config: cfgPath, dataDir });
    await runFeedbackImport("sam", r2, { config: cfgPath, dataDir });
    expect(await readFile(cfgPath, "utf8")).toMatch(/difficulty: 5/); // untouched without --apply
    expect(await readdir(join(outDir, "sam", "feedback")).catch(() => [])).toEqual([]); // skipped by default

    // When feedbackCards: true is explicitly opted in, binder-numbered PDFs are generated.
    await writeFile(
      cfgPath,
      `children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5, style: kumon }\noutput: { dir: ${JSON.stringify(outDir)}, feedbackCards: true }\n`,
    );
    await runFeedbackImport("sam", r2, { config: cfgPath, dataDir });
    const feedbackFiles = await readdir(join(outDir, "sam", "feedback"));
    expect(feedbackFiles.some((f) => f.endsWith("_M06-002.pdf"))).toBe(true);
  }, 30_000);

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
  it("rewinds each level to its lowest sheet number and rolls back taught characters", async () => {
    const { rewindForRedo } = await import("../src/progress/store.js");
    let p = bumpCounter(bumpCounter(bumpCounter(EMPTY_PROGRESS, "sam", "math", "M-ADD10"), "sam", "math", "M-ADD10"), "sam", "math", "M-ADD10");
    p = addTaught(p, "sam", "chinese", ["如", "果", "但", "从"]);
    const rec = (code: string): SheetRecord => ({ ...record, childId: "sam", code });
    const zhRec: SheetRecord = { ...record, childId: "sam", subject: "chinese", level: "C-WORDS", code: "C-WORDS · 002", taught: ["但", "从"] };
    p = rewindForRedo(p, [rec("M-ADD10 · 003"), rec("M-ADD10-THINK · 002"), rec("M-ADD10 · 002"), zhRec]);
    expect(counterFor(p, "sam", "math", "M-ADD10")).toBe(1);
    expect(subjectProgress(p, "sam", "chinese").taught).toEqual(["如", "果"]);
  });

  it("generate --redo --subjects only rewinds and replaces the requested subject", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-redo-sub-"));
    const cfgPath = join(root, "family.yaml");
    const dataDir = join(root, "data");
    const outDir = join(root, "out");
    await writeFile(
      cfgPath,
      `children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5, style: kumon }\n      chinese: { level: C-NATURE, difficulty: 4 }\noutput: { dir: ${JSON.stringify(outDir)}, answerKeys: false }\nai: { text: false, images: false }\n`,
    );
    await runGenerate({ config: cfgPath, dataDir, days: 1, start: "2026-12-01" });
    await runGenerate({ config: cfgPath, dataDir, days: 1, start: "2026-12-01", subjects: "math", redo: true });
    const store = createProgressStore(dataDir);
    const sheets = await store.listSheets("sam");
    expect(sheets.map((s) => s.code).sort()).toEqual(["C-NATURE · 001", "M-ADD10 · 001"]); // chinese untouched!
    const pdfs = (await readdir(join(outDir, "sam"))).sort();
    expect(pdfs).toEqual(["2026-12-01.pdf", "2026-12-01_math.pdf"]); // full packet preserved
  }, 30_000);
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
