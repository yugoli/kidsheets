import { execFile } from "node:child_process";
import { mkdir, open, readFile, rm, stat, type FileHandle } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { claudeClientOrUndefined } from "../ai/services.js";
import { loadFamilyConfig } from "../core/config.js";
import { html } from "../core/html.js";
import { log } from "../core/log.js";
import type { Child, FamilyConfig, SubjectId } from "../core/schema.js";
import { binderNumber } from "../curriculum/binder.js";
import { autoAdjust, recordReview } from "../grading.js";
import { archivePhoto, expandHome, listInbox, preparePhoto, waitForSettled } from "../photos.js";
import { createProgressStore, type ProgressStore } from "../progress/store.js";
import { feedbackCard } from "../review/apply.js";
import { loadCorrections, recentCorrectionHints, type Correction } from "../review/fix.js";
import { gradeSheet, identifyPhoto, loadPhoto } from "../review/review.js";
import { htmlDocument } from "../render/layout.js";
import { createPdfRenderer, type PdfRenderer } from "../render/pdf.js";
import type { MessagesClient } from "../ai/claude.js";
import { today } from "./generate.js";
import { collectUsage, withUsage } from "../usage/log.js";
import { createPhotoIndex, photoHash } from "../photo-index.js";
import { callsLine } from "../usage/summary.js";

const runExec = promisify(execFile);

/** Best-effort macOS notification when inbox photos couldn't be matched, so failures don't hide until Sunday. */
async function notifyUnmatched(failed: readonly { readonly file: string; readonly reason: string }[]): Promise<void> {
  if (failed.length === 0 || process.platform !== "darwin" || process.env.VITEST) return;
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const body =
    failed.length === 1
      ? `${failed[0]!.file}: ${failed[0]!.reason}`
      : `${failed.length} photos moved to data/photos/unmatched (e.g. ${failed[0]!.file})`;
  await runExec("/usr/bin/osascript", ["-e", `display notification "${esc(body)}" with title "kidsheets — photo needs a look"`]).catch(() => undefined);
}

export interface GradeOptions {
  readonly config: string;
  readonly dataDir: string;
  /** Override the inbox folder from the config. */
  readonly inbox?: string;
  /** Injected for tests; defaults to a client built from .env credentials. */
  readonly client?: MessagesClient;
}

/** A lock with no readable pid older than this is treated as abandoned. */
const UNREADABLE_LOCK_MAX_AGE_MS = 2 * 60 * 60_000;

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** True when the existing lock was left by a run that is gone (killed, crashed, machine slept mid-run). */
async function lockIsStale(lock: string): Promise<boolean> {
  try {
    const pid = Number.parseInt((await readFile(lock, "utf8")).trim(), 10);
    if (Number.isInteger(pid) && pid > 0) return !pidAlive(pid);
    const { mtimeMs } = await stat(lock);
    return Date.now() - mtimeMs > UNREADABLE_LOCK_MAX_AGE_MS;
  } catch {
    return false; // vanished or unreadable right now: let the owner finish
  }
}

