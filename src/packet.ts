import { createRng, seedFrom } from "./core/rng.js";
import { hanChars, SUBJECTS, type Child, type FamilyConfig, type Sheet, type SubjectId } from "./core/schema.js";
import { getLevel } from "./curriculum/ladders.js";
import { getGenerator } from "./generators/registry.js";
import type { AiServices, GenContext } from "./generators/types.js";
import { bumpCounter, counterFor, subjectProgress, toSheetRecord, type ProgressData, type SheetRecord } from "./progress/store.js";

export interface DatedSheet {
  readonly date: string;
  readonly sheet: Sheet;
}

export interface PacketResult {
  readonly child: Child;
  readonly sheets: readonly DatedSheet[];
  readonly records: readonly SheetRecord[];
  readonly progress: ProgressData;
  readonly warnings: readonly string[];
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Build `days` worth of sheets for one child. Pure with respect to storage: returns the
 * new progress (counters bumped) and sheet records; the caller decides whether to save.
 */
export async function buildPacket(opts: {
  config: FamilyConfig;
  child: Child;
  progress: ProgressData;
  days: number;
  startDate: string;
  ai: AiServices;
  subjects?: readonly SubjectId[];
}): Promise<PacketResult> {
  const { child, ai } = opts;
  const warnings: string[] = [];
  const chosen = SUBJECTS.filter((s) => child.subjects[s] && (!opts.subjects || opts.subjects.includes(s)));
  // All of the child's subjects (not just the chosen ones), so cross-subject sheets keep their settings.
  const siblings = Object.fromEntries(
    SUBJECTS.flatMap((s) => (child.subjects[s] ? [[s, { level: child.subjects[s]!.level, difficulty: child.subjects[s]!.difficulty }]] : [])),
  );
  let progress = opts.progress;
  const sheets: DatedSheet[] = [];
  const records: SheetRecord[] = [];

  for (let day = 0; day < opts.days; day++) {
    const date = addDays(opts.startDate, day);
    for (const subject of chosen) {
      const settings = child.subjects[subject]!;
      const level = getLevel(subject, settings.level);
      for (let n = 0; n < settings.sheetsPerDay; n++) {
        const sheetIndex = counterFor(progress, child.id, subject, level.id);
        const ctx: GenContext = {
          child: { id: child.id, name: child.name, age: child.age, reads: child.reads },
          level,
          difficulty: settings.difficulty,
          style: settings.style,
          sheetIndex,
          rng: createRng(seedFrom(child.id, subject, level.id, sheetIndex)),
          ai,
          siblings,
          warn: (m) => warnings.push(`${child.id}/${subject}: ${m}`),
          focus: subjectProgress(progress, child.id, subject).focus,
          known: hanChars(settings.known),
          learning: hanChars(settings.learning),
        };
        const produced = await getGenerator(level.generator)(ctx);
        for (const sheet of produced) {
          sheets.push({ date, sheet });
          records.push(toSheetRecord(sheet, { childId: child.id, level: level.id, difficulty: settings.difficulty, date }));
        }
        progress = bumpCounter(progress, child.id, subject, level.id);
      }
    }
  }
  return { child, sheets, records, progress, warnings: [...new Set(warnings)] };
}
