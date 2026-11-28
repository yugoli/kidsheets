import { html, type RawHtml } from "../core/html.js";
import type { ChildRef } from "../core/schema.js";
import { clampDifficulty } from "../core/difficulty.js";
import { nextLevel } from "../curriculum/ladders.js";
import { addScore, updateFocus, type ProgressData, type SheetRecord } from "../progress/store.js";
import type { SubjectPatch } from "../core/config-edit.js";
import type { ReviewResult } from "./review.js";

/** Record the review as a score and fold its focus items into the child's focus list. */
export function applyReview(progress: ProgressData, record: SheetRecord, review: ReviewResult, today: string): ProgressData {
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
  });
  return updateFocus(scored, record.childId, record.subject, review.focusAdd, review.focusMastered);
}

/** The config change the review recommends (only applied with --apply). */
export function recommendedPatch(record: SheetRecord, review: ReviewResult, current: { level: string; difficulty: number }): { patch: SubjectPatch; summary: string } | undefined {
  if (review.confidence === "low") return undefined;
  if (review.advanceLevel) {
    const next = nextLevel(record.subject, current.level);
    if (next) return { patch: { level: next.id, difficulty: Math.max(1, current.difficulty - 2) }, summary: `move up to ${next.id} (${next.title}) at difficulty ${Math.max(1, current.difficulty - 2)}` };
  }
  if (review.difficultyChange !== 0) {
    const difficulty = clampDifficulty(current.difficulty + review.difficultyChange);
    if (difficulty !== current.difficulty) return { patch: { difficulty }, summary: `difficulty ${current.difficulty} → ${difficulty}` };
  }
  return undefined;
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
