import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import jpeg from "jpeg-js";
import jsQRImport from "jsqr";
import { PNG } from "pngjs";
import QRCode from "qrcode";
import { html, raw, type RawHtml } from "./core/html.js";

type JsQrFn = typeof jsQRImport.default;
const jsQR: JsQrFn = typeof jsQRImport === "function" ? (jsQRImport as unknown as JsQrFn) : jsQRImport.default;

const QR_PREFIX = "ks|";
/** Quiet zone (modules) around the QR matrix so B&W laser prints scan cleanly. */
const QUIET = 2;

export interface SheetQrData {
  readonly childId: string;
  readonly sheetCode: string;
}

export function encodeSheetQrPayload(childId: string, sheetCode: string): string {
  return `${QR_PREFIX}${childId}|${sheetCode}`;
}

export function parseSheetQrPayload(text: string): SheetQrData | null {
  if (!text.startsWith(QR_PREFIX)) return null;
  const rest = text.slice(QR_PREFIX.length);
  const sep = rest.indexOf("|");
  if (sep <= 0) return null;
  const childId = rest.slice(0, sep).trim();
  const sheetCode = rest.slice(sep + 1).trim();
  if (!childId || !sheetCode) return null;
  return { childId, sheetCode };
}

/**
 * Compact monochrome SVG QR code encoding `ks|<childId>|<sheetCode>`.
 * Uses a single SVG `<path>` so HTML stays small and B&W laser prints stay crisp.
 */
export function sheetQrSvg(childId: string, sheetCode: string): RawHtml {
  const payload = encodeSheetQrPayload(childId, sheetCode);
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const total = size + QUIET * 2;
  const cmds: string[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!data[y * size + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && data[y * size + x]) x++;
      cmds.push(`M${start + QUIET} ${y + QUIET}h${x - start}v1h-${x - start}z`);
    }
  }
  const svg = `<svg class="hdr-qr" viewBox="0 0 ${total} ${total}" role="img" aria-label="Sheet QR"><rect width="${total}" height="${total}" fill="#fff"/><path d="${cmds.join("")}" fill="#000"/></svg>`;
  return html`${raw(svg)}`;
}

interface RgbaImage {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

function decodeRgba(buf: Buffer, ext: string): RgbaImage | null {
  if (ext === ".jpg" || ext === ".jpeg") {
    const decoded = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 256 });
    return { data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength), width: decoded.width, height: decoded.height };
  }
  if (ext === ".png") {
    const decoded = PNG.sync.read(buf);
    return { data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength), width: decoded.width, height: decoded.height };
  }
  return null;
}

function cropRgba(img: RgbaImage, x0: number, y0: number, w: number, h: number): RgbaImage {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcOff = ((y0 + y) * img.width + x0) * 4;
    out.set(img.data.subarray(srcOff, srcOff + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h };
}

/**
 * Decode a kidsheets QR code locally from a JPEG/PNG photo (zero API calls).
 * Checks the top header band first (fast, high-SNR for full-page photos), then falls back to the full frame.
 * Never throws; returns null when no kidsheets QR is readable.
 */
export async function decodePhotoQr(imagePath: string): Promise<SheetQrData | null> {
  try {
    const ext = extname(imagePath).toLowerCase();
    const img = decodeRgba(await readFile(imagePath), ext);
    if (!img) return null;

    // 1. Try top-right header quadrant first (where .hdr-qr lives on upright photos).
    if (img.height >= 200 && img.width >= 200) {
      const topH = Math.min(img.height, Math.ceil(img.height * 0.3));
      const rightX = Math.floor(img.width * 0.5);
      const rightW = img.width - rightX;
      const corner = cropRgba(img, rightX, 0, rightW, topH);
      const hitCorner = jsQR(corner.data, corner.width, corner.height, { inversionAttempts: "dontInvert" });
      if (hitCorner) {
        const parsed = parseSheetQrPayload(hitCorner.data);
        if (parsed) return parsed;
      }
      // 2. Try full top header band (handles tilted/shifted framing).
      const strip = cropRgba(img, 0, 0, img.width, topH);
      const hitStrip = jsQR(strip.data, strip.width, strip.height, { inversionAttempts: "dontInvert" });
      if (hitStrip) {
        const parsed = parseSheetQrPayload(hitStrip.data);
        if (parsed) return parsed;
      }
    }

    // 3. Fall back to the full photo (handles rotated/upside-down or tight crops).
    const hitFull = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    return hitFull ? parseSheetQrPayload(hitFull.data) : null;
  } catch {
    return null;
  }
}
