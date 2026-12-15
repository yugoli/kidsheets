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
 * Space focus items across a multi-day packet so missed problems come back on non-consecutive days
 * instead of hammering the exact same items every single day before any sheet is graded.
 * Single-day packets always receive every focus item.
 */
export function paceFocus(focus: readonly string[], day: number, totalDays: number): string[] {
  if (totalDays <= 1 || focus.length === 0) return [...focus];
  const pick = (items: readonly string[]): string[] => {
    const stride = totalDays >= 4 ? Math.ceil(totalDays / 2) : 0;
    return items.filter((_, i) => {
      const first = i % totalDays;
      if (day === first) return true;
      return stride > 0 && day === (first + stride) % totalDays;
    });
  };
  const facts = focus.filter((t) => !t.startsWith("kind:"));
  const kinds = focus.filter((t) => t.startsWith("kind:"));
  return [...pick(facts), ...pick(kinds)];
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
      const dayFocus = subject === "math" ? paceFocus(sp.focus, day, opts.days) : sp.focus;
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
          focus: dayFocus,
          produced: [],
          warnings: [],
        });
        progress = bumpCounter(progress, child.id, subject, level.id);
      }
    }
  }

  const runSlot = async (slot: Slot, extra?: { taught?: readonly string[]; recentKeys?: ReadonlySet<string> }) => {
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
      ...(extra?.taught !== undefined ? { taught: extra.taught } : {}),
      ...(extra?.recentKeys !== undefined ? { recentKeys: extra.recentKeys } : {}),
    };
    slot.produced = await getGenerator(slot.level.generator)(ctx);
  };

  // Chinese C-WORDS carries taught characters from day to day, and math carries used problem keys across
  // days in a packet so problems don't repeat; other slots run with bounded concurrency for AI calls.
  const chineseSlots = slots.filter((s) => s.subject === "chinese");
  const mathSlots = slots.filter((s) => s.subject === "math");
  const otherSlots = slots.filter((s) => s.subject !== "chinese" && s.subject !== "math");
  const tasks: (() => Promise<void>)[] = otherSlots.map((slot) => () => runSlot(slot));
  if (mathSlots.length) {
    tasks.push(async () => {
      const seenMath = new Set<string>();
      for (const slot of mathSlots) {
        await runSlot(slot, { recentKeys: new Set(seenMath) });
        for (const sh of slot.produced) {
          sh.usedKeys?.forEach((k) => seenMath.add(k));
        }
      }
    });
  }
  if (chineseSlots.length) {
    tasks.push(async () => {
      let taught: string[] | undefined = subjectProgress(opts.progress, child.id, "chinese").taught ? [...subjectProgress(opts.progress, child.id, "chinese").taught!] : undefined;
      for (const slot of chineseSlots) {
        await runSlot(slot, { taught: taught ?? [] });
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
