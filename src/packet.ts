import { createRng, seedFrom } from "./core/rng.js";
import { hanChars, SUBJECTS, type Child, type FamilyConfig, type Sheet, type SubjectId } from "./core/schema.js";
import { getLevel } from "./curriculum/ladders.js";
import { getGenerator } from "./generators/registry.js";
import type { AiServices, GenContext } from "./generators/types.js";
import { addTaught, bumpCounter, counterFor, subjectProgress, toSheetRecord, type ProgressData, type SheetRecord } from "./progress/store.js";

const AI_CONCURRENCY = 4;

async function runPool(tasks: readonly (() => Promise<void>)[], limit: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      await tasks[i]!();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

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

  interface Slot {
    readonly date: string;
    readonly subject: SubjectId;
    readonly level: ReturnType<typeof getLevel>;
    readonly difficulty: number;
    readonly style: NonNullable<Child["subjects"][SubjectId]>["style"];
    readonly splitPerDay: number;
    readonly sheetIndex: number;
    readonly known: readonly string[];
    readonly learning: readonly string[];
    readonly focus: readonly string[];
    produced: readonly Sheet[];
    warnings: string[];
  }

  // Pre-assign deterministic sheet indices and slots in exact (day, subject, n) order.
  const slots: Slot[] = [];
  for (let day = 0; day < opts.days; day++) {
    const date = addDays(opts.startDate, day);
    for (const subject of chosen) {
      const settings = child.subjects[subject]!;
      const level = getLevel(subject, settings.level);
      const sp = subjectProgress(progress, child.id, subject);
      for (let n = 0; n < settings.sheetsPerDay; n++) {
        const sheetIndex = counterFor(progress, child.id, subject, level.id);
        slots.push({
          date,
          subject,
          level,
          difficulty: settings.difficulty,
          style: settings.style,
          splitPerDay: settings.splitPerDay,
          sheetIndex,
          known: hanChars(settings.known),
          learning: hanChars(settings.learning),
          focus: sp.focus,
          produced: [],
          warnings: [],
        });
        progress = bumpCounter(progress, child.id, subject, level.id);
      }
    }
  }

  const runSlot = async (slot: Slot, taught?: readonly string[]) => {
    const ctx: GenContext = {
      child: { id: child.id, name: child.name, age: child.age, reads: child.reads },
      level: slot.level,
      difficulty: slot.difficulty,
      style: slot.style,
      splitPerDay: slot.splitPerDay,
      sheetIndex: slot.sheetIndex,
      rng: createRng(seedFrom(child.id, slot.subject, slot.level.id, slot.sheetIndex)),
      ai,
      siblings,
      warn: (m) => slot.warnings.push(`${child.id}/${slot.subject}: ${m}`),
      focus: slot.focus,
      known: slot.known,
      learning: slot.learning,
      ...(taught !== undefined ? { taught } : {}),
    };
    slot.produced = await getGenerator(slot.level.generator)(ctx);
  };

  // Chinese C-WORDS carries taught characters from day to day, so run Chinese slots sequentially;
  // all other slots are independent and run with bounded concurrency to speed up AI generation.
  const chineseSlots = slots.filter((s) => s.subject === "chinese");
  const otherSlots = slots.filter((s) => s.subject !== "chinese");
  const tasks: (() => Promise<void>)[] = otherSlots.map((slot) => () => runSlot(slot));
  if (chineseSlots.length) {
    tasks.push(async () => {
      let taught: string[] | undefined = subjectProgress(opts.progress, child.id, "chinese").taught ? [...subjectProgress(opts.progress, child.id, "chinese").taught!] : undefined;
      for (const slot of chineseSlots) {
        await runSlot(slot, taught ?? []);
        const added = slot.produced.flatMap((sh) => [...(sh.taughtPrior ?? []), ...(sh.taught ?? [])]);
        if (added.length) taught = [...new Set([...(taught ?? []), ...added])];
      }
    });
  }
  await runPool(tasks, AI_CONCURRENCY);

  const sheets: DatedSheet[] = [];
  const records: SheetRecord[] = [];
  for (const slot of slots) {
    warnings.push(...slot.warnings);
    for (const sheet of slot.produced) {
      sheets.push({ date: slot.date, sheet });
      records.push(toSheetRecord(sheet, { childId: child.id, level: slot.level.id, difficulty: slot.difficulty, date: slot.date }));
      const newlyTaught = [...(sheet.taughtPrior ?? []), ...(sheet.taught ?? [])];
      if (newlyTaught.length) progress = addTaught(progress, child.id, slot.subject, newlyTaught);
    }
  }
  return { child, sheets, records, progress, warnings: [...new Set(warnings)] };
}
