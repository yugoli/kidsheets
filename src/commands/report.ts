import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { claudeClientOrUndefined } from "../ai/services.js";
import { loadFamilyConfig } from "../core/config.js";
import { log } from "../core/log.js";
import { createProgressStore } from "../progress/store.js";
import { createPdfRenderer } from "../render/pdf.js";
import { accuracyBarsSvg, trendSvg } from "../report/charts.js";
import { buildWeekReport, type WeekReport } from "../report/data.js";
import { reportHtml, reportSubject } from "../report/email.js";
import { basicInsights, writeInsights, type Insights } from "../report/insights.js";
import { sendReport } from "../report/send.js";
import { today } from "./generate.js";
import { loadUsage } from "../usage/log.js";
import { loadCorrections } from "../review/fix.js";
import { summarizeUsage, type UsageSummary } from "../usage/summary.js";
import { usageLogPath } from "./usage.js";

export interface ReportOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly end?: string;
  readonly send?: boolean;
  /** Override recipients (e.g. a test send to yourself). */
  readonly to?: readonly string[];
}

/** Render each SVG chart to a crisp PNG (2x) for email. */
async function chartPngs(week: WeekReport): Promise<Map<string, Buffer>> {
  const svgs = new Map<string, string>();
  for (const c of week.children) {
    svgs.set(`acc-${c.id}`, accuracyBarsSvg(c));
    svgs.set(`trend-${c.id}`, trendSvg(c, week.weekLabels));
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    const out = new Map<string, Buffer>();
    for (const [id, svg] of svgs) {
      await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
      out.set(id, await page.locator("svg").screenshot());
    }
    return out;
  } finally {
    await browser.close();
  }
}

async function gather(configPath: string, dataDir: string, end: string) {
  const config = await loadFamilyConfig(configPath);
  const store = createProgressStore(dataDir);
  const records = Object.fromEntries(await Promise.all(config.children.map(async (c) => [c.id, await store.listSheets(c.id)] as const)));
  const reviews = Object.fromEntries(await Promise.all(config.children.map(async (c) => [c.id, await store.listReviews(c.id)] as const)));
  const week = buildWeekReport({ config, progress: await store.load(), records, reviews, adjustments: await store.loadAdjustments(), end });
  return { config, week };
}

export async function runReport(opts: ReportOptions): Promise<void> {
  const end = opts.end ?? today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error("--end must be YYYY-MM-DD");
  const { config, week } = await gather(opts.config, opts.dataDir, end);

  let insights: Insights = basicInsights(week);
  const client = claudeClientOrUndefined();
  if (client) {
    try {
      insights = await writeInsights(client, week);
    } catch (error) {
      log.warn(`AI insights failed, using basic summary: ${(error as Error).message}`);
    }
  }

  // Loaded after insights so this week's insights call is included.
  const usage: UsageSummary = summarizeUsage(await loadUsage(usageLogPath(opts.dataDir)), { start: week.start, end: week.end }, await loadCorrections(opts.dataDir));
  const pngs = await chartPngs(week);
  const dataUrl = (id: string) => `data:image/png;base64,${pngs.get(id)?.toString("base64") ?? ""}`;
  const fileHtml = reportHtml(week, insights, dataUrl, usage);
  const dir = join(config.output.dir, "reports");
  await mkdir(dir, { recursive: true });
  const htmlPath = join(dir, `${end}.html`);
  const pdfPath = join(dir, `${end}.pdf`);
  await writeFile(htmlPath, fileHtml);
  const renderer = await createPdfRenderer();
  try {
    await renderer.render(fileHtml, pdfPath, config.output.paper);
  } finally {
    await renderer.close();
  }
  log.info(`Report → ${pdfPath}`);

  if (opts.send) {
    const to = opts.to?.length ? opts.to : config.report.to;
    const id = await sendReport({
      to,
      subject: reportSubject(week),
      html: reportHtml(week, insights, (cid) => `cid:${cid}`, usage),
      images: [...pngs].map(([cid, png]) => ({ cid, png })),
      pdf: { filename: `learning-report-${end}.pdf`, content: await readFile(pdfPath) },
    });
    log.info(`Emailed to ${to.join(", ")} (${id})`);
  }
}
