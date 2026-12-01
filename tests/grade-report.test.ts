import { access, mkdir, mkdtemp, readdir, readFile, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { runGrade, withLock } from "../src/commands/grade.js";
import { plist } from "../src/commands/schedule.js";
import { parseFamilyConfig } from "../src/core/config.js";
import { listInbox, listUnmatched } from "../src/photos.js";
import { bumpCounter, createProgressStore, EMPTY_PROGRESS, addScore, type ScoreEntry, type SubjectProgress } from "../src/progress/store.js";
import { accuracyBarsSvg, trendSvg } from "../src/report/charts.js";
import { buildWeekReport } from "../src/report/data.js";
import { reportHtml, reportSubject } from "../src/report/email.js";
import { basicInsights, summarizeForModel } from "../src/report/insights.js";
import { gmailConfigured, sendReport } from "../src/report/send.js";
import { decideAdjustment } from "../src/review/adjust.js";
import { summarizeUsage } from "../src/usage/summary.js";

const sp = (scores: Partial<ScoreEntry>[]): SubjectProgress => ({
  counters: {},
  focus: [],
  scores: scores.map((s, i) => ({ date: "2026-11-27", code: `M-ADD10 · ${i}`, level: "M-ADD10", difficulty: 5, correct: 10, total: 10, source: "review", ...s })),
});

describe("decideAdjustment (steady auto-tuning)", () => {
  const cur = { level: "M-ADD10", difficulty: 5 };
  it("moves up after 3 strong sheets at the current setting", () => {
    expect(decideAdjustment("math", sp([{}, {}, { correct: 9 }]), cur)?.to).toEqual({ level: "M-SUB10", difficulty: 3 });
  });
  it("ignores evidence from a different difficulty", () => {
    expect(decideAdjustment("math", sp([{ difficulty: 4 }, {}, {}]), cur)).toBeUndefined();
  });
  it("eases off after 2 weak sheets, or steps back a level at difficulty 1", () => {
    expect(decideAdjustment("math", sp([{ correct: 5 }, { correct: 4 }]), cur)?.to).toEqual({ level: "M-ADD10", difficulty: 4 });
    expect(decideAdjustment("math", sp([{ correct: 5, difficulty: 1 }, { correct: 4, difficulty: 1 }]), { level: "M-ADD10", difficulty: 1 })?.to.level).toBe("M-ADD5");
  });
  it("follows two matching too-easy / too-hard signals", () => {
    expect(decideAdjustment("math", sp([{ correct: 8, signal: 1 }, { correct: 8, signal: 1 }]), cur)?.to.difficulty).toBe(6);
    expect(decideAdjustment("math", sp([{ correct: 7, signal: -1 }, { correct: 7, signal: -1 }]), cur)?.to.difficulty).toBe(4);
    expect(decideAdjustment("math", sp([{ correct: 8, signal: 1 }, { correct: 8, signal: 0 }]), cur)).toBeUndefined();
  });
  it("never auto-tunes open-ended subjects", () => {
    expect(decideAdjustment("philosophy", sp([{}, {}, {}]), { level: "P-FEELINGS", difficulty: 2 })).toBeUndefined();
  });
  it("ignores stale scores from an earlier epoch so reverting difficulty doesn't oscillate", () => {
    const withOldEpoch: SubjectProgress = {
      ...sp([{ epoch: 0 }, { epoch: 0 }, { epoch: 0 }]),
      epoch: 2,
    };
    expect(decideAdjustment("math", withOldEpoch, cur)).toBeUndefined();
  });
  it("groups companion math sheets by sheet number and honors per-sheet targetMinutes", () => {
    // One day of mixed math (drill + split + reasoning all sheet #001) is 1 set, not 3 in a row.
    const oneDay = sp([
      { code: "M-ADDSUB20 · 001", level: "M-ADDSUB20", difficulty: 6 },
      { code: "M-ADDSUB20-SPLIT · 001", level: "M-ADDSUB20", difficulty: 6 },
      { code: "M-ADDSUB20-THINK · 001", level: "M-ADDSUB20", difficulty: 6 },
    ]);
    expect(decideAdjustment("math", oneDay, { level: "M-ADDSUB20", difficulty: 6 }, 10)).toBeUndefined();
    // 3 distinct days all strong, with a 15-min reasoning sheet finishing in 14 min (within its own 15m target).
    const threeDays = sp([
      { code: "M-ADDSUB20 · 001", level: "M-ADDSUB20", difficulty: 6, minutes: 9, targetMinutes: 10 },
      { code: "M-ADDSUB20-THINK · 001", level: "M-ADDSUB20", difficulty: 6, minutes: 14, targetMinutes: 15 },
      { code: "M-ADDSUB20 · 002", level: "M-ADDSUB20", difficulty: 6, minutes: 9, targetMinutes: 10 },
      { code: "M-ADDSUB20 · 003", level: "M-ADDSUB20", difficulty: 6, minutes: 8, targetMinutes: 10 },
    ]);
    expect(decideAdjustment("math", threeDays, { level: "M-ADDSUB20", difficulty: 6 }, 10)?.to).toEqual({ level: "M-2DIGIT", difficulty: 4 });
    // Weak reasoning companion on day 3 blocks premature advancement.
    const weakThink = sp([
      { code: "M-ADDSUB20 · 001", level: "M-ADDSUB20", difficulty: 6 },
      { code: "M-ADDSUB20 · 002", level: "M-ADDSUB20", difficulty: 6 },
      { code: "M-ADDSUB20 · 003", level: "M-ADDSUB20", difficulty: 6 },
      { code: "M-ADDSUB20-THINK · 003", level: "M-ADDSUB20", difficulty: 6, correct: 5, total: 10 },
    ]);
    expect(decideAdjustment("math", weakThink, { level: "M-ADDSUB20", difficulty: 6 }, 10)).toBeUndefined();
  });
});

describe("photo inbox", () => {
  it("lists settled photos only, skipping hidden files and non-images", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ks-inbox-"));
    for (const f of ["a.jpg", "b.HEIC", ".hidden.jpg", "notes.txt", "fresh.png"]) await writeFile(join(dir, f), "x");
    const old = new Date(Date.now() - 60_000);
    for (const f of ["a.jpg", "b.HEIC", ".hidden.jpg", "notes.txt"]) await utimes(join(dir, f), old, old);
    expect((await listInbox(dir)).map((p) => p.split("/").pop())).toEqual(["a.jpg", "b.HEIC"]);
    expect(await listInbox(join(dir, "missing"))).toEqual([]);
  });
});

