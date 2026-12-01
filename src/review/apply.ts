import { html, type RawHtml } from "../core/html.js";
import type { ChildRef } from "../core/schema.js";
import { addScore, subjectProgress, updateFocus, type ProgressData, type SheetRecord } from "../progress/store.js";
import type { ReviewResult } from "./review.js";

/** Record the review as a score and fold its focus items into the child's focus list. */
export function applyReview(progress: ProgressData, record: SheetRecord, review: ReviewResult, today: string): ProgressData {
  const epoch = subjectProgress(progress, record.childId, record.subject).epoch ?? 0;
  const scored = addScore(progress, record.childId, record.subject, {
    date: today,
    code: record.code,
    level: record.level,
    difficulty: record.difficulty,
    correct: review.correct,
    total: review.total,
    minutes: review.minutes ?? undefined,
    source: "review",
    note: review.struggles.join("; ").slice(0, 300) || undefined,
    signal: review.confidence === "low" ? 0 : review.difficultyChange,
    epoch,
    targetMinutes: record.targetMinutes,
  });
  return updateFocus(scored, record.childId, record.subject, review.focusAdd, review.focusMastered);
}

/** Printable feedback card for the child, plus the grown-up notes. */
export function feedbackCard(child: ChildRef, record: SheetRecord, review: ReviewResult): RawHtml {
  const stars = "⭐".repeat(review.stars) + "☆".repeat(3 - review.stars);
  return html`<div class="card">
    <div class="stars">${stars}</div>
    <div class="kid-msg">${review.kidFeedback}</div>
    <div class="meta"><span>${record.title} · ${review.correct}/${review.total}</span><span>${record.code}</span></div>
    <div class="parent-note"><b>For grown-ups:</b> ${review.parentSummary}${review.focusAdd.length ? html`<br><b>Practicing next:</b> ${review.focusAdd.join(", ")}` : ""}</div>
  </div>`;
}
