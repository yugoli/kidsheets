#!/usr/bin/env node
import { Command } from "commander";
import { loadEnv } from "./ai/services.js";
import { DEFAULT_CONFIG_PATH } from "./core/config.js";
import { log } from "./core/log.js";
import { DEFAULT_DATA_DIR } from "./progress/store.js";
import { runGenerate } from "./commands/generate.js";
import { runAdvance, runBinder, runInit, runMenu, runRecord, runSet, runStatus, readVersion } from "./commands/manage.js";
import { runFeedbackImport, runReview } from "./commands/review.js";
import { runGrade } from "./commands/grade.js";
import { runGradeFix } from "./commands/grade-fix.js";
import { runReport } from "./commands/report.js";
import { runPrune } from "./commands/prune.js";
import { runScheduleInstall, runScheduleUninstall } from "./commands/schedule.js";
import { runServe } from "./commands/serve.js";
import { runUsage, usageLogPath } from "./commands/usage.js";
import { setUsageLog } from "./usage/log.js";

loadEnv();

const program = new Command()
  .name("kidsheets")
  .description("Printable worksheet + coloring-sheet curriculum for kids (Kumon / Russian-math style)")
  .version(await readVersion())
  .option("-c, --config <path>", "family config", DEFAULT_CONFIG_PATH)
  .option("--data <dir>", "progress + answer-key store", DEFAULT_DATA_DIR);

const g = () => program.opts<{ config: string; data: string }>();

// Every Claude call made by any command is logged (model, tokens, cost, latency) to <data>/usage.jsonl.
program.hook("preAction", () => setUsageLog(usageLogPath(g().data)));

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
  .action(async (o) => {
    await runGenerate({ config: g().config, dataDir: g().data, child: o.child, days: Number(o.days), start: o.start, subjects: o.subjects, html: o.html, dryRun: o.dryRun, redo: o.redo });
  });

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
  .command("grade")
  .description("grade every new photo in the inbox, give feedback, and auto-adjust difficulty")
  .option("--inbox <dir>", "override the inbox folder from the config")
  .action((o) => runGrade({ config: g().config, dataDir: g().data, inbox: o.inbox }));

program
  .command("grade-fix <child> <sheet>")
  .description("correct Claude's grade for a sheet (binder number like M06-003, or sheet code); no options lists its items")
  .option("--score <n/total>", "the right score, e.g. 18/20")
  .option("--right <items>", "item numbers Claude marked wrong that are right, e.g. 3,7")
  .option("--wrong <items>", "item numbers Claude marked right that are wrong")
  .option("--drop-focus <items>", 'remove from the practice list, e.g. "7+5,b"')
  .option("--note <text>", "why (kept in the correction log)")
  .action((child, sheet, o) => runGradeFix(child, sheet, { config: g().config, dataDir: g().data, score: o.score, right: o.right, wrong: o.wrong, dropFocus: o.dropFocus, note: o.note }));

program
  .command("report")
  .description("weekly report with charts, insights and adjustments (PDF; --send emails it)")
  .option("--end <YYYY-MM-DD>", "last day of the week (default today)")
  .option("--send", "email it to report.to")
  .option("--to <emails>", "comma list, overrides report.to (e.g. a test to yourself)")
  .action((o) => runReport({ config: g().config, dataDir: g().data, end: o.end, send: o.send, to: o.to?.split(",").map((s: string) => s.trim()) }));

program
  .command("usage")
  .description("Claude API cost, models used, speed and reliability (from the call log)")
  .option("--days <n>", "how many days back, including today", "30")
  .option("--json", "machine-readable output")
  .action((o) => runUsage({ dataDir: g().data, days: Number(o.days), json: o.json }));

program
  .command("prune")
  .description("remove archived photos older than N days to save disk space")
  .option("--days <n>", "delete archived photos older than this many days", "90")
  .option("--include-unmatched", "also prune data/photos/unmatched/")
  .option("--dry-run", "show what would be removed without deleting anything")
  .action(async (o) => {
    await runPrune({ dataDir: g().data, days: Number(o.days), includeUnmatched: o.includeUnmatched, dryRun: o.dryRun });
  });

program
  .command("serve")
  .description("start the parent web UI (review photos, snap/upload sheets, fix grades, generate PDFs, edit levels)")
  .option("-p, --port <port>", "port to listen on", "3456")
  .option("--host <host>", "host to bind (default 127.0.0.1; use 0.0.0.0 with STUDIO_PASSCODE for home Wi-Fi)", "127.0.0.1")
  .option("--allow-no-auth", "allow binding to a non-localhost address without STUDIO_PASSCODE (not recommended)")
  .action((o) => runServe({ config: g().config, dataDir: g().data, port: Number(o.port), host: o.host, allowNoAuth: o.allowNoAuth }));

const schedule = program.command("schedule").description("background jobs on this Mac (launchd)");
schedule
  .command("install")
  .description("auto-grade on new photos + Sunday 6pm report email + always-on web studio")
  .option("--no-serve", "do not install the always-on web studio agent")
  .option("-p, --port <port>", "web studio port", "3456")
  .option("--host <host>", "web studio host (defaults to 0.0.0.0 when STUDIO_PASSCODE is set, else 127.0.0.1)")
  .action((o) => runScheduleInstall({ config: g().config, dataDir: g().data, serve: o.serve, port: Number(o.port), host: o.host }));
schedule.command("uninstall").description("remove the background jobs").action(() => runScheduleUninstall());

program
  .command("binder [child]")
  .description("print binder cover and section dividers (curriculum steps)")
  .action(async (child) => {
    await runBinder({ config: g().config }, child);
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
