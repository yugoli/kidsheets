import type { Correction } from "../review/fix.js";
import type { UsageEntry } from "./log.js";
import { PRICES_AS_OF } from "./pricing.js";

export interface UsageGroup {
  readonly key: string;
  readonly calls: number;
  readonly costUsd: number;
  /** Calls whose model had no known price (cost not counted). */
  readonly unpriced: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
  /** Output tokens per second across successful calls (includes thinking tokens). */
  readonly outTokPerSec: number | null;
  readonly errors: number;
  readonly refusals: number;
  readonly fallbacks: number;
}

export interface UsageSummary {
  readonly start: string;
  readonly end: string;
  readonly pricesAsOf: string;
  readonly total: UsageGroup;
  readonly byModel: readonly UsageGroup[];
  readonly byPurpose: readonly UsageGroup[];
  readonly byDay: readonly UsageGroup[];
  readonly photos: { readonly photos: number; readonly graded: number; readonly unreadable: number; readonly avgCostUsd: number | null; readonly avgCalls: number | null; readonly avgSeconds: number | null };
  readonly confidence: { readonly high: number; readonly medium: number; readonly low: number };
  /** Grader accuracy from grown-up corrections (`grade-fix`). */
  readonly accuracy: Accuracy;
}

type Level = "high" | "medium" | "low";
export interface Accuracy {
  readonly graded: number;
  readonly corrected: number;
  /** Share of graded sheets nobody had to fix. */
  readonly acceptedPct: number | null;
  /** Average |final − Claude's| score, in items, over corrected sheets. */
  readonly avgItemsOff: number | null;
  readonly byConfidence: Readonly<Record<Level, { graded: number; corrected: number }>>;
}

function accuracy(grades: readonly UsageEntry[], corrections: readonly Correction[]): Accuracy {
  const bySheet = new Map<string, Correction[]>();
  for (const c of [...corrections].sort((a, b) => a.ts.localeCompare(b.ts))) bySheet.set(c.code, [...(bySheet.get(c.code) ?? []), c]);
  const fixesFor = (e: UsageEntry) => (e.tags.sheetCode ? (bySheet.get(e.tags.sheetCode) ?? []).filter((c) => !e.tags.childId || c.childId === e.tags.childId) : []);
  const corrected = grades.filter((e) => fixesFor(e).length > 0);
  const off = corrected.map((e) => {
    const fixes = fixesFor(e);
    return Math.abs(fixes.at(-1)!.after.correct - fixes[0]!.before.correct);
  });
  const level = (l: Level) => {
    const g = grades.filter((e) => e.meta.confidence === l);
    return { graded: g.length, corrected: g.filter((e) => fixesFor(e).length > 0).length };
  };
  return {
    graded: grades.length,
    corrected: corrected.length,
    acceptedPct: grades.length ? Math.round(((grades.length - corrected.length) / grades.length) * 100) : null,
    avgItemsOff: off.length ? off.reduce((a, b) => a + b, 0) / off.length : null,
    byConfidence: { high: level("high"), medium: level("medium"), low: level("low") },
  };
}

function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!;
}

function group(key: string, entries: readonly UsageEntry[]): UsageGroup {
  const ok = entries.filter((e) => e.outcome === "ok");
  const latencies = ok.map((e) => e.latencyMs).sort((a, b) => a - b);
  const okSeconds = ok.reduce((n, e) => n + e.latencyMs, 0) / 1000;
  const okOut = ok.reduce((n, e) => n + e.outputTokens, 0);
  return {
    key,
    calls: entries.length,
    costUsd: entries.reduce((n, e) => n + (e.costUsd ?? 0), 0),
    unpriced: entries.filter((e) => e.costUsd === null).length,
    inputTokens: entries.reduce((n, e) => n + e.inputTokens, 0),
    outputTokens: entries.reduce((n, e) => n + e.outputTokens, 0),
    cacheReadTokens: entries.reduce((n, e) => n + e.cacheReadTokens, 0),
    p50Ms: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    outTokPerSec: okSeconds > 0 ? okOut / okSeconds : null,
    errors: entries.filter((e) => !["ok", "refusal"].includes(e.outcome)).length,
    refusals: entries.filter((e) => e.outcome === "refusal").length,
    fallbacks: entries.filter((e) => e.fallback).length,
  };
}

function groupBy(entries: readonly UsageEntry[], keyOf: (e: UsageEntry) => string): UsageGroup[] {
  const keys = [...new Set(entries.map(keyOf))];
  return keys.map((k) => group(k, entries.filter((e) => keyOf(e) === k))).sort((a, b) => b.calls - a.calls || a.key.localeCompare(b.key));
}

function photoStats(entries: readonly UsageEntry[]): UsageSummary["photos"] {
  const byPhoto = new Map<string, UsageEntry[]>();
  for (const e of entries) if (e.tags.photo) byPhoto.set(e.tags.photo, [...(byPhoto.get(e.tags.photo) ?? []), e]);
  const groups = [...byPhoto.values()];
  const n = groups.length;
  const graded = groups.filter((g) => g.some((e) => e.purpose === "grade" && e.outcome === "ok")).length;
  const unreadable = groups.filter((g) => g.some((e) => e.purpose === "identify" && e.meta.readable === false)).length;
  const cost = groups.reduce((t, g) => t + g.reduce((s, e) => s + (e.costUsd ?? 0), 0), 0);
  const ms = groups.reduce((t, g) => t + g.reduce((s, e) => s + e.latencyMs, 0), 0);
  return { photos: n, graded, unreadable, avgCostUsd: n ? cost / n : null, avgCalls: n ? entries.filter((e) => e.tags.photo).length / n : null, avgSeconds: n ? ms / n / 1000 : null };
}

