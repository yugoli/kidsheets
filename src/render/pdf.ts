import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { fitScale, printableArea, type Paper } from "./layout.js";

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

export async function createPdfRenderer(): Promise<PdfRenderer> {
  let browser: Browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    throw new Error(`Could not start Chromium for PDF output. Run "npx playwright install chromium". (${(error as Error).message})`);
  }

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
