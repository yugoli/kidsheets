import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runGradeFix } from "../src/commands/grade-fix.js";
import { addScore, createProgressStore, EMPTY_PROGRESS, updateFocus, type SavedReview } from "../src/progress/store.js";
import { applyFix, loadCorrections, parseItemList, type Correction } from "../src/review/fix.js";
import type { UsageEntry } from "../src/usage/log.js";
import { summarizeUsage } from "../src/usage/summary.js";

const review = (over: Partial<SavedReview> = {}): SavedReview => ({
  childId: "sam",
  code: "M-ADD10 · 003",
  subject: "math",
  gradedAt: "2026-11-26",
  correct: 7,
  total: 10,
  strengths: [],
  struggles: [],
  parentSummary: "ok",
  kidFeedback: "Nice work today Sam!",
  focusAdd: ["7+5"],
  items: [
    { item: "(1) 3+4", childAnswer: "7", correct: true, note: "" },
    { item: "(2) 7+5", childAnswer: "unclear", correct: false, note: "unclear" },
    { item: "(3) 6+6", childAnswer: "12", correct: false, note: "read as 17" },
  ],
  confidence: "medium",
  ...over,
});

describe("applyFix", () => {
  it("flips items the grader got wrong and recomputes the score", () => {
    const r = applyFix(review(), { right: [2, 3], wrong: [1] });
    expect(r.after).toEqual({ correct: 8, total: 10 });
    expect(r.review.items!.map((i) => i.correct)).toEqual([false, true, true]);
    expect(r.flipped).toEqual(["(2) 7+5 → right", "(3) 6+6 → right", "(1) 3+4 → wrong"]);
  });
  it("takes a whole new score", () => {
    expect(applyFix(review(), { score: "9/10" }).after).toEqual({ correct: 9, total: 10 });
  });
  it("works on old reviews without saved items by counting flips", () => {
    expect(applyFix(review({ items: undefined }), { right: [4, 5] }).after).toEqual({ correct: 9, total: 10 });
  });
  it("rejects impossible fixes with a clear message", () => {
    expect(() => applyFix(review(), { right: [1] })).toThrow(/item 1 is already marked right/);
    expect(() => applyFix(review(), { right: [9] })).toThrow(/no item 9/);
    expect(() => applyFix(review(), { score: "11/10" })).toThrow(/11\/10/);
    expect(() => applyFix(review(), { score: "abc" })).toThrow(/like 18\/20/);
    expect(() => applyFix(review(), {})).toThrow(/--score, --right or --wrong/);
  });
  it("parses item lists", () => {
    expect(parseItemList("3, 7,7")).toEqual([3, 7]);
    expect(() => parseItemList("3,x")).toThrow(/item numbers/);
  });
});

describe("runGradeFix", () => {
  async function setup() {
    const root = await mkdtemp(join(tmpdir(), "ks-fix-"));
    const config = join(root, "family.yaml");
    const dataDir = join(root, "data");
    await writeFile(config, `children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5 }\noutput: { dir: ${JSON.stringify(join(root, "out"))} }\n`);
    const store = createProgressStore(dataDir);
    let p = addScore(EMPTY_PROGRESS, "sam", "math", { date: "2026-11-26", code: "M-ADD10 · 003", level: "M-ADD10", difficulty: 5, correct: 7, total: 10, source: "review", signal: 1 });
    p = updateFocus(p, "sam", "math", ["7+5", "6+6"]);
    await store.save(p);
    await store.saveReview(review());
    return { root, config, dataDir, store };
  }

  it("corrects the score and review, drops focus items, and logs the correction", async () => {
    const { config, dataDir, store } = await setup();
    await runGradeFix("sam", "M06-003", { config, dataDir, right: "2,3", dropFocus: "6+6", note: "grader misread 12" });
    const score = (await store.load()).children.sam!.math!.scores[0]!;
    expect(score).toMatchObject({ correct: 9, total: 10, corrected: true });
    expect((await store.listReviews("sam"))[0]).toMatchObject({ correct: 9, correction: { before: { correct: 7, total: 10 } } });
    expect((await store.load()).children.sam!.math!.focus).toEqual(["7+5"]);
    const [c] = await loadCorrections(dataDir);
    expect(c).toMatchObject({ childId: "sam", code: "M-ADD10 · 003", before: { correct: 7 }, after: { correct: 9 }, graderConfidence: "medium", note: "grader misread 12" });
  });

  it("just lists the graded items when no fix is given", async () => {
    const { config, dataDir } = await setup();
    await expect(runGradeFix("sam", "M-ADD10 · 3", { config, dataDir })).resolves.toBeUndefined();
    expect(await loadCorrections(dataDir)).toEqual([]);
  });

  it("explains when there is no graded sheet with that code", async () => {
    const { config, dataDir } = await setup();
    await expect(runGradeFix("sam", "M06-099", { config, dataDir, score: "1/2" })).rejects.toThrow(/No graded sheet/);
    await expect(runGradeFix("lily", "M06-003", { config, dataDir, score: "1/2" })).rejects.toThrow(/No child/);
  });

  it("keeps the original grade in the correction log when fixed twice", async () => {
    const { config, dataDir } = await setup();
    await runGradeFix("sam", "M06-003", { config, dataDir, score: "8/10" });
    await runGradeFix("sam", "M06-003", { config, dataDir, score: "9/10" });
    const all = await loadCorrections(dataDir);
    expect(all.map((c) => [c.before.correct, c.after.correct])).toEqual([[7, 8], [8, 9]]);
    expect((await createProgressStore(dataDir).listReviews("sam"))[0]!.correction!.before.correct).toBe(7);
  });
});

describe("grader accuracy in the usage summary", () => {
  const grade = (code: string, confidence: string): UsageEntry => ({
    ts: "2026-11-26T10:00:00.000Z", day: "2026-11-26", purpose: "grade", requestedModel: "claude-opus-5-5", model: "claude-opus-5-5", fallback: false, effort: "medium", images: 1, latencyMs: 5000,
    stopReason: "end_turn", outcome: "ok", inputTokens: 3000, outputTokens: 800, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.03, attempts: [], tags: { sheetCode: code }, meta: { confidence },
  });
  const fix = (code: string, from: number, to: number): Correction => ({
    ts: "2026-11-27T10:00:00.000Z", day: "2026-11-27", childId: "sam", code, subject: "math", gradedAt: "2026-11-26", before: { correct: from, total: 10 }, after: { correct: to, total: 10 }, flipped: [], graderConfidence: "low",
  });
  it("reports how many grades parents had to fix (original vs final score), overall and by grader confidence", () => {
    const s = summarizeUsage([grade("A · 001", "high"), grade("A · 002", "high"), grade("A · 003", "low"), grade("A · 004", "low")], { start: "2026-11-21", end: "2026-11-27" }, [fix("A · 003", 7, 9), fix("A · 003", 9, 10), fix("A · 004", 7, 6)]);
    expect(s.accuracy).toEqual({ graded: 4, corrected: 2, acceptedPct: 50, avgItemsOff: 2, byConfidence: { high: { graded: 2, corrected: 0 }, medium: { graded: 0, corrected: 0 }, low: { graded: 2, corrected: 2 } } });
  });
});
