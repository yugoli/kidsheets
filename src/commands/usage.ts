import { join } from "node:path";
import { log } from "../core/log.js";
import { loadCorrections } from "../review/fix.js";
import { loadUsage } from "../usage/log.js";
import { formatUsage, summarizeUsage } from "../usage/summary.js";
import { today } from "./generate.js";

export const usageLogPath = (dataDir: string): string => join(dataDir, "usage.jsonl");

export function daysBefore(end: string, days: number): string {
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

export interface UsageOptions {
  readonly dataDir: string;
  readonly days: number;
  readonly json?: boolean;
}

/** Print Claude cost, model mix and performance for the last N days. */
export async function runUsage(opts: UsageOptions): Promise<void> {
  if (!Number.isInteger(opts.days) || opts.days < 1 || opts.days > 3660) throw new Error("--days must be a whole number from 1 to 3660");
  const end = today();
  const summary = summarizeUsage(await loadUsage(usageLogPath(opts.dataDir)), { start: daysBefore(end, opts.days), end }, await loadCorrections(opts.dataDir));
  log.info(opts.json ? JSON.stringify(summary, null, 2) : formatUsage(summary));
}
