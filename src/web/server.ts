import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { z } from "zod";
import type { MessagesClient } from "../ai/claude.js";
import { claudeClientOrUndefined, hasClaudeCredentials } from "../ai/services.js";
import { runGradeFix } from "../commands/grade-fix.js";
import { runGenerate, today } from "../commands/generate.js";
import { formatBytes, photoStorageStats, prunePhotos } from "../commands/prune.js";
import { usageLogPath } from "../commands/usage.js";
import { loadFamilyConfig } from "../core/config.js";
import { editSubjectFile, type SubjectPatch } from "../core/config-edit.js";
import { createMutex, withFileLock } from "../core/lock.js";
import { Style, SubjectId, SUBJECTS } from "../core/schema.js";
import { binderNumber, SECTIONS } from "../curriculum/binder.js";
import { getLevel, LADDERS } from "../curriculum/ladders.js";
import { autoAdjust, recordReview } from "../grading.js";
import { addDays, buildPacket } from "../packet.js";
import { createPhotoIndex, photoHash } from "../photo-index.js";
import { archivePhoto, expandHome, listUnmatched, preparePhoto } from "../photos.js";
import { createProgressStore, subjectProgress, suggest, updateFocus } from "../progress/store.js";
import { htmlDocument, renderSheet } from "../render/layout.js";
import { loadCorrections, recentCorrectionHints } from "../review/fix.js";
import { gradeSheet, identifyPhoto, loadPhoto, normalizeCode } from "../review/review.js";
import { loadUsage, withUsage } from "../usage/log.js";
import { summarizeUsage } from "../usage/summary.js";
import { clearSessionCookie, isAuthenticated, issueSessionCookie, renderLoginPage, verifyPasscode } from "./auth.js";
import { renderWebUi } from "./ui.js";

export interface WebServerOptions {
  readonly configPath: string;
  readonly dataDir: string;
  /** Optional shared family passcode; when set, all pages & APIs require sign-in. */
  readonly passcode?: string;
  /** Injected for tests; defaults to a client built from .env credentials. */
  readonly client?: MessagesClient;
}

const MIME: Readonly<Record<string, string>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};
const UPLOAD_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
const ALLOWED_BUCKETS = new Set(["graded", "unmatched", "duplicates"]);
const MAX_BODY_BYTES = 16 * 1024 * 1024; // allows base64 phone photo uploads

export interface WebRequest {
  readonly method: string;
  readonly url: string;
  readonly body?: unknown;
  readonly cookies?: string;
}

export interface WebResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Buffer | string;
}

const jsonRes = (status: number, body: unknown, extraHeaders: Record<string, string> = {}): WebResponse => ({
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  body: JSON.stringify(body),
});

const htmlRes = (html: string, status = 200): WebResponse => ({
  status,
  headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  body: html,
});

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.length;
    if (total > MAX_BODY_BYTES) throw new Error("Request body too large");
    chunks.push(b);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

/** Resolve a path strictly inside `baseDir`; returns undefined on any traversal attempt. */
export function safeSubpath(baseDir: string, relParts: readonly string[]): string | undefined {
  const root = resolve(baseDir);
  const full = resolve(root, ...relParts);
  const rel = relative(root, full);
  if (!rel || rel.startsWith("..") || rel.includes("..\\") || rel.includes("../") || full === root) return undefined;
  return full;
}

/** Map binder numbers (e.g. M06-003) to their archived photo URLs for one child. */
async function gradedPhotoMap(dataDir: string, childId: string): Promise<Map<string, string>> {
  const dir = join(dataDir, "photos", "graded", childId);
  const names = (await readdir(dir).catch(() => [] as string[]))
    .filter((n) => !n.startsWith(".") && !n.endsWith(".txt"))
    .sort();
  const map = new Map<string, string>();
  for (const name of names) {
    const stem = basename(name, extname(name));
    const m = /^\d{4}-\d{2}-\d{2}_([A-Z]\d{2}-\d{3}[A-Z]?)(?:_\d+)?$/.exec(stem);
    if (m) map.set(m[1]!, `/api/photo/graded/${encodeURIComponent(childId)}/${encodeURIComponent(name)}`);
  }
  return map;
}

const DATED_PDF = /^(\d{4}-\d{2}-\d{2})(.*)\.pdf$/i;

/** Within one date: the full packet, then subject-only packets, then answer keys. */
function pdfRank(rest: string): number {
  if (/-answers$/i.test(rest)) return 2;
  return rest ? 1 : 0;
}

