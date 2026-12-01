import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { recordReview } from "../src/grading.js";
import { createProgressStore, subjectProgress } from "../src/progress/store.js";
import { createWebHandler, safeSubpath } from "../src/web/server.js";

describe("local web UI (kidsheets serve)", () => {
  it("blocks path traversal in safeSubpath", () => {
    expect(safeSubpath("/tmp/photos/graded", ["sam", "a.jpg"])).toBe("/tmp/photos/graded/sam/a.jpg");
    expect(safeSubpath("/tmp/photos/graded", ["..", "secret.txt"])).toBeUndefined();
    expect(safeSubpath("/tmp/photos/graded", ["sam", "..", "..", "etc", "passwd"])).toBeUndefined();
  });

  it("handles dashboard, state, photos, sheet preview, grade-fix, subject edits, unmatched grading, and prune", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-web-"));
    const configPath = join(root, "family.yaml");
    const dataDir = join(root, "data");
    await writeFile(
      configPath,
      `# keep comment
children:
  - id: sam
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: kumon }
output: { dir: ${JSON.stringify(join(root, "out"))} }
`,
    );

    const store = createProgressStore(dataDir);
    const rec1 = {
      code: "M-ADD10 · 001",
      childId: "sam",
      subject: "math" as const,
      level: "M-ADD10",
      difficulty: 5,
      date: "2026-11-28",
      title: "Adding within 10",
      instructions: "Write each answer.",
      answers: ["(1) 7", "(2) 9"],
      scoreTotal: 2,
    };
    const rec2 = { ...rec1, code: "M-ADD10 · 002", date: "2026-11-29" };
    await store.saveSheet(rec1);
    await store.saveSheet(rec2);

    await recordReview(
      store,
      rec1,
      {
        sheetCode: rec1.code,
        correct: 1,
        total: 2,
        minutes: 5,
        items: [
          { item: "(1) 3+4", childAnswer: "7", correct: true, note: "" },
          { item: "(2) 4+5", childAnswer: "9", correct: false, note: "looked like 4" },
        ],
        strengths: ["fast"],
        struggles: ["4+5"],
        focusAdd: ["4+5"],
        focusMastered: [],
        handwriting: "clear",
        stars: 2,
        kidFeedback: "Sam, nice try on every problem!",
        parentSummary: "Missed one item.",
        difficultyChange: 0,
        advanceLevel: false,
        confidence: "medium",
      },
      "2026-11-28",
    );

    const jpeg = await readFile(join(import.meta.dirname, "fixtures", "blank-portrait.jpg"));
    await mkdir(join(dataDir, "photos", "graded", "sam"), { recursive: true });
    await writeFile(join(dataDir, "photos", "graded", "sam", "2026-11-28_M06-001.jpg"), jpeg);
    await mkdir(join(dataDir, "photos", "unmatched"), { recursive: true });
    await writeFile(join(dataDir, "photos", "unmatched", "2026-11-29_unmatched.jpg"), jpeg);
    await writeFile(join(dataDir, "photos", "unmatched", "2026-11-29_unmatched.jpg.txt"), "header blurry");
    await writeFile(join(dataDir, "photos", "unmatched", "2026-11-29_dismissme.jpg"), jpeg);

    const stubClient = {
      beta: {
        messages: {
          create: async () => ({
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  sheetCode: "M-ADD10 · 002",
                  correct: 2,
                  total: 2,
                  minutes: 4,
                  items: [
                    { item: "(1) 3+4", childAnswer: "7", correct: true, note: "" },
                    { item: "(2) 4+5", childAnswer: "9", correct: true, note: "" },
                  ],
                  strengths: ["neat"],
                  struggles: [],
                  focusAdd: [],
                  focusMastered: ["4+5"],
                  handwriting: "neat",
                  stars: 3,
                  kidFeedback: "Sam, awesome job getting every single one right!",
                  parentSummary: "All correct and fast.",
                  difficultyChange: 0,
                  advanceLevel: false,
                  confidence: "high",
                }),
              },
            ],
          }),
        },
      },
    } as unknown as MessagesClient;

    const handle = createWebHandler({ configPath, dataDir, client: stubClient });
    const get = (url: string) => handle({ method: "GET", url });
    const post = (url: string, body: unknown) => handle({ method: "POST", url, body });

    // 1. HTML shell
    const home = await get("/");
    expect(home.status).toBe(200);
    expect(String(home.body)).toContain("kidsheets");

    // 2. State JSON
    const stateRes = await get("/api/state");
    expect(stateRes.status).toBe(200);
    const state = JSON.parse(String(stateRes.body)) as {
      reviews: { binderNo: string; photoUrl: string; correct: number }[];
      unmatched: { filename: string; reason: string }[];
    };
    expect(state.reviews[0]).toMatchObject({ binderNo: "M06-001", correct: 1, photoUrl: "/api/photo/graded/sam/2026-11-28_M06-001.jpg" });
    expect(state.unmatched).toHaveLength(2);

    // 3. Photo serving + path traversal rejection
    const photoRes = await get(state.reviews[0]!.photoUrl);
    expect(photoRes.status).toBe(200);
    expect(photoRes.headers["Content-Type"]).toBe("image/jpeg");
    expect(Buffer.isBuffer(photoRes.body)).toBe(true);
    const badPhoto = await get("/api/photo/graded/..%2F..%2Fprogress.json");
    expect(badPhoto.status).toBe(400);

    // 4. Sheet preview does not bump counters
    const prevRes = await get("/api/preview?child=sam&subject=math");
    expect(prevRes.status).toBe(200);
    expect(String(prevRes.body)).toContain("sheet M-ADD10 · 001 · kid:sam");
    expect(subjectProgress(await store.load(), "sam", "math").counters["M-ADD10"]).toBeUndefined();

    // 5. Grade-fix via API updates score + logs correction
    const fixRes = await post("/api/grade-fix", { childId: "sam", code: "M-ADD10 · 001", right: [2], note: "9 looked like 4" });
    expect(fixRes.status).toBe(200);
    expect((await store.listReviews("sam")).find((r) => r.code === "M-ADD10 · 001")?.correct).toBe(2);

    // 6. Focus drop + subject config edit (preserving YAML comments)
    expect((await post("/api/focus/drop", { childId: "sam", subject: "math", token: "4+5" })).status).toBe(200);
    expect(subjectProgress(await store.load(), "sam", "math").focus).toEqual([]);

    expect((await post("/api/subject", { childId: "sam", subject: "math", difficulty: 7, style: "mixed" })).status).toBe(200);
    const updatedYaml = await readFile(configPath, "utf8");
    expect(updatedYaml).toContain("# keep comment");
    expect(updatedYaml).toContain("difficulty: 7");

    // 7. Unmatched dismiss + unmatched grade
    expect((await post("/api/unmatched/dismiss", { filename: "2026-11-29_dismissme.jpg" })).status).toBe(200);
    const gradeUnm = await post("/api/unmatched/grade", { filename: "2026-11-29_unmatched.jpg", childId: "sam", sheetCode: "M-ADD10 · 002" });
    expect(gradeUnm.status).toBe(200);
    expect(JSON.parse(String(gradeUnm.body))).toMatchObject({ ok: true, binderNo: "M06-002", correct: 2, total: 2 });
    expect(await readdir(join(dataDir, "photos", "unmatched"))).toEqual([]);

    // 8. Prune dry-run via API + 404 route
    const pruneRes = await post("/api/prune", { days: 0, dryRun: true });
    expect(pruneRes.status).toBe(200);
    expect((JSON.parse(String(pruneRes.body)) as { files: number }).files).toBeGreaterThanOrEqual(1);
    expect((await get("/api/does-not-exist")).status).toBe(404);
  });
});
