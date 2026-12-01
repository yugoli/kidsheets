import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MessagesClient } from "../src/ai/claude.js";
import { decodePhotoQr, encodeSheetQrPayload, parseSheetQrPayload, sheetQrSvg } from "../src/qr.js";
import { htmlDocument, renderSheet } from "../src/render/layout.js";
import { createPdfRenderer } from "../src/render/pdf.js";
import { identifyPhoto } from "../src/review/review.js";

describe("sheet header QR code", () => {
  it("encodes and parses payloads cleanly and rejects unrelated QR text", () => {
    const payload = encodeSheetQrPayload("sam", "M-ADDSUB20-THINK · 012");
    expect(parseSheetQrPayload(payload)).toEqual({ childId: "sam", sheetCode: "M-ADDSUB20-THINK · 012" });
    expect(parseSheetQrPayload("https://example.com")).toBeNull();
    expect(parseSheetQrPayload("ks|missingpipe")).toBeNull();
    expect(parseSheetQrPayload("ks||M-ADD10 · 001")).toBeNull();
  });

  it("renders a compact monochrome SVG QR code in every sheet header", () => {
    const svg = String(sheetQrSvg("sam", "M-ADD10 · 003"));
    expect(svg).toContain('class="hdr-qr"');
    expect(svg).toContain('fill="#000"');
  });

  it("decodes a Chromium-rendered worksheet screenshot locally with zero Claude calls", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ks-qr-"));
    const pngPath = join(dir, "sheet.png");
    const sheet = {
      code: "M-ADDSUB20-SPLIT · 007",
      subject: "math" as const,
      title: "Break it apart",
      instructions: "Split into tens and ones.",
      body: "<p>47 + 57</p>",
      answers: ["(1) 104"],
      scoreTotal: 1,
    };
    const doc = htmlDocument("Test", renderSheet({ id: "sam", name: "Sam", age: 6 }, sheet, "2026-11-30"), "letter", "bw");
    const renderer = await createPdfRenderer();
    try {
      await renderer.screenshot(doc, pngPath);
    } finally {
      await renderer.close();
    }

    const decoded = await decodePhotoQr(pngPath);
    expect(decoded).toEqual({ childId: "sam", sheetCode: "M-ADDSUB20-SPLIT · 007" });

    const failClient = {
      beta: { messages: { create: async () => { throw new Error("Claude identify should not be called when QR decodes"); } } },
    } as unknown as MessagesClient;
    const identified = await identifyPhoto(failClient, pngPath, dir);
    expect(identified).toEqual({ childId: "sam", sheetCode: "M-ADDSUB20-SPLIT · 007" });
  }, 30_000);
});
