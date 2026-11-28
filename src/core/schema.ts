import { z } from "zod";

export const SUBJECTS = ["math", "reading", "chinese", "science", "philosophy", "coloring"] as const;
export const SubjectId = z.enum(SUBJECTS);
export type SubjectId = z.infer<typeof SubjectId>;

/** kumon = repetitive drill sheets; rsm = reasoning / problem-solving; mixed = one of each. */
export const Style = z.enum(["kumon", "rsm", "mixed"]);
export type Style = z.infer<typeof Style>;

export const SubjectSettings = z.object({
  level: z.string().min(1),
  difficulty: z.number().int().min(1, "difficulty must be 1-10").max(10, "difficulty must be 1-10"),
  style: Style.default("mixed"),
  sheetsPerDay: z.number().int().min(1).max(10).default(1),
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
      /** Use an image model for coloring pages when OPENAI_API_KEY exists. */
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
}

export interface ChildRef {
  readonly id: string;
  readonly name: string;
  readonly age: number;
  /** Defaults to true when omitted. */
  readonly reads?: boolean;
}