function comparePdfNames(a: string, b: string): number {
  const ma = DATED_PDF.exec(a);
  const mb = DATED_PDF.exec(b);
  if (ma && mb) return mb[1]!.localeCompare(ma[1]!) || pdfRank(ma[2]!) - pdfRank(mb[2]!) || a.localeCompare(b);
  if (ma || mb) return ma ? -1 : 1; // dated packets before binder pages and other extras
  return a.localeCompare(b);
}

/** Every generated PDF for one child: newest day first, worksheets before their answer keys, undated extras last. */
export async function listPdfs(outputDir: string, childId: string): Promise<{ filename: string; url: string }[]> {
  const dir = join(outputDir, childId);
  const names = (await readdir(dir).catch(() => [] as string[]))
    .filter((n) => !n.startsWith(".") && n.toLowerCase().endsWith(".pdf"))
    .sort(comparePdfNames);
  return names.map((filename) => ({ filename, url: `/api/pdf/${encodeURIComponent(childId)}/${encodeURIComponent(filename)}` }));
}

async function buildState(opts: WebServerOptions) {
  const config = await loadFamilyConfig(opts.configPath);
  const store = createProgressStore(opts.dataDir);
  const [progress, adjustments, corrections, usageEntries, unmatched, storage] = await Promise.all([
    store.load(),
    store.loadAdjustments(),
    loadCorrections(opts.dataDir),
    loadUsage(usageLogPath(opts.dataDir)),
    listUnmatched(opts.dataDir),
    photoStorageStats(opts.dataDir),
  ]);

  const end = today();
  const start = addDays(end, -29);
  const usage = summarizeUsage(usageEntries, { start, end }, corrections);

  const children = [];
  const allReviews = [];

  for (const child of config.children) {
    const [sheets, reviews, photoMap, pdfs] = await Promise.all([
      store.listSheets(child.id),
      store.listReviews(child.id),
      gradedPhotoMap(opts.dataDir, child.id),
      listPdfs(config.output.dir, child.id),
    ]);
    const sheetByCode = new Map(sheets.map((s) => [s.code, s]));

    const openSubjects = SUBJECTS.filter((s) => child.subjects[s]).map((subject) => {
      const cfg = child.subjects[subject]!;
      const level = getLevel(subject, cfg.level);
      const sp = subjectProgress(progress, child.id, subject);
      return {
        subject,
        level: cfg.level,
        title: level.title,
        difficulty: cfg.difficulty,
        style: cfg.style,
        sheetsPerDay: cfg.sheetsPerDay,
        counter: sp.counters[cfg.level] ?? 0,
        focus: sp.focus,
        recentScores: sp.scores.slice(-5),
        suggestion: suggest(sp, cfg.level, level.targetMinutes),
      };
    });

    children.push({
      id: child.id,
      name: child.name,
      age: child.age,
      reads: child.reads,
      subjects: openSubjects,
      pdfs,
      sheets: [...sheets]
        .sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code))
        .slice(0, 120)
        .map((s) => ({ code: s.code, binderNo: binderNumber(s.subject, s.code), subject: s.subject, title: s.title, date: s.date })),
    });

    for (const r of reviews) {
      const rec = sheetByCode.get(r.code);
      const binderNo = binderNumber(r.subject, r.code);
      const sp = subjectProgress(progress, child.id, r.subject);
      allReviews.push({
        key: `${child.id}|${r.code}`,
        childName: child.name,
        binderNo,
        title: rec?.title ?? r.code,
        answers: rec?.answers ?? [],
        photoUrl: photoMap.get(binderNo) ?? null,
        currentFocus: sp.focus,
        ...r,
      });
    }
  }

  allReviews.sort((a, b) => b.gradedAt.localeCompare(a.gradedAt) || b.binderNo.localeCompare(a.binderNo));

  return {
    children,
    reviews: allReviews,
    unmatched: unmatched.map((u) => ({ ...u, photoUrl: `/api/photo/unmatched/${encodeURIComponent(u.filename)}` })),
    adjustments: [...adjustments].reverse().slice(0, 30),
    ladders: Object.fromEntries(SUBJECTS.map((s) => [s, LADDERS[s].map((l) => ({ id: l.id, title: l.title, skill: l.skill }))])),
    sections: SECTIONS,
    usage,
    storage,
    hasClaude: Boolean(opts.client) || hasClaudeCredentials(),
    authEnabled: Boolean(opts.passcode),
  };
}

