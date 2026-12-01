import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { fitScale, printableArea, type Paper } from "./layout.js";

const SYSTEM_CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
] as const;

/** First available system Chrome/Chromium binary (used on older macOS where Playwright won't download Chromium). */
export function findSystemChrome(
  env: NodeJS.ProcessEnv = process.env,
  candidates: readonly string[] = SYSTEM_CHROME_PATHS,
  exists: (p: string) => boolean = existsSync,
): string | undefined {
  const configured = (env.CHROME_PATH || env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)?.trim();
  if (configured) return configured;
  return candidates.find((p) => exists(p));
}

/** Renders HTML documents to PDF with headless Chromium. Reuse one renderer per run. */
export interface PdfRenderer {
  render(htmlDoc: string, outPath: string, paper: Paper): Promise<void>;
  screenshot(htmlDoc: string, outPath: string): Promise<void>;
  /** Render one standalone SVG to a crisp 2x PNG buffer (e.g. for email charts). */
  renderSvgPng(svg: string): Promise<Buffer>;
  close(): Promise<void>;
}

const FONT_WAIT_MS = 8_000;
/** Headroom under the printable height: print layout runs a little taller than screen layout. */
const FIT_SAFETY_PX = 40;

/**
 * Each sheet is graded from one photo, so it must print on one page. Lay the page out at
 * print width and zoom down any sheet that runs too long (AI-written text varies in length).
 */
async function fitSheetsToPage(page: Page, paper: Paper): Promise<void> {
  const area = printableArea(paper);
  const limit = area.heightPx - FIT_SAFETY_PX;
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: Math.floor(area.widthPx), height: Math.floor(area.heightPx) });
  const heights = await page.$$eval(".sheet", (els) => els.map((e) => (e as HTMLElement).scrollHeight));
  const zooms = heights.map((h) => fitScale(h, limit));
  if (zooms.every((z) => z === 1)) return;
  await page.$$eval(".sheet", (els, zs) => els.forEach((e, i) => zs[i]! < 1 && ((e as HTMLElement).style.zoom = String(zs[i]))), zooms);
}

async function launchBrowser(): Promise<Browser> {
  const configured = (process.env.CHROME_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)?.trim();
  if (configured) return chromium.launch({ executablePath: configured });
  try {
    return await chromium.launch();
  } catch (primaryErr) {
    const fallback = findSystemChrome();
    if (fallback) {
      try {
        return await chromium.launch({ executablePath: fallback });
      } catch (fallbackErr) {
        throw new Error(
          `Could not start Playwright Chromium (${(primaryErr as Error).message}) or system Chrome at ${fallback} (${(fallbackErr as Error).message}).`,
        );
      }
    }
    throw new Error(
      `Could not start Chromium for PDF output. Run "npx playwright install chromium", or install Google Chrome (or set CHROME_PATH in .env) on older macOS. (${(primaryErr as Error).message})`,
    );
  }
}

export async function createPdfRenderer(): Promise<PdfRenderer> {
  const browser = await launchBrowser();

  const load = async (htmlDoc: string) => {
    const page = await browser.newPage();
    // Web font is optional: if offline, the CSS fallback fonts are used.
    await page.setContent(htmlDoc, { waitUntil: "load", timeout: 30_000 }).catch(() => undefined);
    await page.evaluate(`Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, ${FONT_WAIT_MS}))])`);
    return page;
  };

  return {
    async render(htmlDoc, outPath, paper) {
      const page = await load(htmlDoc);
      try {
        await fitSheetsToPage(page, paper);
        await mkdir(dirname(outPath), { recursive: true });
        const pdf = await page.pdf({ format: paper === "a4" ? "A4" : "Letter", printBackground: true, preferCSSPageSize: true });
        await writeFile(outPath, pdf);
      } finally {
        await page.close();
      }
    },
    async screenshot(htmlDoc, outPath) {
      const page = await load(htmlDoc);
      try {
        await page.setViewportSize({ width: 816, height: 1056 });
        await mkdir(dirname(outPath), { recursive: true });
        await page.screenshot({ path: outPath, fullPage: true });
      } finally {
        await page.close();
      }
    },
    async renderSvgPng(svg) {
      const page = await browser.newPage({ deviceScaleFactor: 2 });
      try {
        await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
        return await page.locator("svg").screenshot();
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
}
