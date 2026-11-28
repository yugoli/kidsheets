#!/usr/bin/env node
import { Command } from "commander";
import { loadEnv } from "./ai/services.js";
import { DEFAULT_CONFIG_PATH } from "./core/config.js";
import { log } from "./core/log.js";
import { DEFAULT_DATA_DIR } from "./progress/store.js";
import { runGenerate } from "./commands/generate.js";
import { runAdvance, runBinder, runInit, runMenu, runRecord, runSet, runStatus, readVersion } from "./commands/manage.js";
import { runFeedbackImport, runReview } from "./commands/review.js";

loadEnv();

const program = new Command()
  .name("kidsheets")
  .description("Printable worksheet + coloring-sheet curriculum for kids (Kumon / Russian-math style)")
  .version(await readVersion())
  .option("-c, --config <path>", "family config", DEFAULT_CONFIG_PATH)
  .option("--data <dir>", "progress + answer-key store", DEFAULT_DATA_DIR);

const g = () => program.opts<{ config: string; data: string }>();

program.command("init").description("create config/family.yaml from the example").action(() => runInit(g().config));

program
  .command("menu")
  .description("show every subject's ladder and where each child is")
  .option("-s, --subject <subject>", "only one subject")
  .option("--pdf", "also write a printable curriculum map")
  .action((o) => runMenu(g().config, o));

program
  .command("set <child> <subject>")
  .description("choose level / difficulty / style for a child's subject (adds the subject if new)")
  .option("-l, --level <id>", "ladder level id, e.g. M-ADD10")
  .option("-d, --difficulty <1-10>", "difficulty knob")
  .option("--style <style>", "kumon | rsm | mixed")
  .option("--per-day <n>", "sheets per day")
  .option("--off", "remove this subject")
  .action((child, subject, o) => runSet(g().config, child, subject, o));

program
  .command("generate")
  .description("build PDFs of worksheets (+ answer keys)")
  .option("--child <id>", "only this child")
  .option("--days <n>", "how many days of sheets", "5")
  .option("--start <YYYY-MM-DD>", "first date printed on sheets")
  .option("--subjects <list>", "comma list, e.g. math,chinese")
  .option("--html", "also save the HTML")
  .option("--dry-run", "list sheets without writing anything")
  .option("--redo", "regenerate sheets already made for these dates (keeps sheet numbers)")
  .action((o) => runGenerate({ config: g().config, dataDir: g().data, child: o.child, days: Number(o.days), start: o.start, subjects: o.subjects, html: o.html, dryRun: o.dryRun, redo: o.redo }));

program
  .command("review <child> <photos...>")
  .description("grade photos of a completed sheet with Claude, give feedback, adapt next sheets")
  .option("--sheet <code>", "sheet code if the photo header is unreadable")
  .option("--apply", "apply the suggested difficulty / level change to the config")
  .action((child, photos, o) => runReview(child, photos, { config: g().config, dataDir: g().data, sheet: o.sheet, apply: o.apply }));

program
  .command("feedback-import <child> <json>")
  .description("import a review JSON (e.g. written by Claude Code from photos shared in chat)")
  .option("--sheet <code>", "override the sheet code in the JSON")
  .option("--apply", "apply the suggested change")
  .action((child, json, o) => runFeedbackImport(child, json, { config: g().config, dataDir: g().data, sheet: o.sheet, apply: o.apply }));

program
  .command("record <child> <code> <score> [minutes]")
  .description('log a hand-graded score, e.g. record older "M-ADD10 · 003" 18/20 7')
  .action((child, code, score, minutes) => runRecord({ config: g().config, dataDir: g().data }, child, code, score, minutes));

program
  .command("status [child]")
  .description("levels, recent scores, focus items and move-up suggestions")
  .action((child) => runStatus({ config: g().config, dataDir: g().data }, child));

program
  .command("binder [child]")
  .description("print binder cover, section dividers (curriculum steps) and progress logs")
  .action(async (child) => {
    await runBinder({ config: g().config, dataDir: g().data }, child);
  });

program
  .command("advance <child> <subject>")
  .description("move a child to the next level on the ladder")
  .action((child, subject) => runAdvance(g().config, child, subject));

try {
  await program.parseAsync();
} catch (error) {
  log.error((error as Error).message);
  process.exitCode = 1;
}