const LoginBody = z.object({ passcode: z.string() });
const GradeFixBody = z.object({
  childId: z.string().min(1),
  code: z.string().min(1),
  right: z.array(z.number().int().min(1)).optional(),
  wrong: z.array(z.number().int().min(1)).optional(),
  score: z.string().optional(),
  dropFocus: z.array(z.string()).optional(),
  note: z.string().optional(),
});

const SubjectUpdateBody = z.object({
  childId: z.string().min(1),
  subject: SubjectId,
  level: z.string().optional(),
  difficulty: z.number().int().min(1).max(10).optional(),
  style: Style.optional(),
  sheetsPerDay: z.number().int().min(1).max(10).optional(),
  off: z.boolean().optional(),
});

const FocusDropBody = z.object({
  childId: z.string().min(1),
  subject: SubjectId,
  token: z.string().min(1),
});

const GenerateBody = z.object({
  childId: z.string().min(1),
  days: z.number().int().min(1).max(14).default(1),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  subjects: z.array(SubjectId).optional(),
  redo: z.boolean().optional(),
});

const UploadBody = z.object({
  filename: z.string().min(1).max(160),
  dataBase64: z.string().min(16),
  gradeNow: z.boolean().default(true),
});

const UnmatchedDismissBody = z.object({ filename: z.string().min(1) });
const UnmatchedGradeBody = z.object({ filename: z.string().min(1), childId: z.string().min(1), sheetCode: z.string().min(1) });
const PruneBody = z.object({ days: z.number().min(0), includeUnmatched: z.boolean().optional(), dryRun: z.boolean().optional() });

