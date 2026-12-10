import { describe, expect, it } from "vitest";
import { EMPTY_PROGRESS, subjectProgress, type ScoreEntry, type SheetRecord, type SubjectProgress } from "../src/progress/store.js";
import { decideAdjustment } from "../src/review/adjust.js";
import { applyReview } from "../src/review/apply.js";
import { setChallenge } from "../src/review/challenge.js";
import { REVIEW_JSON_SCHEMA, ReviewResult } from "../src/review/review.js";

const score = (s: Partial<ScoreEntry> = {}): ScoreEntry => ({
  date: "2026-12-01", code: "M-ADD10 · 001", level: "M-ADD10", difficulty: 5, correct: 20, total: 20, source: "review", targetMinutes: 10, ...s,
});
const sp = (...scores: Partial<ScoreEntry>[]): SubjectProgress => ({
  counters: {}, focus: [], scores: scores.map((s, i) => score({ code: `M-ADD10 · 00${i + 1}`, ...s })),
});
const cur = { level: "M-ADD10", difficulty: 5 };
const decide = (...scores: Partial<ScoreEntry>[]) => decideAdjustment("math", sp(...scores), cur);

describe("setChallenge (one sheet set)", () => {
  it("is too easy only with no mistakes", () => {
    expect(setChallenge([score()])).toBe("too-easy");
    expect(setChallenge([score(), score({ correct: 19 })])).toBe("ok");
  });
  it("is too hard under 70%, pooled over the set's sheets", () => {
    expect(setChallenge([score({ correct: 13 })])).toBe("too-hard");
    expect(setChallenge([score({ correct: 14 })])).toBe("ok");
    expect(setChallenge([score(), score({ correct: 1, total: 5 })])).toBe("ok");
  });
  it("ignores time, since sheets are not timed", () => {
    expect(setChallenge([score({ minutes: 60 })])).toBe("too-easy");
    expect(setChallenge([score({ correct: 16, minutes: 60 })])).toBe("ok");
  });
  it("gives no verdict on a low-confidence grade until a grown-up fixes it", () => {
    expect(setChallenge([score({ correct: 5, confidence: "low" })])).toBe("unknown");
    expect(setChallenge([score({ correct: 5, confidence: "low", corrected: true })])).toBe("too-hard");
    expect(setChallenge([])).toBe("unknown");
  });
});

describe("decideAdjustment with measured challenge", () => {
  it("goes harder after two perfect sets and easier after two under 70%", () => {
    expect(decide({}, {})?.to).toEqual({ level: "M-ADD10", difficulty: 6 });
    expect(decide({ correct: 13 }, { correct: 13 })?.to).toEqual({ level: "M-ADD10", difficulty: 4 });
  });
  it("explains the change with the measured rule", () => {
    expect(decide({}, {})?.reason).toMatch(/too easy twice.*no mistakes/);
    expect(decide({ correct: 13 }, { correct: 13 })?.reason).toMatch(/too hard twice.*70%/);
  });
  it("needs two sets in a row", () => {
    expect(decide({})).toBeUndefined();
    expect(decide({}, { correct: 19 })).toBeUndefined();
    expect(decide({}, { confidence: "low" })).toBeUndefined();
  });
  it("counts companion sheets from one day as a single set", () => {
    expect(decide({ code: "M-ADD10 · 001" }, { code: "M-ADD10-THINK · 001" })).toBeUndefined();
  });
  it("needs 20 items for too easy, so short sheets move up by the 3-set rule instead", () => {
    const short = { correct: 6, total: 6 };
    expect(decide(short, short)).toBeUndefined();
    expect(decide(short, short, short)?.to).toEqual({ level: "M-SUB10", difficulty: 3 });
    expect(decide({ correct: 10, total: 10 }, { correct: 10, total: 10 })?.to.difficulty).toBe(6);
  });
  it("needs 10 items for too hard", () => {
    expect(decide({ correct: 2, total: 3 }, { correct: 2, total: 3 })).toBeUndefined();
    expect(decide({ correct: 4, total: 6 }, { correct: 4, total: 6 })?.to.difficulty).toBe(4);
  });
  it("stays inside difficulty 1-10", () => {
    const at = (difficulty: number, s: Partial<ScoreEntry>) => decideAdjustment("math", sp({ difficulty, ...s }, { difficulty, ...s }), { level: "M-ADD10", difficulty });
    expect(at(10, {})).toBeUndefined();
    expect(at(1, { correct: 13 })).toBeUndefined();
  });
});

describe("the reviewer no longer judges difficulty", () => {
  const record: SheetRecord = { code: "M-ADD10 · 001", childId: "sam", subject: "math", level: "M-ADD10", difficulty: 5, date: "2026-12-01", title: "t", instructions: "i", answers: [], targetMinutes: 10 };
  const review = {
    sheetCode: record.code, correct: 9, total: 10, minutes: 6, items: [], strengths: [], struggles: [], focusAdd: [], focusMastered: [], handwriting: "ok", stars: 3,
    kidFeedback: "Nice steady work today, Sam!", parentSummary: "Solid work overall today.", advanceLevel: false, confidence: "low",
  };
  it("does not ask for a difficulty change, and still imports older reviews that have one", () => {
    expect(REVIEW_JSON_SCHEMA.required).not.toContain("difficultyChange");
    expect(REVIEW_JSON_SCHEMA.properties).not.toHaveProperty("difficultyChange");
    expect(ReviewResult.safeParse(review).success).toBe(true);
    expect(ReviewResult.parse({ ...review, difficultyChange: 1 })).not.toHaveProperty("difficultyChange");
  });
  it("saves grader confidence with the score", () => {
    const p = applyReview(EMPTY_PROGRESS, record, ReviewResult.parse(review), "2026-12-01");
    expect(subjectProgress(p, "sam", "math").scores[0]).toMatchObject({ confidence: "low", correct: 9, total: 10 });
  });
});
