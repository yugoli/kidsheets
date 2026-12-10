import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { z } from "zod";
import { claudeJson, type MessagesClient, type UserPart } from "../ai/claude.js";
import { log } from "../core/log.js";
import { REASONING_KINDS } from "../generators/math/reasoning.js";
import type { SheetRecord } from "../progress/store.js";
import { headerStrip } from "../photos.js";
import { decodePhotoQr } from "../qr.js";

/** What a review of one completed sheet produces. Same shape from the CLI or from a chat import. */
export const ReviewResult = z.object({
  sheetCode: z.string().min(1),
  correct: z.number().int().min(0),
  total: z.number().int().min(1),
  minutes: z.number().positive().nullable(),
  items: z.array(z.object({ item: z.string(), childAnswer: z.string(), correct: z.boolean(), note: z.string() })),
  strengths: z.array(z.string()),
  struggles: z.array(z.string()),
  /** Tokens to re-practice next time (see FOCUS_RULES). */
  focusAdd: z.array(z.string()),
  /** Tokens now solid; removed from the focus list. */
  focusMastered: z.array(z.string()),
  handwriting: z.string(),
  stars: z.number().int().min(1).max(3),
  kidFeedback: z.string().min(10).max(600),
  parentSummary: z.string().min(10).max(1500),
  difficultyChange: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  advanceLevel: z.boolean(),
  confidence: z.enum(["high", "medium", "low"]),
});
export type ReviewResult = z.infer<typeof ReviewResult>;

export const REVIEW_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sheetCode", "correct", "total", "minutes", "items", "strengths", "struggles", "focusAdd", "focusMastered", "handwriting", "stars", "kidFeedback", "parentSummary", "difficultyChange", "advanceLevel", "confidence"],
  properties: {
    sheetCode: { type: "string" },
    correct: { type: "integer" },
    total: { type: "integer" },
    minutes: { anyOf: [{ type: "number" }, { type: "null" }] },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["item", "childAnswer", "correct", "note"],
        properties: { item: { type: "string" }, childAnswer: { type: "string" }, correct: { type: "boolean" }, note: { type: "string" } },
      },
    },
    strengths: { type: "array", items: { type: "string" } },
    struggles: { type: "array", items: { type: "string" } },
    focusAdd: { type: "array", items: { type: "string" } },
    focusMastered: { type: "array", items: { type: "string" } },
    handwriting: { type: "string" },
    stars: { type: "integer", enum: [1, 2, 3] },
    kidFeedback: { type: "string" },
    parentSummary: { type: "string" },
    difficultyChange: { type: "integer", enum: [-1, 0, 1] },
    advanceLevel: { type: "boolean" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
  },
} as const;

export const FOCUS_RULES = `Focus tokens (exact formats, only for things the child got wrong or wrote poorly):
- math facts: "7+5", "12-4", "6x7", or "56/7" (no spaces, no answer); math reasoning problem types: "kind:<type>" where type is one of ${REASONING_KINDS.join(", ")}
- reading: a single letter for a shaky/reversed letter ("b", "d"), or a whole word for a missed sight/CVC word ("said")
- chinese: the single character ("我")
- science / philosophy / coloring: leave focusAdd empty`;

const REVIEW_SYSTEM = `You are a warm, precise early-childhood tutor reviewing photos of a child's completed printable worksheet.
Grade strictly against the answer key, item by item. Include every gradable item in "items", and make sure "correct" equals the exact number of items with correct: true and "total" equals the total number of graded items. Read handwriting generously for the child's age: accept reversed digits/letters as correct-but-note-it for ages under 6, and mark answers you cannot read as incorrect with note "unclear".
For open-ended items (drawings, opinions, philosophy, coloring) judge effort and reasoning, not a key: count them correct when attempted thoughtfully.
Feedback for the child: address them by first name, 2-3 short sentences they can understand, praising a specific effort or strategy (not "smart"), and one gentle next step. No sarcasm, no comparisons with other children.
Parent summary: what went well, the error patterns you saw (e.g. counting on from the wrong number, b/d reversal, skipped stroke order), and what to practice.
difficultyChange: +1 if almost everything was right and looked easy/fast, -1 if under ~60% or clearly frustrating, else 0. advanceLevel only if ≥90% and confident.
Read the time written in the header (start → finish) to fill minutes when visible, else null.
${FOCUS_RULES}`;

const IdentifyResult = z.object({ sheetCode: z.string().nullable(), childId: z.string().nullable() });
const IDENTIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sheetCode", "childId"],
  properties: { sheetCode: { anyOf: [{ type: "string" }, { type: "null" }] }, childId: { anyOf: [{ type: "string" }, { type: "null" }] } },
} as const;

const MEDIA: Readonly<Record<string, "image/jpeg" | "image/png" | "image/webp" | "image/gif">> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function loadPhoto(path: string): Promise<Extract<UserPart, { type: "image" }>> {
  const mediaType = MEDIA[extname(path).toLowerCase()];
  if (!mediaType) throw new Error(`${path}: unsupported image type (use .jpg, .png, .webp or .gif; convert HEIC first)`);
  const info = await stat(path).catch(() => undefined);
  if (!info?.isFile()) throw new Error(`${path}: file not found`);
  if (info.size > MAX_IMAGE_BYTES) throw new Error(`${path}: larger than 5 MB — resize the photo first`);
  return { type: "image", mediaType, data: (await readFile(path)).toString("base64") };
}

