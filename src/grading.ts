import { editSubjectFile } from "./core/config-edit.js";
import type { Child, SubjectId } from "./core/schema.js";
import { getLevel } from "./curriculum/ladders.js";
import { bumpEpoch, subjectProgress, type Adjustment, type ProgressStore, type SheetRecord } from "./progress/store.js";
import { decideAdjustment } from "./review/adjust.js";
import { applyReview } from "./review/apply.js";
import type { ReviewResult } from "./review/review.js";

/** Persist one graded sheet: score (+ grader confidence), focus items, and the review summary. */
export async function recordReview(store: ProgressStore, record: SheetRecord, review: ReviewResult, date: string): Promise<void> {
  await store.save(applyReview(await store.load(), record, review, date));
  await store.saveReview({
    childId: record.childId,
    code: record.code,
    subject: record.subject,
    gradedAt: date,
    correct: review.correct,
    total: review.total,
    strengths: review.strengths,
    struggles: review.struggles,
    parentSummary: review.parentSummary,
    kidFeedback: review.kidFeedback,
    focusAdd: review.focusAdd,
    items: review.items,
    confidence: review.confidence,
  });
}

/**
 * After grading, check each touched subject for a steady adjustment. Every decision is logged
 * (applied or merely suggested) so the weekly report can explain what changed and why.
 */
export async function autoAdjust(opts: {
  configPath: string;
  store: ProgressStore;
  child: Child;
  subjects: Iterable<SubjectId>;
  apply: boolean;
  date: string;
}): Promise<Adjustment[]> {
  let progress = await opts.store.load();
  let epochChanged = false;
  const made: Adjustment[] = [];
  for (const subject of new Set(opts.subjects)) {
    const current = opts.child.subjects[subject];
    if (!current) continue;
    const decision = decideAdjustment(subject, subjectProgress(progress, opts.child.id, subject), current, getLevel(subject, current.level).targetMinutes);
    if (!decision) continue;
    if (opts.apply) {
      await editSubjectFile(opts.configPath, opts.child.id, subject, decision.to);
      progress = bumpEpoch(progress, opts.child.id, subject);
      epochChanged = true;
    }
    const entry: Adjustment = {
      date: opts.date,
      childId: opts.child.id,
      subject,
      from: { level: current.level, difficulty: current.difficulty },
      to: decision.to,
      reason: decision.reason,
      applied: opts.apply,
    };
    await opts.store.appendAdjustment(entry);
    made.push(entry);
  }
  if (epochChanged) await opts.store.save(progress);
  return made;
}
