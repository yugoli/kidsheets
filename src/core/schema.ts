import { z } from "zod";

export const SUBJECTS = ["math", "reading", "chinese", "science", "philosophy", "coloring"] as const;
export const SubjectId = z.enum(SUBJECTS);
export type SubjectId = z.infer<typeof SubjectId>;

/** kumon = repetitive drill sheets; rsm = reasoning / problem-solving; mixed = one of each. */
export const Style = z.enum(["kumon", "rsm", "mixed"]);
export type Style = z.infer<typeof Style>;

const HAN = /\p{Script=Han}/u;

/** Unique Chinese characters in reading order; spaces, commas and other separators are ignored. */
export function hanChars(text: string | undefined): string[] {
  return [...new Set([...(text ?? "")].filter((c) => HAN.test(c)))];
}

/** A run of Chinese characters, e.g. a school's character list. Separators are allowed; anything else is a typo. */
const CharList = z
  .string()
  .refine((s) => [...s].every((c) => HAN.test(c) || /[\s,，、;；·]/u.test(c)), "should contain only Chinese characters (spaces/commas allowed)");

export const SubjectSettings = z.object({
  level: z.string().min(1),
  difficulty: z.number().int().min(1, "difficulty must be 1-10").max(10, "difficulty must be 1-10"),
  style: Style.default("mixed"),
  sheetsPerDay: z.number().int().min(1).max(10).default(1),
  /** Math: "Break it apart" sheets per day (from M-ADDSUB20 on); 0 turns them off. */
  splitPerDay: z.number().int().min(0, "splitPerDay must be 0-4").max(4, "splitPerDay must be 0-4").default(1),
  /** Chinese: characters the child can already read (e.g. from school). Word, sentence and story sheets stay inside this set. */
  known: CharList.optional(),
  /** Chinese: characters to learn next, in order (e.g. the rest of the school list). Two or three are taught per sheet. */
  learning: CharList.optional(),
});
export type SubjectSettings = z.infer<typeof SubjectSettings>;

export const Child = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/, "id must be lowercase letters, digits or dashes"),
  name: z.string().trim().min(1).max(40),
  age: z.number().int().min(2).max(14),
  /** false = pre-reader: sheets avoid text the child must read; a grown-up reads aloud. */
  reads: z.boolean().default(true),
  subjects: z.partialRecord(SubjectId, SubjectSettings),
});
export type Child = z.infer<typeof Child>;

export const FamilyConfig = z.object({
  children: z.array(Child).min(1),
  output: z
    .object({
      dir: z.string().default("output"),
      paper: z.enum(["letter", "a4"]).default("letter"),
      answerKeys: z.boolean().default(true),
      /** Generate a separate 1-page PDF feedback card per graded photo (off by default to save paper; feedback is still saved and shown in `serve` / CLI). */
      feedbackCards: z.boolean().default(false),
      /** bw = tuned for black-and-white laser printers (outline emoji, no tints); color = full color. */
      printer: z.enum(["bw", "color"]).default("bw"),
    })
    .prefault({}),
  review: z
    .object({
      /** Folder watched for photos of finished sheets (e.g. an iCloud Drive folder your phone saves to). */
      inbox: z.string().default("inbox"),
      /** Apply difficulty / level changes automatically (all changes are logged for the weekly report). */
      autoApply: z.boolean().default(true),
    })
    .prefault({}),
  report: z
    .object({
      /** Weekly report recipients. */
      to: z.array(z.email()).default([]),
    })
    .prefault({}),
  ai: z
    .object({
      /** Use Claude for fresh passages / science / philosophy when credentials exist. */
      text: z.boolean().default(true),
      /** Use an image model for coloring pages when GEMINI_API_KEY exists. */
      images: z.boolean().default(true),
    })
    .prefault({}),
});
export type FamilyConfig = z.infer<typeof FamilyConfig>;

/** One printable page. `body` is trusted HTML built with the `html` helper. */
export interface Sheet {
  /** Kumon-style sheet code, e.g. "M-ADD10 · 012". */
  readonly code: string;
  readonly subject: SubjectId;
  readonly title: string;
  readonly instructions: string;
  readonly body: string;
  /** Answer key lines for the parent copy. */
  readonly answers: readonly string[];
  /** Read-aloud / discussion notes for the parent. */
  readonly parentNote?: string;
  /** Kumon-style target time in minutes. */
  readonly targetMinutes?: number;
  /** Number of gradable items; omitted for tracing / open-ended / coloring sheets. */
  readonly scoreTotal?: number;
  /** Chinese: new characters introduced on this sheet (tracked so difficulty changes never skip or repeat). */
  readonly taught?: readonly string[];
  /** Internal legacy bootstrap: characters already taught on earlier sheets before tracking began. */
  readonly taughtPrior?: readonly string[];
  /** Internal packet-level problem keys used on this sheet, so multi-day packets avoid repeating them. */
  readonly usedKeys?: readonly string[];
}

export interface ChildRef {
  readonly id: string;
  readonly name: string;
  readonly age: number;
  /** Defaults to true when omitted. */
  readonly reads?: boolean;
}