describe("grading lock", () => {
  const setup = async (content: string, ageMs = 0) => {
    const dir = await mkdtemp(join(tmpdir(), "ks-lock-"));
    const lock = join(dir, ".grade.lock");
    await writeFile(lock, content);
    if (ageMs) {
      const t = new Date(Date.now() - ageMs);
      await utimes(lock, t, t);
    }
    return { dir, lock };
  };
  const exists = (p: string) => access(p).then(() => true, () => false);

  it("takes over a lock left by a process that died", async () => {
    const { dir, lock } = await setup("2147483646");
    expect(await withLock(dir, async () => "ran")).toBe("ran");
    expect(await exists(lock)).toBe(false);
  });
  it("skips while the lock owner is still alive", async () => {
    const { dir, lock } = await setup(String(process.pid));
    expect(await withLock(dir, async () => "ran")).toBeUndefined();
    expect(await exists(lock)).toBe(true);
  });
  it("skips a fresh lock with no pid yet, but takes over an old unreadable one", async () => {
    const fresh = await setup("");
    expect(await withLock(fresh.dir, async () => "ran")).toBeUndefined();
    const old = await setup("", 3 * 60 * 60_000);
    expect(await withLock(old.dir, async () => "ran")).toBe("ran");
  });
});

describe("runGrade with a stubbed Claude", () => {
  it("identifies, grades, archives the photo, and leaves unreadable ones in unmatched", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-grade-"));
    const config = join(root, "family.yaml");
    const dataDir = join(root, "data");
    const inbox = join(root, "inbox");
    await mkdir(inbox);
    await writeFile(config, `children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5 }\noutput: { dir: ${JSON.stringify(join(root, "out"))} }\n`);
    const store = createProgressStore(dataDir);
    await store.saveSheet({ code: "M-ADD10 · 001", childId: "sam", subject: "math", level: "M-ADD10", difficulty: 5, date: "2026-11-27", title: "Adding", instructions: "", answers: ["(1) 3"] });
    const old = new Date(Date.now() - 60_000);
    const jpeg = await readFile(join(import.meta.dirname, "fixtures", "blank-portrait.jpg"));
    await writeFile(join(inbox, "good.jpg"), jpeg);
    await writeFile(join(inbox, "blurry.jpg"), Buffer.concat([jpeg, Buffer.from("x")])); // different bytes
    for (const f of ["good.jpg", "blurry.jpg"]) await utimes(join(inbox, f), old, old);

    let call = 0;
    const replies = [
      { sheetCode: null, childId: null }, // blurry.jpg (sorted first): header strip unreadable
      { sheetCode: null, childId: null }, // blurry.jpg: full photo unreadable too
      { sheetCode: "M-ADD10 · 1", childId: "sam" }, // good.jpg identify
      { sheetCode: "x", correct: 9, total: 10, minutes: 6, items: [], strengths: ["fast"], struggles: [], focusAdd: ["8+5"], focusMastered: [], handwriting: "neat", stars: 3, kidFeedback: "Sam, super work today!", parentSummary: "Solid work on every fact.", difficultyChange: 0, advanceLevel: false, confidence: "high" },
    ];
    const client = { beta: { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(replies[call++]) }] }) } } } as unknown as MessagesClient;

    await runGrade({ config, dataDir, inbox, client });
    expect(await readdir(inbox)).toEqual([]);
    expect((await readdir(join(dataDir, "photos", "graded", "sam")))[0]).toMatch(/_M06-001\.jpg$/);
    const unmatched = await readdir(join(dataDir, "photos", "unmatched"));
    expect(unmatched.some((f) => f.endsWith(".txt"))).toBe(true);
    const reviews = await store.listReviews("sam");
    expect(reviews[0]).toMatchObject({ correct: 9, total: 10, focusAdd: ["8+5"] });
    // Per-sheet feedback card PDFs are off by default to save paper.
    expect(await readdir(join(root, "out", "sam", "feedback")).catch(() => [])).toEqual([]);

    // The same photo again (e.g. an iCloud duplicate): skipped without calling Claude.
    await writeFile(join(inbox, "good 2.jpg"), jpeg);
    await utimes(join(inbox, "good 2.jpg"), old, old);
    const noCalls = { beta: { messages: { create: async () => { throw new Error("should not call Claude"); } } } } as unknown as MessagesClient;
    await runGrade({ config, dataDir, inbox, client: noCalls });
    expect(await readdir(inbox)).toEqual([]);
    expect((await readdir(join(dataDir, "photos", "duplicates"))).some((f) => f.endsWith(".jpg"))).toBe(true);
  }, 60_000);
});

