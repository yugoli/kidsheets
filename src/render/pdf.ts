import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { chromium, type Browser } from "playwright";
import type { Paper } from "./layout.js";

/** Renders HTML documents to PDF with headless Chromium. Reuse one renderer per run. */
export interface PdfRenderer {
  render(htmlDoc: string, outPath: string, paper: Paper): Promise<void>;
  screenshot(htmlDoc: string, outPath: string): Promise<void>;
  close(): Promise<void>;
}

const FONT_WAIT_MS = 8_000;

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
    close: () => browser.close(),
  };
}
