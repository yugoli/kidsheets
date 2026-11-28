import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { MessagesClient, UserPart } from "../ai/claude.js";
import { collectUsage } from "../usage/log.js";
import { callsLine } from "../usage/summary.js";
import { claudeClientOrUndefined } from "../ai/services.js";
import { loadFamilyConfig } from "../core/config.js";
import { log } from "../core/log.js";
import type { Child } from "../core/schema.js";
import { createProgressStore, type SheetRecord } from "../progress/store.js";
import { feedbackCard } from "../review/apply.js";
import { autoAdjust, recordReview } from "../grading.js";
import { gradeSheet, identifyPhoto, loadPhoto, normalizeCode, ReviewResult } from "../review/review.js";
import { preparePhoto } from "../photos.js";
import { htmlDocument } from "../render/layout.js";
import { createPdfRenderer } from "../render/pdf.js";
import { html } from "../core/html.js";
import { today } from "./generate.js";

export interface ReviewOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly sheet?: string;
  readonly apply?: boolean;
}

async function findChild(configPath: string, childId: string): Promise<{ child: Child; outDir: string; paper: "letter" | "a4"; printer: "bw" | "color" }> {
  const config = await loadFamilyConfig(configPath);
  const child = config.children.find((c) => c.id === childId);
  if (!child) throw new Error(`No child "${childId}". Known: ${config.children.map((c) => c.id).join(", ")}`);
  return { child, outDir: config.output.dir, paper: config.output.paper, printer: config.output.printer };
}

/** Shared tail for CLI review and chat import: save score + focus, print, optional config change, feedback card. */
async function finish(opts: ReviewOptions, child: Child, outDir: string, paper: "letter" | "a4", printer: "bw" | "color", record: SheetRecord, review: ReviewResult): Promise<void> {
  const store = createProgressStore(opts.dataDir);
  await recordReview(store, record, review, today());

  log.info(`\n${record.code} — ${record.title}: ${review.correct}/${review.total} ${"⭐".repeat(review.stars)}`);
  review.items.filter((i) => !i.correct).forEach((i) => log.info(`  ✗ ${i.item}: wrote "${i.childAnswer}" — ${i.note}`));
  log.info(`  Kid: ${review.kidFeedback}`);
  log.info(`  Parent: ${review.parentSummary}`);
  if (review.focusAdd.length) log.info(`  Next sheets will re-practice: ${review.focusAdd.join(", ")}`);

  const config = await loadFamilyConfig(opts.config);
  const apply = opts.apply ?? config.review.autoApply;
  const changes = await autoAdjust({ configPath: opts.config, store, child, subjects: [record.subject], apply, date: today() });
  changes.forEach((c) =>
    log.info(`  ${c.applied ? "⚙ Adjusted" : "💡 Suggested"}: ${c.from.level} d${c.from.difficulty} → ${c.to.level} d${c.to.difficulty} (${c.reason})`),
  );

  const renderer = await createPdfRenderer();
  try {
    const path = join(outDir, child.id, "feedback", `${today()}_${record.code.replace(/[^A-Za-z0-9-]+/g, "_")}.pdf`);
    const doc = htmlDocument("Feedback", html`<section class="sheet">${feedbackCard({ id: child.id, name: child.name, age: child.age }, record, review)}</section>`, paper, printer);
    await renderer.render(doc, path, paper);
    log.info(`  → feedback card: ${path}`);
  } finally {
    await renderer.close();
  }
}

async function recordFor(dataDir: string, childId: string, code: string): Promise<SheetRecord> {
  const record = await createProgressStore(dataDir).findSheet(childId, normalizeCode(code));
  if (!record) throw new Error(`No saved answer key for ${childId} sheet "${code}". Was it generated with kidsheets? Pass --sheet "<CODE>" if the photo is hard to read.`);
  return record;
}

export async function runReview(childId: string, photoPaths: readonly string[], opts: ReviewOptions): Promise<void> {
  const client = claudeClientOrUndefined();
  if (!client) {
    throw new Error("Photo review needs ANTHROPIC_API_KEY in .env. Alternative: share the photos with Claude Code in chat, then run `kidsheets feedback import`.");
  }
  const { child, outDir, paper, printer } = await findChild(opts.config, childId);
  const workDir = join(opts.dataDir, ".tmp");
  const prepared = await Promise.all(photoPaths.map((p) => preparePhoto(p, workDir)));
  const photos = await Promise.all(prepared.map(loadPhoto));
  const tags = { job: "review", photo: photoPaths.map((p) => basename(p)).join("+"), childId };
  const review = await collectUsage(tags, () => identifyAndGrade(client, child, photos, prepared[0]!, workDir, opts), (calls) => calls.length && log.info(`  ${callsLine(calls)}`));
  await finish(opts, child, outDir, paper, printer, review.record, review.result);
}

async function identifyAndGrade(client: MessagesClient, child: { id: string; name: string; age: number }, photos: readonly UserPart[], firstPath: string, workDir: string, opts: ReviewOptions) {
  const childId = child.id;
  let code = opts.sheet;
  if (!code) {
    const id = await identifyPhoto(client, firstPath, workDir);
    if (!id.sheetCode) throw new Error('Could not read the sheet code from the photo. Pass --sheet "M-ADD10 · 012".');
    if (id.childId && id.childId !== childId) log.warn(`Photo header says kid:${id.childId}, reviewing as ${childId}`);
    code = id.sheetCode;
  }
  const record = await recordFor(opts.dataDir, childId, code);
  log.info(`Grading ${record.code} (${record.title}) for ${child.name}…`);
  const result = await gradeSheet(client, { photos, record, childName: child.name, age: child.age });
  return { record, result };
}

/** Import a review JSON produced elsewhere (e.g. by Claude Code reading photos in chat). */
export async function runFeedbackImport(childId: string, jsonPath: string, opts: ReviewOptions): Promise<void> {
  const { child, outDir, paper, printer } = await findChild(opts.config, childId);
  let data: unknown;
  try {
    data = JSON.parse(await readFile(jsonPath, "utf8"));
  } catch (error) {
    throw new Error(`Could not read review JSON ${jsonPath}: ${(error as Error).message}`);
  }
  const parsed = ReviewResult.safeParse(data);
  if (!parsed.success) throw new Error(`Review JSON is invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const record = await recordFor(opts.dataDir, childId, opts.sheet ?? parsed.data.sheetCode);
  await finish(opts, child, outDir, paper, printer, record, { ...parsed.data, sheetCode: record.code });
}
