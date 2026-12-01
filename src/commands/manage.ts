import { copyFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadFamilyConfig } from "../core/config.js";
import { editSubjectFile, type SubjectPatch } from "../core/config-edit.js";
import { log } from "../core/log.js";
import { Style, SubjectId, SUBJECTS } from "../core/schema.js";
import { getLevel, nextLevel } from "../curriculum/ladders.js";
import { menuPages, menuText } from "../menu.js";
import { binderPages } from "../binder.js";
import { addScore, createProgressStore, subjectProgress, suggest } from "../progress/store.js";
import { htmlDocument } from "../render/layout.js";
import { createPdfRenderer } from "../render/pdf.js";
import { normalizeCode } from "../review/review.js";
import { today } from "./generate.js";

export async function runInit(configPath: string): Promise<void> {
  if (existsSync(configPath)) {
    log.info(`${configPath} already exists — leaving it alone.`);
    return;
  }
  await copyFile(join(dirname(configPath), "family.example.yaml"), configPath);
  log.info(`Created ${configPath}. Edit names/ages, then run: kidsheets menu`);
}

export async function runMenu(configPath: string, opts: { subject?: string; pdf?: boolean }): Promise<void> {
  const config = await loadFamilyConfig(configPath);
  const subject = opts.subject ? SubjectId.parse(opts.subject) : undefined;
  log.info(menuText(config, subject));
  if (opts.pdf) {
    const renderer = await createPdfRenderer();
    try {
      const path = join(config.output.dir, "curriculum-menu.pdf");
      await renderer.render(htmlDocument("Curriculum menu", menuPages(config), config.output.paper, config.output.printer), path, config.output.paper);
      log.info(`\n→ ${path}`);
    } finally {
      await renderer.close();
    }
  }
}

export async function runSet(configPath: string, childId: string, subjectArg: string, opts: { level?: string; difficulty?: string; style?: string; perDay?: string; off?: boolean }): Promise<void> {
  const subject = SubjectId.parse(subjectArg);
  if (opts.off) {
    await editSubjectFile(configPath, childId, subject, null);
    log.info(`Removed ${subject} for ${childId}.`);
    return;
  }
  const patch: SubjectPatch = {
    level: opts.level ? getLevel(subject, opts.level.toUpperCase()).id : undefined,
    difficulty: opts.difficulty !== undefined ? Number(opts.difficulty) : undefined,
    style: opts.style ? Style.parse(opts.style) : undefined,
    sheetsPerDay: opts.perDay !== undefined ? Number(opts.perDay) : undefined,
  };
  if (Object.values(patch).every((v) => v === undefined)) throw new Error("Nothing to change: pass --level, --difficulty, --style, --per-day or --off");
  await editSubjectFile(configPath, childId, subject, patch);
  log.info(`Updated ${childId}.${subject}: ${Object.entries(patch).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join(" ")}`);
}

export async function runAdvance(configPath: string, childId: string, subjectArg: string): Promise<void> {
  const subject = SubjectId.parse(subjectArg);
  const config = await loadFamilyConfig(configPath);
  const current = config.children.find((c) => c.id === childId)?.subjects[subject];
  if (!current) throw new Error(`${childId} has no ${subject} subject`);
  const next = nextLevel(subject, current.level);
  if (!next) throw new Error(`${current.level} is the top of the ${subject} ladder for now — add a level in src/curriculum/ladders.ts`);
  await editSubjectFile(configPath, childId, subject, { level: next.id });
  log.info(`${childId}.${subject}: ${current.level} → ${next.id} (${next.title})`);
}

export async function runRecord(opts: { config: string; dataDir: string }, childId: string, code: string, score: string, minutes?: string): Promise<void> {
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(score);
  if (!m) throw new Error('Score must look like "18/20"');
  const store = createProgressStore(opts.dataDir);
  const record = await store.findSheet(childId, normalizeCode(code));
  if (!record) throw new Error(`No saved sheet ${code} for ${childId}`);
  const loaded = await store.load();
  const epoch = subjectProgress(loaded, childId, record.subject).epoch ?? 0;
  const progress = addScore(loaded, childId, record.subject, {
    date: today(),
    code: record.code,
    level: record.level,
    difficulty: record.difficulty,
    correct: Number(m[1]),
    total: Number(m[2]),
    minutes: minutes !== undefined ? Number(minutes) : undefined,
    source: "manual",
    epoch,
    targetMinutes: record.targetMinutes,
  });
  await store.save(progress);
  const s = suggest(subjectProgress(progress, childId, record.subject), record.level, record.targetMinutes);
  log.info(`Recorded ${record.code}: ${score}${minutes ? ` in ${minutes} min` : ""}. Suggestion: ${s.kind} (${s.reason})`);
}

export async function runStatus(opts: { config: string; dataDir: string }, childId?: string): Promise<void> {
  const config = await loadFamilyConfig(opts.config);
  const progress = await createProgressStore(opts.dataDir).load();
  for (const child of config.children.filter((c) => !childId || c.id === childId)) {
    log.info(`\n${child.name} (${child.id}, age ${child.age})`);
    for (const subject of SUBJECTS) {
      const s = child.subjects[subject];
      if (!s) continue;
      const level = getLevel(subject, s.level);
      const p = subjectProgress(progress, child.id, subject);
      const recent = p.scores.filter((x) => x.level === s.level).slice(-3).map((x) => `${x.correct}/${x.total}`).join(" ");
      const tip = suggest(p, s.level, level.targetMinutes);
      log.info(
        `  ${subject.padEnd(10)} ${s.level.padEnd(13)} d${String(s.difficulty).padEnd(3)} sheets:${String(p.counters[s.level] ?? 0).padEnd(4)} recent:[${recent}] → ${tip.kind}${p.focus.length ? `  focus: ${p.focus.join(" ")}` : ""}`,
      );
    }
  }
}

/** Cover page and section dividers (curriculum steps) for each child's binder. */
export async function runBinder(opts: { config: string }, childId?: string): Promise<string[]> {
  const config = await loadFamilyConfig(opts.config);
  const children = config.children.filter((c) => !childId || c.id === childId);
  if (children.length === 0) throw new Error(`No child "${childId}"`);
  const renderer = await createPdfRenderer();
  const written: string[] = [];
  try {
    for (const child of children) {
      const pages = binderPages(child);
      const path = join(config.output.dir, child.id, "binder-setup.pdf");
      await renderer.render(htmlDocument(`${child.name} binder`, pages, config.output.paper, config.output.printer), path, config.output.paper);
      log.info(`${child.name}: cover + ${pages.length - 1} dividers → ${path}`);
      written.push(path);
    }
  } finally {
    await renderer.close();
  }
  return written;
}

export async function readVersion(): Promise<string> {
  const pkg = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}