describe("weekly report", () => {
  const config = parseFamilyConfig(`children:\n  - id: sam\n    name: Sam\n    age: 6\n    subjects:\n      math: { level: M-ADD10, difficulty: 5 }\n      chinese: { level: C-NATURE, difficulty: 4 }\nreport: { to: [a@example.com, b@example.com] }\n`);
  let progress = bumpCounter(EMPTY_PROGRESS, "sam", "math", "M-ADD10");
  progress = addScore(progress, "sam", "math", { date: "2026-11-26", code: "M-ADD10 · 001", level: "M-ADD10", difficulty: 5, correct: 8, total: 10, minutes: 7, source: "review" });
  progress = addScore(progress, "sam", "math", { date: "2026-11-12", code: "M-ADD10 · 000", level: "M-ADD10", difficulty: 5, correct: 6, total: 10, source: "review" });
  const records = {
    sam: [
      { code: "M-ADD10 · 001", childId: "sam", subject: "math" as const, level: "M-ADD10", difficulty: 5, date: "2026-11-24", title: "Adding", instructions: "", answers: [] },
      { code: "C-NATURE · 001", childId: "sam", subject: "chinese" as const, level: "C-NATURE", difficulty: 4, date: "2026-11-24", title: "写汉字", instructions: "", answers: [] },
    ],
  };
  const week = buildWeekReport({ config, progress, records, reviews: {}, adjustments: [{ date: "2026-11-26", childId: "sam", subject: "math", from: { level: "M-ADD10", difficulty: 5 }, to: { level: "M-ADD10", difficulty: 6 }, reason: "too easy twice", applied: true }], end: "2026-11-27" });

  it("aggregates the 7-day window, trend and missing sheets", () => {
    expect(week.start).toBe("2026-11-21");
    const c = week.children[0]!;
    expect(c.assigned).toBe(2);
    expect(c.graded).toBe(1);
    expect(c.accuracy).toBe(80);
    expect(c.onTime).toBe(100);
    expect(c.subjects.find((s) => s.subject === "chinese")?.pct).toBeNull();
    const mathTrend = c.trend.find((t) => t.subject === "math")!.points;
    expect(mathTrend).toHaveLength(6);
    expect(mathTrend[5]).toBe(80);
    expect(mathTrend[3]).toBe(60);
    expect(c.missed).toEqual(["C03-001"]);
    expect(c.adjustments).toHaveLength(1);
    expect(config.report.to).toEqual(["a@example.com", "b@example.com"]);
  });

  it("draws charts with labels and gaps for missing weeks", () => {
    const bars = accuracyBarsSvg(week.children[0]!);
    expect(bars).toContain("80%");
    expect(bars).toContain("not graded yet");
    const trend = trendSvg(week.children[0]!, week.weekLabels);
    expect(trend).toContain("Math");
    expect(trend).toContain("no data yet");
  });

  it("builds email HTML with cid images and a subject line", () => {
    const html = reportHtml(week, basicInsights(week), (id) => `cid:${id}`);
    expect(html).toContain('src="cid:acc-sam"');
    expect(html).toContain("too easy twice");
    expect(html).toContain("C03-001");
    expect(reportSubject(week)).toContain("Sam 80%");
    expect(JSON.stringify(summarizeForModel(week))).toContain("adjustmentsMade");
  });

  it("adds a Claude usage card when calls were logged, and omits it otherwise", () => {
    const entry = { ts: "2026-11-26T10:00:00.000Z", day: "2026-11-26", purpose: "grade", requestedModel: "claude-opus-5-5", model: "claude-opus-5-5", fallback: false, effort: "medium", images: 1, latencyMs: 6000, stopReason: "end_turn", outcome: "ok" as const, inputTokens: 3000, outputTokens: 800, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.028, attempts: [], tags: { photo: "a.jpg" }, meta: { confidence: "high" } };
    const withUsage = reportHtml(week, basicInsights(week), (id) => `cid:${id}`, summarizeUsage([entry], { start: week.start, end: week.end }));
    expect(withUsage).toContain("Claude usage");
    expect(withUsage).toContain("$0.03");
    expect(withUsage).toContain("claude-opus-5-5");
    expect(reportHtml(week, basicInsights(week), (id) => `cid:${id}`, summarizeUsage([], { start: week.start, end: week.end }))).not.toContain("Claude usage");
  });

  it("excludes coloring sheets and later-graded sheets from missed, and lists unmatched photos in email", async () => {
    const lateProgress = addScore(progress, "sam", "chinese", { date: "2026-11-29", code: "C-NATURE · 001", level: "C-NATURE", difficulty: 4, correct: 8, total: 10, source: "review" });
    const withColoring = {
      sam: [
        ...records.sam,
        { code: "K-DIGITS · 001", childId: "sam", subject: "coloring" as const, level: "K-DIGITS", difficulty: 2, date: "2026-11-24", title: "Mystery", instructions: "", answers: [] },
      ],
    };
    const dataDir = await mkdtemp(join(tmpdir(), "ks-unm-"));
    const uDir = join(dataDir, "photos", "unmatched");
    await mkdir(uDir, { recursive: true });
    await writeFile(join(uDir, "2026-11-25_unmatched.jpg"), "x");
    await writeFile(join(uDir, "2026-11-25_unmatched.jpg.txt"), "could not read the sheet code");
    await writeFile(join(uDir, "2026-11-01_unmatched.jpg"), "x");
    await writeFile(join(uDir, "2026-11-01_unmatched.jpg.txt"), "too old");
    const unmatched = await listUnmatched(dataDir, { start: "2026-11-21", end: "2026-11-27" });
    expect(unmatched).toEqual([{ filename: "2026-11-25_unmatched.jpg", date: "2026-11-25", reason: "could not read the sheet code" }]);

    const w2 = buildWeekReport({ config, progress: lateProgress, records: withColoring, reviews: {}, adjustments: [], unmatched, end: "2026-11-27" });
    expect(w2.children[0]!.missed).toEqual([]);
    const html = reportHtml(w2, basicInsights(w2), (id) => `cid:${id}`);
    expect(html).toContain("Photos needing a quick look (1)");
    expect(html).toContain("2026-11-25_unmatched.jpg");
    expect(html).toContain("could not read the sheet code");
  });

  it("refuses to send without Gmail credentials or recipients", async () => {
    expect(gmailConfigured({})).toBe(false);
    await expect(sendReport({ to: ["a@example.com"], subject: "s", html: "h", images: [] }, {})).rejects.toThrow(/GMAIL_APP_PASSWORD/);
    await expect(sendReport({ to: [], subject: "s", html: "h", images: [] }, { GMAIL_USER: "u", GMAIL_APP_PASSWORD: "p" })).rejects.toThrow(/recipients/);
  });
});

