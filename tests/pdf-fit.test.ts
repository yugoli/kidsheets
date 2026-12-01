import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fitScale, printableArea } from "../src/render/layout.js";
import { createPdfRenderer, findSystemChrome } from "../src/render/pdf.js";

describe("fitScale", () => {
  it("leaves sheets that fit alone and shrinks taller ones to the limit", () => {
    expect(fitScale(800, 930)).toBe(1);
    expect(fitScale(1240, 930)).toBe(0.75);
  });
  it("never shrinks below the readable minimum", () => {
    expect(fitScale(5000, 930)).toBe(0.6);
  });
});

describe("printableArea", () => {
  it("subtracts the page margins", () => {
    const letter = printableArea("letter");
    expect(letter.widthPx).toBeCloseTo(7.3 * 96);
    expect(letter.heightPx).toBeCloseTo(10.1 * 96);
    expect(printableArea("a4").heightPx).toBeGreaterThan(letter.heightPx);
  });
});

describe("PDF renderer", () => {
  it("detects CHROME_PATH env or installed system Chrome fallback", () => {
    expect(findSystemChrome({ CHROME_PATH: "/custom/chrome" }, [], () => false)).toBe("/custom/chrome");
    expect(findSystemChrome({}, ["/a", "/b"], (p) => p === "/b")).toBe("/b");
    expect(findSystemChrome({}, ["/a"], () => false)).toBeUndefined();
  });

  it("shrinks a sheet that would spill so every sheet prints on one page", async () => {
    const doc = `<!doctype html><html><head><style>@page { size: letter; margin: 0.45in 0.45in 0.45in 0.75in; } .sheet { break-after: page; } .sheet:last-child { break-after: auto; }</style></head><body>
      <section class="sheet"><div style="height:1300px;border:1px solid">tall</div></section>
      <section class="sheet"><div style="height:300px">short</div></section></body></html>`;
    const out = join(await mkdtemp(join(tmpdir(), "kidsheets-pdf-")), "fit.pdf");
    const renderer = await createPdfRenderer();
    try {
      await renderer.render(doc, out, "letter");
    } finally {
      await renderer.close();
    }
    const pdf = (await readFile(out)).toString("latin1");
    expect(pdf.match(/\/Count (\d+)/)?.[1]).toBe("2");
  }, 30_000);
});
