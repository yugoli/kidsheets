import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { runServe } from "../src/commands/serve.js";
import { recordReview } from "../src/grading.js";
import { createProgressStore, subjectProgress } from "../src/progress/store.js";
import { isLoopbackHost, verifyPasscode, verifySessionToken } from "../src/web/auth.js";
import { createWebHandler, listPdfs, safeSubpath } from "../src/web/server.js";
import { renderWebUi } from "../src/web/ui.js";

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

  it("enforces passcode login, blocks unsafe 0.0.0.0 without passcode, and supports upload + PDF generation", async () => {
    const root = await mkdtemp(join(tmpdir(), "ks-web-t2-"));
    const configPath = join(root, "family.yaml");
    const dataDir = join(root, "data");
    const inboxDir = join(root, "inbox");
    await writeFile(
      configPath,
      `children:
  - id: sam
    name: Sam
    age: 6
    subjects:
      math: { level: M-ADD10, difficulty: 5, style: kumon }
output: { dir: ${JSON.stringify(join(root, "out"))}, answerKeys: false }
review: { inbox: ${JSON.stringify(inboxDir)} }
ai: { text: false, images: false }
`,
    );

    // Guardrail: refuses LAN bind without STUDIO_PASSCODE
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("0.0.0.0")).toBe(false);
    expect(verifyPasscode("secret", "secret")).toBe(true);
    expect(verifyPasscode("wrong", "secret")).toBe(false);
    expect(verifySessionToken("bad", "secret")).toBe(false);
    await expect(runServe({ config: configPath, dataDir, port: 3456, host: "0.0.0.0", passcode: "" })).rejects.toThrow(/STUDIO_PASSCODE/);

    let claudeCalls = 0;
    const replies = [
      { sheetCode: "M-ADD10 · 001", childId: "sam" }, // identify uploaded sheet (header strip)
      {
        sheetCode: "M-ADD10 · 001",
        correct: 9,
        total: 10,
        minutes: 6,
        items: [],
        strengths: ["fast"],
        struggles: [],
        focusAdd: ["7+2"],
        focusMastered: [],
        handwriting: "neat",
        stars: 3,
        kidFeedback: "Sam, super effort today!",
        parentSummary: "Strong addition work.",
        difficultyChange: 0,
        advanceLevel: false,
        confidence: "high",
      },
    ];
    const stubClient = {
      beta: { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(replies[claudeCalls++]) }] }) } },
    } as unknown as MessagesClient;

    const handle = createWebHandler({ configPath, dataDir, passcode: "family-pin", client: stubClient });

    // Unauthenticated requests are blocked (except /health and /login)
    expect((await handle({ method: "GET", url: "/health" })).status).toBe(200);
    expect((await handle({ method: "GET", url: "/" })).status).toBe(302);
    expect((await handle({ method: "GET", url: "/login" })).status).toBe(200);
    expect((await handle({ method: "GET", url: "/api/state" })).status).toBe(401);

    // Wrong passcode rejected, right passcode issues HttpOnly cookie
    expect((await handle({ method: "POST", url: "/api/login", body: { passcode: "nope" } })).status).toBe(401);
    const login = await handle({ method: "POST", url: "/api/login", body: { passcode: "family-pin" } });
    expect(login.status).toBe(200);
    const cookie = login.headers["Set-Cookie"]!.split(";")[0]!;
    expect(cookie).toMatch(/^ks_session=/);

    const authedGet = (url: string) => handle({ method: "GET", url, cookies: cookie });
    const authedPost = (url: string, body: unknown) => handle({ method: "POST", url, body, cookies: cookie });

    expect((await authedGet("/api/state")).status).toBe(200);

    // Generate PDF via API & download it
    const genRes = await authedPost("/api/generate", { childId: "sam", days: 1, start: "2026-12-01" });
    expect(genRes.status).toBe(200);
    const genBody = JSON.parse(String(genRes.body)) as { filename: string; pdfUrl: string; sheets: number };
    expect(genBody.filename).toBe("2026-12-01.pdf");
    expect(genBody.sheets).toBe(1);
    const pdfRes = await authedGet(genBody.pdfUrl);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["Content-Type"]).toBe("application/pdf");
    expect((pdfRes.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await authedGet("/api/pdf/sam/..%2Fsecret.pdf")).status).toBe(400);

    // State lists generated PDF for easy phone AirPrint
    const state = JSON.parse(String((await authedGet("/api/state")).body)) as { authEnabled: boolean; children: { pdfs: { filename: string }[] }[] };
    expect(state.authEnabled).toBe(true);
    expect(state.children[0]!.pdfs.map((p) => p.filename)).toContain("2026-12-01.pdf");

    // Upload phone photo: grades immediately, then duplicate is skipped with 0 extra Claude calls
    const jpegB64 = (await readFile(join(import.meta.dirname, "fixtures", "blank-portrait.jpg"))).toString("base64");
    const up1 = await authedPost("/api/upload", { filename: "IMG_001.jpg", dataBase64: `data:image/jpeg;base64,${jpegB64}`, gradeNow: true });
    expect(up1.status).toBe(200);
    expect(JSON.parse(String(up1.body))).toMatchObject({ status: "graded", binderNo: "M06-001", correct: 9, total: 10 });
    const callsAfterFirst = claudeCalls;
    const upDup = await authedPost("/api/upload", { filename: "IMG_001.jpg", dataBase64: jpegB64, gradeNow: true });
    expect(JSON.parse(String(upDup.body))).toMatchObject({ status: "duplicate", code: "M-ADD10 · 001" });
    expect(claudeCalls).toBe(callsAfterFirst);

    // Queue-only upload drops file in review.inbox
    const upQueue = await authedPost("/api/upload", { filename: "later.jpg", dataBase64: jpegB64, gradeNow: false });
    expect(JSON.parse(String(upQueue.body)).status).toBe("queued");
    expect((await readdir(inboxDir)).length).toBe(1);

    // Concurrent writes serialize cleanly under the write lock
    const [rA, rB] = await Promise.all([
      authedPost("/api/subject", { childId: "sam", subject: "math", difficulty: 6 }),
      authedPost("/api/focus/drop", { childId: "sam", subject: "math", token: "7+2" }),
    ]);
    expect(rA.status).toBe(200);
    expect(rB.status).toBe(200);

    // Logout clears cookie
    const logout = await authedPost("/api/logout", {});
    expect(logout.headers["Set-Cookie"]).toContain("Max-Age=0");
  }, 30_000);
});

