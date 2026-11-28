import { loadFamilyConfig } from "../core/config.js";
import { log } from "../core/log.js";
import { binderNumber } from "../curriculum/binder.js";
import { addScore, createProgressStore, updateFocus, type SavedReview } from "../progress/store.js";
import { appendCorrection, applyFix, parseItemList } from "../review/fix.js";
import { normalizeCode } from "../review/review.js";
import { loadUsage } from "../usage/log.js";
import { usageLogPath } from "./usage.js";

export interface GradeFixOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly score?: string;
  readonly right?: string;
  readonly wrong?: string;
  readonly dropFocus?: string;
  readonly note?: string;
}

/** Find a graded sheet by its sheet code ("M-ADD10 · 3") or the binder number on its tab ("M06-003"). */
function findReview(reviews: readonly SavedReview[], codeOrBinder: string): SavedReview | undefined {
  const code = normalizeCode(codeOrBinder);
  const binder = codeOrBinder.trim().toUpperCase();
  return reviews.find((r) => r.code === code || binderNumber(r.subject, r.code) === binder);
}

function printItems(r: SavedReview): void {
  log.info(`${binderNumber(r.subject, r.code)} (${r.code}) graded ${r.gradedAt}: ${r.correct}/${r.total}${r.confidence ? `, grader confidence ${r.confidence}` : ""}`);
  if (!r.items?.length) {
    log.info("  (item-by-item marks weren't saved for this sheet — use --score, or --right/--wrong with item numbers from the paper)");
    return;
  }
  r.items.forEach((it, i) => log.info(`  ${String(i + 1).padStart(2)}. ${it.correct ? "✓" : "✗"} ${it.item}  — wrote "${it.childAnswer}"${it.note ? ` (${it.note})` : ""}`));
}

async function graderModel(dataDir: string, childId: string, code: string): Promise<string | undefined> {
  const calls = await loadUsage(usageLogPath(dataDir));
  return calls.filter((e) => e.purpose === "grade" && e.outcome === "ok" && e.tags.sheetCode === code && e.tags.childId === childId).at(-1)?.model ?? undefined;
}

/**
 * Correct Claude's grade for one sheet. Updates the score that drives auto-adjustment, the saved review,
 * optionally the practice (focus) list, and logs the correction so `usage` can report grader accuracy.
 */
export async function runGradeFix(childId: string, codeOrBinder: string, opts: GradeFixOptions): Promise<void> {
  const config = await loadFamilyConfig(opts.config);
  const child = config.children.find((c) => c.id === childId);
  if (!child) throw new Error(`No child "${childId}" in ${opts.config} (have: ${config.children.map((c) => c.id).join(", ")})`);
  const store = createProgressStore(opts.dataDir);
  const review = findReview(await store.listReviews(childId), codeOrBinder);
  if (!review) throw new Error(`No graded sheet "${codeOrBinder}" for ${childId}. Use the binder number on the sheet's tab (e.g. M06-003) or its sheet code.`);

  const right = parseItemList(opts.right);
  const wrong = parseItemList(opts.wrong);
  const drop = (opts.dropFocus ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!opts.score && !right.length && !wrong.length && !drop.length) {
    printItems(review);
    log.info('Fix with e.g. --right 2,3  --wrong 5  --score 18/20  --drop-focus "7+5"');
    return;
  }

  const fixed = opts.score || right.length || wrong.length ? applyFix(review, { score: opts.score, right, wrong }) : undefined;
  let progress = await store.load();
  if (fixed) {
    const old = progress.children[childId]?.[review.subject]?.scores.find((s) => s.code === review.code);
    if (old) progress = addScore(progress, childId, review.subject, { ...old, correct: fixed.after.correct, total: fixed.after.total, corrected: true });
    else log.warn(`No score entry for ${review.code} in progress — only the review was corrected`);
  }
  if (drop.length) progress = updateFocus(progress, childId, review.subject, [], drop);
  await store.save(progress);

  if (fixed) {
    await store.saveReview(fixed.review);
    const now = new Date();
    await appendCorrection(opts.dataDir, {
      ts: now.toISOString(),
      day: new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10),
      childId,
      code: review.code,
      subject: review.subject,
      gradedAt: review.gradedAt,
      before: fixed.before,
      after: fixed.after,
      flipped: [...fixed.flipped],
      graderConfidence: review.confidence,
      graderModel: await graderModel(opts.dataDir, childId, review.code),
      note: opts.note,
    });
    log.info(`✔ ${child.name} ${binderNumber(review.subject, review.code)}: ${fixed.before.correct}/${fixed.before.total} → ${fixed.after.correct}/${fixed.after.total}${fixed.flipped.length ? `  (${fixed.flipped.join("; ")})` : ""}`);
    log.info("  Future difficulty decisions use the corrected score; changes already made are not undone.");
  }
  if (drop.length) log.info(`  Removed from practice list: ${drop.join(", ")}`);
}