async function acquire(lock: string): Promise<FileHandle | undefined> {
  try {
    return await open(lock, "wx");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  if (!(await lockIsStale(lock))) return undefined;
  log.info("Removing a stale grading lock left by an earlier run.");
  await rm(lock, { force: true });
  try {
    return await open(lock, "wx");
  } catch {
    return undefined; // another run grabbed it first
  }
}

/** One grader at a time (launchd can fire again while a batch is running). */
export async function withLock<T>(dataDir: string, fn: () => Promise<T>): Promise<T | undefined> {
  await mkdir(dataDir, { recursive: true });
  const lock = join(dataDir, ".grade.lock");
  const handle = await acquire(lock);
  if (!handle) {
    log.info("Another grading run is in progress — skipping.");
    return undefined;
  }
  try {
    await handle.write(String(process.pid));
    return await fn();
  } finally {
    await handle.close();
    await rm(lock, { force: true });
  }
}

interface Graded {
  readonly child: Child;
  readonly subject: SubjectId;
  readonly code: string;
}

async function gradeOne(
  path: string,
  deps: { client: MessagesClient; config: FamilyConfig; store: ProgressStore; renderer?: PdfRenderer; dataDir: string; date: string; batch: boolean; corrections: readonly Correction[] },
): Promise<Graded> {
  const { client, config, store, date } = deps;
  const workDir = join(deps.dataDir, ".tmp");
  const prepared = await preparePhoto(path, workDir);
  const id = await identifyPhoto(client, prepared, workDir);
  const photo = await loadPhoto(prepared);
  if (!id.sheetCode) throw new Error("could not read the sheet code in the header");
  const child = config.children.find((c) => c.id === id.childId) ?? (config.children.length === 1 ? config.children[0] : undefined);
  if (!child) throw new Error(`could not tell whose sheet this is (header says kid:${id.childId ?? "?"})`);
  const record = await store.findSheet(child.id, id.sheetCode);
  if (!record) throw new Error(`no saved answer key for ${child.id} ${id.sheetCode}`);

  const hints = recentCorrectionHints(deps.corrections, child.id, record.subject);
  const review = await withUsage({ tags: { childId: child.id, sheetCode: record.code } }, () =>
    gradeSheet(client, { photos: [photo], record, childName: child.name, age: child.age, cacheSystem: deps.batch, hints }),
  );
  await recordReview(store, record, review, date);
  const no = binderNumber(record.subject, record.code);
  const gradedDir = join(deps.dataDir, "photos", "graded", child.id);
  // Archive the compact 1600px JPEG when one was created (cuts storage ~90% & ensures browser-viewable JPEG),
  // removing the full-size inbox original once archived.
  if (prepared !== path) {
    await archivePhoto(prepared, gradedDir, `${date}_${no}`);
    await rm(path, { force: true });
  } else {
    await archivePhoto(path, gradedDir, `${date}_${no}`);
  }

  if (deps.renderer) {
    const card = htmlDocument("Feedback", html`<section class="sheet">${feedbackCard(child, record, review)}</section>`, config.output.paper, config.output.printer);
    await deps.renderer.render(card, join(config.output.dir, child.id, "feedback", `${date}_${no}.pdf`), config.output.paper);
  }
  log.info(`✔ ${child.name} ${no} ${record.title}: ${review.correct}/${review.total} ${"⭐".repeat(review.stars)}${review.focusAdd.length ? `  (practice next: ${review.focusAdd.join(", ")})` : ""}`);
  return { child, subject: record.subject, code: record.code };
}

/** Grade every settled photo in the inbox, then make steady difficulty/level adjustments. */
export async function runGrade(opts: GradeOptions): Promise<void> {
  const config = await loadFamilyConfig(opts.config);
  const inbox = expandHome(opts.inbox ?? config.review.inbox);
  await withLock(opts.dataDir, async () => {
    await waitForSettled(inbox);
    const photos = await listInbox(inbox);
    if (photos.length === 0) {
      log.info(`No new photos in ${inbox}`);
      return;
    }
    const client = opts.client ?? claudeClientOrUndefined();
    if (!client) throw new Error("Grading needs ANTHROPIC_API_KEY in .env");
    const store = createProgressStore(opts.dataDir);
    const renderer = config.output.feedbackCards ? await createPdfRenderer() : undefined;
    const date = today();
    const graded: Graded[] = [];
    const failed: { file: string; reason: string }[] = [];
    const index = createPhotoIndex(opts.dataDir);
    const corrections = await loadCorrections(opts.dataDir);
    try {
      for (const path of photos) {
        try {
          const hash = await photoHash(path);
          const seen = await index.find(hash);
          if (seen) {
            log.info(`↺ ${basename(path)} is the same photo graded on ${seen.date} (${seen.code}) — skipped, no API call`);
            await archivePhoto(path, join(opts.dataDir, "photos", "duplicates"), `${date}_duplicate`, `same as ${seen.childId} ${seen.code} graded ${seen.date}`);
            continue;
          }
          const result = await collectUsage(
            { job: "grade", photo: basename(path) },
            () => gradeOne(path, { client, config, store, renderer, dataDir: opts.dataDir, date, batch: photos.length > 1, corrections }),
            (calls) => calls.length && log.info(`  ${callsLine(calls)}`),
          );
          await index.add(hash, { date, childId: result.child.id, code: result.code });
          graded.push(result);
        } catch (error) {
          const reason = (error as Error).message;
          log.warn(`${path}: ${reason} — moved to data/photos/unmatched`);
          failed.push({ file: basename(path), reason });
          await archivePhoto(path, join(opts.dataDir, "photos", "unmatched"), `${date}_unmatched`, reason).catch(() => undefined);
        }
      }
    } finally {
      await renderer?.close();
      // Resized photos and header crops made for this run.
      await rm(join(opts.dataDir, ".tmp"), { recursive: true, force: true });
    }
    await notifyUnmatched(failed);
    for (const child of config.children) {
      const subjects = graded.filter((g) => g.child.id === child.id).map((g) => g.subject);
      if (subjects.length === 0) continue;
      const changes = await autoAdjust({ configPath: opts.config, store, child, subjects, apply: config.review.autoApply, date });
      changes.forEach((c) =>
        log.info(`${c.applied ? "⚙ Adjusted" : "💡 Suggested"} ${child.name} ${c.subject}: ${c.from.level} d${c.from.difficulty} → ${c.to.level} d${c.to.difficulty} (${c.reason})`),
      );
    }
    log.info(`Graded ${graded.length}/${photos.length} photo(s).`);
  });
}