/** Normalizes "M-ADD10 · 012", "M-ADD10 012", "m-add10-012" → "M-ADD10 · 012"; keeps "-SPLIT2"-style suffixes. */
export function normalizeCode(code: string): string {
  const m = /([A-Z]-[A-Z0-9]+(?:-[A-Z]+[2-9]?)?)\D*(\d{1,4})/i.exec(code.trim());
  return m ? `${m[1]!.toUpperCase()} · ${m[2]!.padStart(3, "0")}` : code.trim();
}

export async function identifySheet(client: MessagesClient, photos: readonly UserPart[]): Promise<{ sheetCode: string | null; childId: string | null }> {
  const r = await claudeJson(client, {
    purpose: "identify",
    effort: "low",
    system: "You read printed worksheet headers. Reply with exactly what is printed, nothing inferred.",
    parts: [...photos, { type: "text", text: 'Top right of the header says "sheet <CODE> · kid:<ID>". Return the CODE (like "M-ADD10 · 012" or "M-ADD10-THINK · 004") and the ID. Use null if unreadable.' }],
    schema: IDENTIFY_SCHEMA,
    parse: (v) => IdentifyResult.parse(v),
    describe: (v) => ({ readable: Boolean(v.sheetCode) }),
    maxTokens: 2000,
  });
  return { sheetCode: r.sheetCode ? normalizeCode(r.sheetCode) : null, childId: r.childId };
}

/**
 * Read the header cheaply: first decode the printed QR code locally ($0, instant), then fall back
 * to a cropped header strip with Claude Haiku, and finally the full photo if needed.
 */
export async function identifyPhoto(client: MessagesClient, preparedPath: string, workDir: string): Promise<{ sheetCode: string | null; childId: string | null }> {
  const qr = await decodePhotoQr(preparedPath);
  if (qr) return { sheetCode: normalizeCode(qr.sheetCode), childId: qr.childId };
  const strip = await headerStrip(preparedPath, workDir).catch(() => undefined);
  if (strip) {
    const fromStrip = await identifySheet(client, [await loadPhoto(strip)]);
    if (fromStrip.sheetCode) return fromStrip;
  }
  return identifySheet(client, [await loadPhoto(preparedPath)]);
}

/**
 * Reconcile Claude's top-level correct/total against its item-by-item array so LLM counting drift
 * never corrupts the saved score. When all items are listed (`items.length === total`), the item count
 * is authoritative; when only a subset is listed, clamp `correct` to what the listed items allow.
 */
export function reconcileReviewScore(result: ReviewResult): ReviewResult {
  if (result.items.length === 0) return result;
  const rightItems = result.items.filter((i) => i.correct).length;
  const wrongItems = result.items.length - rightItems;
  let correct = result.correct;
  if (result.items.length === result.total) {
    correct = rightItems;
  } else {
    correct = Math.min(Math.max(correct, rightItems), result.total - wrongItems);
  }
  if (correct !== result.correct) {
    log.warn(`Reconciled grader count on ${result.sheetCode}: reported ${result.correct}/${result.total}, item marks show ${correct}/${result.total}`);
    return { ...result, correct };
  }
  return result;
}

export async function gradeSheet(
  client: MessagesClient,
  opts: { photos: readonly UserPart[]; record: SheetRecord; childName: string; age: number; cacheSystem?: boolean; hints?: readonly string[] },
): Promise<ReviewResult> {
  const { record } = opts;
  const key = [
    `Child: ${opts.childName}, age ${opts.age}`,
    `Sheet ${record.code} — ${record.subject} level ${record.level}, difficulty ${record.difficulty}/10`,
    `Title: ${record.title}`,
    `Instructions given: ${record.instructions}`,
    record.targetMinutes ? `Target time: ${record.targetMinutes} min` : "",
    "Answer key (one line per item, in order):",
    ...record.answers.map((a) => `  ${a}`),
    ...(opts.hints?.length
      ? ["", "Past parent grading corrections for this child (keep in mind when reading handwriting):", ...opts.hints.map((h) => `  - ${h}`)]
      : []),
  ].join("\n");
  const result = await claudeJson(client, {
    purpose: "grade",
    cacheSystem: opts.cacheSystem,
    system: REVIEW_SYSTEM,
    parts: [...opts.photos, { type: "text", text: `${key}\n\nGrade the photographed sheet against this key.` }],
    schema: REVIEW_JSON_SCHEMA,
    parse: (v) => ReviewResult.parse(v),
    describe: (v) => ({ confidence: v.confidence, correct: v.correct, total: v.total }),
  });
  if (result.correct > result.total) throw new Error(`Review returned an impossible score ${result.correct}/${result.total}`);
  return reconcileReviewScore({ ...result, sheetCode: record.code });
}
