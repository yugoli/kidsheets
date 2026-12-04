import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runGenerate, today } from "../src/commands/generate.js";
import { runFeedbackImport } from "../src/commands/review.js";
import { runSet } from "../src/commands/manage.js";
import { runReport } from "../src/commands/report.js";
import { createProgressStore, subjectProgress } from "../src/progress/store.js";

const weakReview = (sheetCode: string) => ({
  sheetCode,
  correct: 5,
  total: 10,
  minutes: null,
  items: [],
  strengths: ["tried every one"],
  struggles: ["make-10 facts"],
  focusAdd: ["7+3", "6+4"],
  focusMastered: [],
  handwriting: "ok",
  stars: 2,
  kidFeedback: "Sam, great effort! Let's practice making 10.",
  parentSummary: "Struggles with pairs that make 10.",
  difficultyChange: -1,
  advanceLevel: false,
  confidence: "high",
});

/** Full flow with real Chromium: generate → grade → focus + steady auto-adjust → weekly report. */
describe("e2e: generate → review → adapt → report", () => {
  it("adapts after enough evidence and reports it", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-e2e-"));
    const config = join(root, "family.yaml");
    const dataDir = join(root, "data");
    const out = join(root, "out");
    await writeFile(
      config,
      `children:
  - id: sam
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: kumon }
output: { dir: ${JSON.stringify(out)}, answerKeys: false }
ai: { text: false, images: false }
`,
    );

    await runGenerate({ config, dataDir, days: 1, start: "2026-12-01" });
    expect(await readdir(join(out, "sam"))).toEqual(["2026-12-01.pdf"]);
    expect((await readFile(join(out, "sam", "2026-12-01.pdf"))).subarray(0, 5).toString()).toBe("%PDF-");

    const r1 = join(root, "r1.json");
    await writeFile(r1, JSON.stringify(weakReview("M-ADD10 · 001")));
    await runFeedbackImport("sam", r1, { config, dataDir, apply: true });
    expect(await readFile(config, "utf8")).toMatch(/difficulty: 5/); // one weak sheet: no change yet
    const store = createProgressStore(dataDir);
    expect(subjectProgress(await store.load(), "sam", "math").focus).toEqual(["7+3", "6+4"]);

    await runSet(config, "sam", "math", { style: "rsm" });
    await runSet(config, "sam", "math", { style: "kumon" });
    await runGenerate({ config, dataDir, days: 1, start: "2026-12-02", html: true });
    const html = await readFile(join(out, "sam", "2026-12-02.html"), "utf8");
    expect(html).toContain("M-ADD10 · 002");
    expect(html).toMatch(/<span>7<\/span> \+ <span>3<\/span>/); // missed facts come back

    const r2 = join(root, "r2.json");
    await writeFile(r2, JSON.stringify(weakReview("M-ADD10 · 002")));
    await runFeedbackImport("sam", r2, { config, dataDir, apply: true });
    expect(await readFile(config, "utf8")).toMatch(/difficulty: 4/); // second weak sheet: easier
    const adjustments = await store.loadAdjustments();
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]).toMatchObject({ childId: "sam", subject: "math", applied: true, to: { difficulty: 4 } });

    const reportEnd = today();
    await runReport({ config, dataDir, end: reportEnd });
    const report = await readFile(join(out, "reports", `${reportEnd}.html`), "utf8");
    expect(report).toContain("Weekly learning report");
    expect(report).toContain("data:image/png;base64,");
    expect(report).toMatch(/M-ADD10 d5 → <b>M-ADD10 d4<\/b>/);
    expect((await readFile(join(out, "reports", `${reportEnd}.pdf`))).subarray(0, 5).toString()).toBe("%PDF-");
  }, 180_000);
});