/** Summarize calls whose local date falls in [start, end] (YYYY-MM-DD, inclusive). */
export function summarizeUsage(all: readonly UsageEntry[], window: { start: string; end: string }, corrections: readonly Correction[] = []): UsageSummary {
  const entries = all.filter((e) => e.day >= window.start && e.day <= window.end);
  const grades = entries.filter((e) => e.purpose === "grade" && e.outcome === "ok");
  const conf = (level: string) => grades.filter((e) => e.meta.confidence === level).length;
  return {
    ...window,
    pricesAsOf: PRICES_AS_OF,
    total: group("total", entries),
    byModel: groupBy(entries, (e) => e.model ?? "(failed)").sort((a, b) => Number(a.key === "(failed)") - Number(b.key === "(failed)")),
    byPurpose: groupBy(entries, (e) => e.purpose),
    byDay: groupBy(entries, (e) => e.day).sort((a, b) => a.key.localeCompare(b.key)),
    photos: photoStats(entries),
    confidence: { high: conf("high"), medium: conf("medium"), low: conf("low") },
    accuracy: accuracy(grades, corrections),
  };
}

export const usd = (n: number | null): string => (n === null ? "–" : n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const secs = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)}s`);
const kTok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

function table(title: string, rows: readonly UsageGroup[]): string[] {
  const head = [title, "calls", "cost", "in", "out", "p50", "p95", "out tok/s", "fallback", "fail"];
  const body = rows.map((g) => [g.key, String(g.calls), usd(g.costUsd) + (g.unpriced ? "*" : ""), kTok(g.inputTokens), kTok(g.outputTokens), secs(g.p50Ms), secs(g.p95Ms), g.outTokPerSec === null ? "–" : g.outTokPerSec.toFixed(0), String(g.fallbacks), String(g.errors + g.refusals)]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((r) => r[i]!.length)));
  const line = (r: readonly string[]) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ");
  return [line(head), ...body.map(line)];
}

export function accuracyLine(a: Accuracy): string {
  if (a.graded === 0) return "Grader accuracy: no graded sheets yet";
  const byConf = (["high", "medium", "low"] as const)
    .filter((l) => a.byConfidence[l].graded)
    .map((l) => `${l} ${a.byConfidence[l].corrected}/${a.byConfidence[l].graded} fixed`)
    .join(" · ");
  return `Grader accuracy: ${a.acceptedPct}% accepted as graded (${a.corrected} of ${a.graded} fixed with grade-fix${a.avgItemsOff === null ? "" : `, off by ${a.avgItemsOff.toFixed(1)} items on average`})${byConf ? ` — ${byConf}` : ""}`;
}

export function formatUsage(s: UsageSummary): string {
  const t = s.total;
  if (t.calls === 0) return `No Claude calls logged ${s.start} → ${s.end}.`;
  const p = s.photos;
  const lines = [
    `Claude usage ${s.start} → ${s.end}   (list prices as of ${s.pricesAsOf})`,
    `Total ${usd(t.costUsd)} · ${t.calls} calls · ${kTok(t.inputTokens)} in / ${kTok(t.outputTokens)} out · cache reads ${kTok(t.cacheReadTokens)}`,
    "",
    ...(p.photos
      ? [`Photos: ${p.photos} · graded ${p.graded} · unreadable header ${p.unreadable} · ${usd(p.avgCostUsd)}/photo · ${p.avgCalls?.toFixed(1)} calls/photo · ${p.avgSeconds?.toFixed(1)}s/photo`]
      : []),
    `Grader confidence: high ${s.confidence.high} · medium ${s.confidence.medium} · low ${s.confidence.low}`,
    accuracyLine(s.accuracy),
    `Reliability: ${t.errors} failed (${pct(t.errors, t.calls)}) · ${t.refusals} refused · ${t.fallbacks} served by a fallback model (${pct(t.fallbacks, t.calls)})`,
    "",
    ...table("model", s.byModel),
    "",
    ...table("purpose", s.byPurpose),
    "",
    ...table("day", s.byDay),
    ...(t.unpriced ? ["", `* ${t.unpriced} call(s) on a model with no price in src/usage/pricing.ts — cost not counted.`] : []),
  ];
  return lines.join("\n");
}

/** One-line receipt for a photo, e.g. "Claude: 2 calls · $0.041 · 9.8s · claude-opus-5-5". */
export function callsLine(calls: readonly UsageEntry[]): string {
  if (calls.length === 0) return "";
  const cost = calls.some((c) => c.costUsd === null) ? null : calls.reduce((n, c) => n + (c.costUsd ?? 0), 0);
  const models = [...new Set(calls.map((c) => c.model ?? "failed"))].join(", ");
  const fb = calls.some((c) => c.fallback) ? " (fallback)" : "";
  return `Claude: ${calls.length} call${calls.length === 1 ? "" : "s"} · ${usd(cost)} · ${(calls.reduce((n, c) => n + c.latencyMs, 0) / 1000).toFixed(1)}s · ${models}${fb}`;
}
