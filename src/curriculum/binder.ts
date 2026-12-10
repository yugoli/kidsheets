import { SUBJECTS, type SubjectId } from "../core/schema.js";
import { LADDERS } from "./ladders.js";

/**
 * Binder organization: one color-coded section per subject, and a sortable binder number
 * per sheet built from its position on the curriculum ladder, e.g. M09-001 = Math, step 9,
 * sheet 1. Ladders are append-only, so numbers never change once printed.
 */
export interface Section {
  readonly order: number;
  readonly letter: string;
  readonly name: string;
  readonly color: string;
}

export const SECTIONS: Readonly<Record<SubjectId, Section>> = {
  math: { order: 1, letter: "M", name: "Math", color: "#1e88e5" },
  reading: { order: 2, letter: "R", name: "Reading", color: "#e53935" },
  chinese: { order: 3, letter: "C", name: "Chinese 中文", color: "#fb8c00" },
  science: { order: 4, letter: "S", name: "Science", color: "#43a047" },
  philosophy: { order: 5, letter: "P", name: "Philosophy", color: "#8e24aa" },
  coloring: { order: 6, letter: "K", name: "Coloring", color: "#ec407a" },
};

export const SECTION_ORDER: readonly SubjectId[] = [...SUBJECTS].sort((a, b) => SECTIONS[a].order - SECTIONS[b].order);

const CIRCLED = ["", "①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨"];
export function sectionLabel(subject: SubjectId): string {
  const s = SECTIONS[subject];
  return `${CIRCLED[s.order] ?? s.order} ${s.name}`;
}

/** 1-based step number of a level on its ladder. */
export function stepOf(subject: SubjectId, levelId: string): number {
  const i = LADDERS[subject].findIndex((l) => l.id === levelId);
  if (i < 0) throw new Error(`Unknown ${subject} level "${levelId}"`);
  return i + 1;
}

const SUFFIX_LETTER: Readonly<Record<string, string>> = { THINK: "T", PAGE: "P", READ: "R", SPLIT: "S" };

/** "M-ADDSUB20-THINK · 001" (math) → "M09-001T"; "-SPLIT2" → "S2". Falls back to the raw code if unparseable. */
export function binderNumber(subject: SubjectId, code: string): string {
  const m = /^([A-Z]-[A-Z0-9]+)(?:-([A-Z]+[2-9]?))?\s*·\s*(\d+)$/.exec(code.trim());
  if (!m) return code;
  const [, levelId, suffix, n] = m;
  const step = LADDERS[subject].findIndex((l) => l.id === levelId) + 1;
  if (step === 0) return code;
  const [, word, nth] = /^([A-Z]+)(\d?)$/.exec(suffix ?? "") ?? [];
  const tail = word ? `${SUFFIX_LETTER[word] ?? word.charAt(0)}${nth ?? ""}` : "";
  return `${SECTIONS[subject].letter}${String(step).padStart(2, "0")}-${n!.padStart(3, "0")}${tail}`;
}