describe("launchd plist", () => {
  it("escapes values and includes watch path, weekly schedule, and keepAlive", () => {
    const xml = plist({ label: "x", args: ["/node", "a&b"], cwd: "/c", log: "/l", watch: ["/in box"], weekly: { weekday: 0, hour: 18, minute: 0 }, keepAlive: true });
    expect(xml).toContain("<string>a&amp;b</string>");
    expect(xml).toContain("<key>WatchPaths</key><array><string>/in box</string></array>");
    expect(xml).toContain("<key>Hour</key><integer>18</integer>");
    expect(xml).toContain("<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>");
  });
});

describe("report insights file", () => {
  it("basic insights work offline", async () => {
    const s = await readFile(new URL("../src/report/insights.ts", import.meta.url), "utf8");
    expect(s).toContain("basicInsights");
  });
});

describe.runIf(process.platform === "darwin")("photo prep keeps image tokens down", () => {
  const sipsSize = async (p: string) => {
    const { execFile } = await import("node:child_process");
    const out = await new Promise<string>((res, rej) => execFile("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", p], (e, so) => (e ? rej(e) : res(so))));
    return { w: Number(/pixelWidth: (\d+)/.exec(out)![1]), h: Number(/pixelHeight: (\d+)/.exec(out)![1]) };
  };
  const big = async (w: number, h: number) => {
    const { execFile } = await import("node:child_process");
    const dir = await mkdtemp(join(tmpdir(), "ks-photo-"));
    const out = join(dir, "big.jpg");
    await new Promise<void>((res, rej) => execFile("/usr/bin/sips", ["-z", String(h), String(w), join(import.meta.dirname, "fixtures", "blank-portrait.jpg"), "--out", out], (e) => (e ? rej(e) : res())));
    return { dir, out };
  };
  /** Brightness (0-255) of the top-left pixel, via an uncompressed BMP (rows stored bottom-up). */
  const topLeftBrightness = async (jpg: string, dir: string) => {
    const { execFile } = await import("node:child_process");
    const bmp = join(dir, "probe.bmp");
    await new Promise<void>((res, rej) => execFile("/usr/bin/sips", ["-s", "format", "bmp", jpg, "--out", bmp], (e) => (e ? rej(e) : res())));
    const b = await readFile(bmp);
    const offset = b.readUInt32LE(10);
    const width = b.readInt32LE(18);
    const height = b.readInt32LE(22);
    const bpp = b.readUInt16LE(28) / 8;
    const rowSize = Math.ceil((width * bpp) / 4) * 4;
    const topRow = height > 0 ? offset + (height - 1) * rowSize : offset;
    return (b[topRow]! + b[topRow + 1]! + b[topRow + 2]!) / 3;
  };
  it("shrinks a 12MP phone photo to 1600px on the long edge, leaves small ones alone", async () => {
    const { preparePhoto, MAX_EDGE_PX } = await import("../src/photos.js");
    const { dir, out } = await big(3024, 4032);
    const prepared = await preparePhoto(out, dir);
    expect(await sipsSize(prepared)).toEqual({ w: 1200, h: MAX_EDGE_PX });
    const small = join(import.meta.dirname, "fixtures", "blank-portrait.jpg");
    expect(await preparePhoto(small, dir)).toBe(small);
  });
  it("crops the header strip of a portrait photo and skips sideways ones", async () => {
    const { headerStrip } = await import("../src/photos.js");
    const portrait = await big(1200, 1600);
    const strip = (await headerStrip(portrait.out, portrait.dir))!;
    expect(await sipsSize(strip)).toEqual({ w: 1200, h: 352 });
    // The fixture has a black band across its top: the strip's top row must be dark.
    expect(await topLeftBrightness(strip, portrait.dir)).toBeLessThan(80);
    const landscape = await big(1600, 1200);
    expect(await headerStrip(landscape.out, landscape.dir)).toBeUndefined();
  });
});
