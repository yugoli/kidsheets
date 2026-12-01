import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildAiServices } from "../ai/services.js";
import { loadFamilyConfig } from "../core/config.js";
import { log } from "../core/log.js";
import { SubjectId, type FamilyConfig } from "../core/schema.js";
import { buildPacket, addDays } from "../packet.js";
import { createProgressStore, rewindForRedo, type SheetRecord } from "../progress/store.js";
import { htmlDocument, renderAnswerKey, renderSheet } from "../render/layout.js";
import { createPdfRenderer } from "../render/pdf.js";

export interface GenerateOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly child?: string;
  readonly days: number;
  readonly start?: string;
  readonly subjects?: string;
  readonly html?: boolean;
  readonly dryRun?: boolean;
  /** Regenerate sheets already made for these dates (same sheet numbers, overwrites PDFs). */
  readonly redo?: boolean;
}

export function today(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function parseSubjects(list?: string): SubjectId[] | undefined {
  if (!list) return undefined;
  return list.split(",").map((s) => SubjectId.parse(s.trim()));
}

function pickChildren(config: FamilyConfig, id?: string) {
  if (!id) return config.children;
  const child = config.children.find((c) => c.id === id);
  if (!child) throw new Error(`No child "${id}". Known: ${config.children.map((c) => c.id).join(", ")}`);
  return [child];
}

export interface GeneratedPacket {
  readonly childId: string;
  readonly pdfPath: string;
  readonly sheets: number;
  readonly warnings: readonly string[];
}

export async function runGenerate(opts: GenerateOptions): Promise<GeneratedPacket[]> {
  if (!Number.isInteger(opts.days) || opts.days < 1 || opts.days > 31) throw new Error("--days must be 1-31");
  const start = opts.start ?? today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error("--start must be YYYY-MM-DD");
  const config = await loadFamilyConfig(opts.config);
  const store = createProgressStore(opts.dataDir);
  const ai = buildAiServices(config);
  const subjects = parseSubjects(opts.subjects);
  let progress = await store.load();
  const renderer = opts.dryRun ? undefined : await createPdfRenderer();
  const results: GeneratedPacket[] = [];

  try {
    for (const child of pickChildren(config, opts.child)) {
      let made: SheetRecord[] = [];
      if (opts.redo) {
        const end = addDays(start, opts.days - 1);
        const subjectFilter = subjects ? new Set(subjects) : undefined;
        made = (await store.listSheets(child.id)).filter(
          (r) => r.date >= start && r.date <= end && (!subjectFilter || subjectFilter.has(r.subject)),
        );
        progress = rewindForRedo(progress, made);
        if (made.length) log.info(`${child.name}: redoing ${made.length} sheet(s) from ${start}${opts.days > 1 ? ` to ${end}` : ""}`);
      }
      const packet = await buildPacket({ config, child, progress, days: opts.days, startDate: start, ai, subjects });
      packet.warnings.forEach((w) => log.warn(w));
      const end = addDays(start, opts.days - 1);
      const subjectTag = subjects ? `_${subjects.join("-")}` : "";
      const base = join(config.output.dir, child.id, `${start}${opts.days > 1 ? `_to_${end}` : ""}${subjectTag}`);
      log.info(`${child.name}: ${packet.sheets.length} sheets (${opts.days} day${opts.days > 1 ? "s" : ""})`);
      if (opts.dryRun) {
        packet.sheets.forEach(({ date, sheet }) => log.info(`  ${date}  ${sheet.code.padEnd(22)} ${sheet.title}`));
        continue;
      }
      const ref = { id: child.id, name: child.name, age: child.age, reads: child.reads };
      const sheetsDoc = htmlDocument(`${child.name} worksheets`, packet.sheets.map(({ sheet, date }) => renderSheet(ref, sheet, date)), config.output.paper, config.output.printer);
      await renderer!.render(sheetsDoc, `${base}.pdf`, config.output.paper);
      log.info(`  → ${base}.pdf`);
      if (config.output.answerKeys) {
        const keyDoc = htmlDocument(`${child.name} answer key`, renderAnswerKey(ref, packet.sheets), config.output.paper, config.output.printer);
        await renderer!.render(keyDoc, `${base}-answers.pdf`, config.output.paper);
        log.info(`  → ${base}-answers.pdf`);
      }
      if (opts.html) {
        await mkdir(join(config.output.dir, child.id), { recursive: true });
        await writeFile(`${base}.html`, sheetsDoc);
      }
      // Persist only after the PDF exists, so a failed render doesn't skip sheet numbers.
      await Promise.all(packet.records.map((r) => store.saveSheet(r)));
      // Redo: answer keys for sheets that no longer exist (e.g. after a level change) are dropped.
      const kept = new Set(packet.records.map((r) => r.code));
      await Promise.all(made.filter((r) => !kept.has(r.code)).map((r) => store.deleteSheet(child.id, r.code)));
      progress = packet.progress;
      await store.save(progress);
      results.push({ childId: child.id, pdfPath: `${base}.pdf`, sheets: packet.sheets.length, warnings: packet.warnings });
    }
  } finally {
    await renderer?.close();
  }
  return results;
}