async function servePhoto(opts: WebServerOptions, parts: readonly string[]): Promise<WebResponse> {
  const [bucket, ...rest] = parts;
  if (!bucket || !ALLOWED_BUCKETS.has(bucket) || rest.length === 0) return jsonRes(404, { error: "Photo not found" });
  const target = safeSubpath(join(opts.dataDir, "photos", bucket), rest);
  if (!target) return jsonRes(400, { error: "Invalid photo path" });
  const info = await stat(target).catch(() => undefined);
  if (!info?.isFile()) return jsonRes(404, { error: "Photo not found" });
  const ext = extname(target).toLowerCase();
  if (ext === ".heic" || ext === ".heif") {
    const workDir = join(opts.dataDir, ".tmp", "web-preview");
    const converted = await preparePhoto(target, workDir);
    return { status: 200, headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300" }, body: await readFile(converted) };
  }
  const mime = MIME[ext];
  if (!mime) return jsonRes(415, { error: "Unsupported photo format" });
  return { status: 200, headers: { "Content-Type": mime, "Cache-Control": "private, max-age=300" }, body: await readFile(target) };
}

async function servePdf(opts: WebServerOptions, childId: string, filename: string): Promise<WebResponse> {
  if (!childId || !filename || !filename.toLowerCase().endsWith(".pdf")) return jsonRes(404, { error: "PDF not found" });
  const config = await loadFamilyConfig(opts.configPath);
  const target = safeSubpath(join(config.output.dir, childId), [filename]);
  if (!target) return jsonRes(400, { error: "Invalid PDF path" });
  const info = await stat(target).catch(() => undefined);
  if (!info?.isFile()) return jsonRes(404, { error: "PDF not found" });
  const safeName = basename(target).replace(/[^A-Za-z0-9._-]+/g, "_");
  return {
    status: 200,
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${safeName}"`, "Cache-Control": "no-store" },
    body: await readFile(target),
  };
}

/** Pure HTTP request router (no socket required — directly testable and reusable in Next.js later). */
export function createWebHandler(opts: WebServerOptions): (req: WebRequest) => Promise<WebResponse> {
  const mutex = createMutex();
  const withWriteLock = <T>(fn: () => Promise<T>) =>
    mutex(async () => {
      const res = await withFileLock(join(opts.dataDir, ".write.lock"), fn, { waitMs: 10_000, label: "studio" });
      return res as T;
    });

  return async (req) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const method = req.method || "GET";
      const pathname = url.pathname;

      // Public endpoints (health & login)
      if (method === "GET" && pathname === "/health") return jsonRes(200, { ok: true });
      if (method === "GET" && pathname === "/login") {
        if (!opts.passcode || isAuthenticated(req.cookies, opts.passcode)) {
          return { status: 302, headers: { Location: "/" }, body: "" };
        }
        return htmlRes(renderLoginPage());
      }
      if (method === "POST" && pathname === "/api/login") {
        if (!opts.passcode) return jsonRes(200, { ok: true });
        const { passcode } = LoginBody.parse(req.body ?? {});
        if (!verifyPasscode(passcode, opts.passcode)) return jsonRes(401, { error: "Wrong passcode" });
        return jsonRes(200, { ok: true }, { "Set-Cookie": issueSessionCookie(opts.passcode) });
      }
      if (method === "POST" && pathname === "/api/logout") {
        return jsonRes(200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
      }

      // Auth gate when STUDIO_PASSCODE is configured
      if (opts.passcode && !isAuthenticated(req.cookies, opts.passcode)) {
        if (method === "GET" && pathname === "/") return { status: 302, headers: { Location: "/login" }, body: "" };
        return jsonRes(401, { error: "Sign in required" });
      }

      if (method === "GET" && pathname === "/") return htmlRes(renderWebUi());
      if (method === "GET" && pathname === "/api/state") return jsonRes(200, await buildState(opts));

      if (method === "GET" && pathname.startsWith("/api/photo/")) {
        const segments = pathname
          .slice("/api/photo/".length)
          .split("/")
          .filter(Boolean)
          .map((s) => decodeURIComponent(s));
        return await servePhoto(opts, segments);
      }

      if (method === "GET" && pathname.startsWith("/api/pdf/")) {
        const segments = pathname
          .slice("/api/pdf/".length)
          .split("/")
          .filter(Boolean)
          .map((s) => decodeURIComponent(s));
        if (segments.length !== 2) return jsonRes(404, { error: "PDF not found" });
        return await servePdf(opts, segments[0]!, segments[1]!);
      }

      if (method === "GET" && pathname === "/api/preview") {
        const childId = url.searchParams.get("child");
        const subjectParam = url.searchParams.get("subject");
        const config = await loadFamilyConfig(opts.configPath);
        const child = config.children.find((c) => c.id === childId);
        if (!child) return jsonRes(404, { error: `Unknown child "${childId ?? ""}"` });
        const subjects = subjectParam ? [SubjectId.parse(subjectParam)] : undefined;
        const progress = await createProgressStore(opts.dataDir).load();
        const packet = await buildPacket({ config, child, progress, days: 1, startDate: today(), ai: {}, subjects });
        const ref = { id: child.id, name: child.name, age: child.age, reads: child.reads };
        const doc = htmlDocument(
          `${child.name} preview`,
          packet.sheets.map(({ sheet, date }) => renderSheet(ref, sheet, date)),
          config.output.paper,
          config.output.printer,
        );
        return htmlRes(doc);
      }

      if (method === "POST" && pathname === "/api/grade-fix") {
        const body = GradeFixBody.parse(req.body ?? {});
        await withWriteLock(() =>
          runGradeFix(body.childId, body.code, {
            config: opts.configPath,
            dataDir: opts.dataDir,
            right: body.right?.length ? body.right.join(",") : undefined,
            wrong: body.wrong?.length ? body.wrong.join(",") : undefined,
            score: body.score,
            dropFocus: body.dropFocus?.length ? body.dropFocus.join(",") : undefined,
            note: body.note,
          }),
        );
        return jsonRes(200, { ok: true });
      }

      if (method === "POST" && pathname === "/api/subject") {
        const body = SubjectUpdateBody.parse(req.body ?? {});
        await withWriteLock(async () => {
          if (body.off) {
            await editSubjectFile(opts.configPath, body.childId, body.subject, null);
          } else {
            const patch: SubjectPatch = {
              level: body.level ? getLevel(body.subject, body.level.toUpperCase()).id : undefined,
              difficulty: body.difficulty,
              style: body.style,
              sheetsPerDay: body.sheetsPerDay,
            };
            await editSubjectFile(opts.configPath, body.childId, body.subject, patch);
          }
        });
        return jsonRes(200, { ok: true });
      }

      if (method === "POST" && pathname === "/api/focus/drop") {
        const body = FocusDropBody.parse(req.body ?? {});
        await withWriteLock(async () => {
          const store = createProgressStore(opts.dataDir);
          await store.save(updateFocus(await store.load(), body.childId, body.subject, [], [body.token]));
        });
        return jsonRes(200, { ok: true });
      }

      if (method === "POST" && pathname === "/api/generate") {
        const body = GenerateBody.parse(req.body ?? {});
        const generated = await withWriteLock(() =>
          runGenerate({
            config: opts.configPath,
            dataDir: opts.dataDir,
            child: body.childId,
            days: body.days,
            start: body.start,
            subjects: body.subjects?.length ? body.subjects.join(",") : undefined,
            redo: body.redo,
          }),
        );
        const first = generated[0];
        if (!first) return jsonRes(400, { error: "No sheets generated" });
        const filename = basename(first.pdfPath);
        return jsonRes(200, {
          ok: true,
          filename,
          pdfUrl: `/api/pdf/${encodeURIComponent(first.childId)}/${encodeURIComponent(filename)}`,
          sheets: first.sheets,
          warnings: first.warnings,
        });
      }

      if (method === "POST" && pathname === "/api/upload") {
        const body = UploadBody.parse(req.body ?? {});
        const rawExt = extname(body.filename).toLowerCase();
        const ext = UPLOAD_EXT.has(rawExt) ? rawExt : ".jpg";
        const b64 = body.dataBase64.replace(/^data:[^;]+;base64,/, "");
        const buf = Buffer.from(b64, "base64");
        if (buf.length < 32) return jsonRes(400, { error: "Uploaded image is empty or corrupted" });

        const result = await withWriteLock(async () => {
          const config = await loadFamilyConfig(opts.configPath);
          const client = body.gradeNow ? (opts.client ?? claudeClientOrUndefined()) : undefined;
          const date = today();
          const safeStem = basename(body.filename, extname(body.filename)).replace(/[^A-Za-z0-9._-]+/g, "_") || "photo";

          // Queue to inbox when instant grading is off or no Anthropic key is configured.
          if (!client) {
            const inbox = expandHome(config.review.inbox);
            await mkdir(inbox, { recursive: true });
            const destName = `${date}_${safeStem}_${Date.now().toString(36)}${ext}`;
            await writeFile(join(inbox, destName), buf);
            return { status: "queued" as const, filename: destName };
          }

          const workDir = join(opts.dataDir, ".tmp", `upload-${Date.now().toString(36)}`);
          await mkdir(workDir, { recursive: true });
          const rawPath = join(workDir, `${safeStem}${ext}`);
          await writeFile(rawPath, buf);
          const index = createPhotoIndex(opts.dataDir);
          const store = createProgressStore(opts.dataDir);
          try {
            const hash = await photoHash(rawPath);
            const seen = await index.find(hash);
            if (seen) return { status: "duplicate" as const, childId: seen.childId, code: seen.code, date: seen.date };

            const prepared = await preparePhoto(rawPath, workDir);
            const id = await withUsage({ tags: { job: "web-upload", photo: body.filename } }, () => identifyPhoto(client, prepared, workDir));
            if (!id.sheetCode) throw new Error("could not read the sheet code in the header");
            const child = config.children.find((c) => c.id === id.childId) ?? (config.children.length === 1 ? config.children[0] : undefined);
            if (!child) throw new Error(`could not tell whose sheet this is (header says kid:${id.childId ?? "?"})`);
            const record = await store.findSheet(child.id, id.sheetCode);
            if (!record) throw new Error(`no saved answer key for ${child.id} ${id.sheetCode}`);

            const photo = await loadPhoto(prepared);
            const hints = recentCorrectionHints(await loadCorrections(opts.dataDir), child.id, record.subject);
            const review = await withUsage({ tags: { job: "web-upload", photo: body.filename, childId: child.id, sheetCode: record.code } }, () =>
              gradeSheet(client, { photos: [photo], record, childName: child.name, age: child.age, hints }),
            );
            await recordReview(store, record, review, date);
            const no = binderNumber(record.subject, record.code);
            await archivePhoto(prepared, join(opts.dataDir, "photos", "graded", child.id), `${date}_${no}`);
            await index.add(hash, { date, childId: child.id, code: record.code });
            const changes = await autoAdjust({ configPath: opts.configPath, store, child, subjects: [record.subject], apply: config.review.autoApply, date });
            return {
              status: "graded" as const,
              childId: child.id,
              childName: child.name,
              binderNo: no,
              code: record.code,
              correct: review.correct,
              total: review.total,
              stars: review.stars,
              kidFeedback: review.kidFeedback,
              adjusted: changes.length > 0,
            };
          } catch (err) {
            const reason = (err as Error).message;
            const archived = await archivePhoto(rawPath, join(opts.dataDir, "photos", "unmatched"), `${date}_unmatched`, reason);
            return { status: "unmatched" as const, filename: basename(archived), reason };
          } finally {
            await rm(workDir, { recursive: true, force: true });
          }
        });
        return jsonRes(200, result);
      }

      if (method === "POST" && pathname === "/api/unmatched/dismiss") {
        const { filename } = UnmatchedDismissBody.parse(req.body ?? {});
        if (filename.includes("/") || filename.includes("\\")) return jsonRes(400, { error: "Invalid filename" });
        const target = safeSubpath(join(opts.dataDir, "photos", "unmatched"), [filename]);
        if (!target) return jsonRes(400, { error: "Invalid filename" });
        await withWriteLock(async () => {
          await rm(target, { force: true });
          await rm(`${target}.txt`, { force: true });
        });
        return jsonRes(200, { ok: true });
      }

      if (method === "POST" && pathname === "/api/unmatched/grade") {
        const { filename, childId, sheetCode } = UnmatchedGradeBody.parse(req.body ?? {});
        if (filename.includes("/") || filename.includes("\\")) return jsonRes(400, { error: "Invalid filename" });
        const client = opts.client ?? claudeClientOrUndefined();
        if (!client) return jsonRes(400, { error: "ANTHROPIC_API_KEY is not set in .env" });
        const target = safeSubpath(join(opts.dataDir, "photos", "unmatched"), [filename]);
        if (!target || !(await stat(target).catch(() => undefined))?.isFile()) return jsonRes(404, { error: "Unmatched photo not found" });

        const out = await withWriteLock(async () => {
          const config = await loadFamilyConfig(opts.configPath);
          const child = config.children.find((c) => c.id === childId);
          if (!child) throw new Error(`No child "${childId}"`);
          const store = createProgressStore(opts.dataDir);
          const record = await store.findSheet(child.id, normalizeCode(sheetCode));
          if (!record) throw new Error(`No saved sheet "${sheetCode}" for ${child.id}`);
          const workDir = join(opts.dataDir, ".tmp", "web-grade");
          const date = today();
          try {
            const hash = await photoHash(target);
            const prepared = await preparePhoto(target, workDir);
            const photo = await loadPhoto(prepared);
            const hints = recentCorrectionHints(await loadCorrections(opts.dataDir), child.id, record.subject);
            const review = await withUsage({ tags: { job: "web-grade", photo: filename, childId: child.id, sheetCode: record.code } }, () =>
              gradeSheet(client, { photos: [photo], record, childName: child.name, age: child.age, hints }),
            );
            await recordReview(store, record, review, date);
            const no = binderNumber(record.subject, record.code);
            const gradedDir = join(opts.dataDir, "photos", "graded", child.id);
            if (prepared !== target) {
              await archivePhoto(prepared, gradedDir, `${date}_${no}`);
              await rm(target, { force: true });
            } else {
              await archivePhoto(target, gradedDir, `${date}_${no}`);
            }
            await rm(`${target}.txt`, { force: true });
            await createPhotoIndex(opts.dataDir).add(hash, { date, childId: child.id, code: record.code });
            await autoAdjust({ configPath: opts.configPath, store, child, subjects: [record.subject], apply: config.review.autoApply, date });
            return { ok: true, binderNo: no, correct: review.correct, total: review.total };
          } finally {
            await rm(workDir, { recursive: true, force: true });
          }
        });
        return jsonRes(200, out);
      }

      if (method === "POST" && pathname === "/api/prune") {
        const body = PruneBody.parse(req.body ?? {});
        const resPrune = await withWriteLock(() =>
          prunePhotos({ dataDir: opts.dataDir, days: body.days, includeUnmatched: body.includeUnmatched, dryRun: body.dryRun }),
        );
        return jsonRes(200, { ...resPrune, formatted: formatBytes(resPrune.bytes) });
      }

      return jsonRes(404, { error: "Not found" });
    } catch (error) {
      const msg = error instanceof z.ZodError ? error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (error as Error).message;
      return jsonRes(400, { error: msg });
    }
  };
}

/** Create the local HTTP server (call `.listen(port, host)` to start). */
export function createWebServer(opts: WebServerOptions): Server {
  const handle = createWebHandler(opts);
  return createServer(async (req, res: ServerResponse) => {
    try {
      const method = req.method ?? "GET";
      const body = method === "POST" ? await readJsonBody(req) : undefined;
      const out = await handle({ method, url: req.url ?? "/", body, cookies: req.headers.cookie });
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    } catch (error) {
      const out = jsonRes(400, { error: (error as Error).message });
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    }
  });
}