describe("upload picker", () => {
  it("lets phones choose between camera and photo library (no forced capture)", () => {
    const input = /<input[^>]*id="upload-input"[^>]*>/.exec(renderWebUi())?.[0] ?? "";
    expect(input).toContain('accept="image/*"');
    expect(input).toContain("multiple");
    expect(input).not.toContain("capture");
  });
});

describe("review detail on phones", () => {
  it("scrolls the stacked detail card into view after tapping a sheet, using the CSS breakpoint", () => {
    const html = renderWebUi();
    const bp = /@media \(max-width: (\d+)px\) \{ \.split \{ grid-template-columns: 1fr; \} \}/.exec(html)?.[1];
    expect(bp).toBeDefined();
    expect(html).toContain(`const NARROW_QUERY = "(max-width: ${bp}px)";`);
    expect(html).toMatch(/renderReviews\(\); revealDetailOnNarrow\(\);/);
  });
});

describe("listPdfs", () => {
  it("lists every generated PDF for a child, newest first, worksheets before their answer keys", async () => {
    const out = await mkdtemp(join(tmpdir(), "ks-pdfs-"));
    await mkdir(join(out, "sam"), { recursive: true });
    const names = ["2026-11-27.pdf", "2026-11-27-answers.pdf", "2026-11-28.pdf", "2026-11-29.pdf", "2026-12-01.pdf", "2026-12-01_math.pdf", "2026-12-02.pdf", "2026-12-03.pdf", "2026-12-09.pdf", "binder-setup.pdf", "2026-12-09.html", ".hidden.pdf"];
    await Promise.all(names.map((n) => writeFile(join(out, "sam", n), "%PDF-")));
    const pdfs = await listPdfs(out, "sam");
    expect(pdfs.map((p) => p.filename)).toEqual([
      "2026-12-09.pdf",
      "2026-12-03.pdf",
      "2026-12-02.pdf",
      "2026-12-01.pdf",
      "2026-12-01_math.pdf",
      "2026-11-29.pdf",
      "2026-11-28.pdf",
      "2026-11-27.pdf",
      "2026-11-27-answers.pdf",
      "binder-setup.pdf",
    ]);
    expect(pdfs[0]!.url).toBe("/api/pdf/sam/2026-12-09.pdf");
  });

  it("returns an empty list when the child has no output folder yet", async () => {
    const out = await mkdtemp(join(tmpdir(), "ks-pdfs-"));
    expect(await listPdfs(out, "nobody")).toEqual([]);
  });
});
