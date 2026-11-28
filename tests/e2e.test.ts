import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runGenerate } from "../src/commands/generate.js";
import { runFeedbackImport } from "../src/commands/review.js";
import { runSet } from "../src/commands/manage.js";
import { createProgressStore, subjectProgress } from "../src/progress/store.js";

/** Full flow with real Chromium: generate PDFs → import a photo review → next sheets adapt. */
describe("e2e: generate → review → adapt", () => {
  it("produces PDFs, saves answer keys, and folds review focus into the next packet", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-e2e-"));
    const config = join(root, "family.yaml");
    const dataDir = join(root, "data");
    await writeFile(
      config,
      `children:
  - id: sam
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: kumon }
output: { dir: ${JSON.stringify(join(root, "out"))} }
ai: { text: false, images: false }
`,
    );

    await runGenerate({ config, dataDir, days: 1, start: "2026-12-01" });
    const files = await readdir(join(root, "out", "sam"));
    expect(files).toEqual(expect.arrayContaining(["2026-12-01.pdf", "2026-12-01-answers.pdf"]));
    const pdf = await readFile(join(root, "out", "sam", "2026-12-01.pdf"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

    const review = {
      sheetCode: "M-ADD10 · 001",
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
    };
    const reviewPath = join(root, "review.json");
    await writeFile(reviewPath, JSON.stringify(review));
    await runFeedbackImport("sam", reviewPath, { config, dataDir, apply: true });

    expect(await readFile(config, "utf8")).toMatch(/difficulty: 4/);
    const progress = await createProgressStore(dataDir).load();
    expect(subjectProgress(progress, "sam", "math").focus).toEqual(["7+3", "6+4"]);
    expect(await readdir(join(root, "out", "sam", "feedback"))).toHaveLength(1);

    await runSet(config, "sam", "math", { style: "rsm" });
    await runSet(config, "sam", "math", { style: "kumon" });
    await runGenerate({ config, dataDir, days: 1, start: "2026-12-02", html: true });
    const html = await readFile(join(root, "out", "sam", "2026-12-02.html"), "utf8");
    expect(html).toContain("M-ADD10 · 002");
    expect(html).toMatch(/<span>7<\/span> \+ <span>3<\/span>/);
  }, 120_000);
});
