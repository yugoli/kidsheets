import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { log } from "../core/log.js";
import type { ImageService } from "../generators/types.js";

export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 90_000;

const GeminiResponse = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({
            parts: z.array(z.object({ inlineData: z.object({ mimeType: z.string(), data: z.string() }).optional(), text: z.string().optional() })),
          })
          .optional(),
      }),
    )
    .optional(),
});

const GeminiError = z.object({ error: z.object({ code: z.number(), message: z.string(), status: z.string().optional() }) });

/** Detail level by age; pages are shared by everyone in the same band (a birthday doesn't redraw them). */
function ageBand(age: number): { readonly label: string; readonly detail: string } {
  if (age <= 3) return { label: "2-3", detail: "very few, very large simple shapes and extra-thick outlines" };
  if (age <= 5) return { label: "4-5", detail: "large simple shapes, thick outlines, a little background" };
  return { label: "6-8", detail: "a fun scene with medium detail and clear outlines" };
}

const normalizeTheme = (subject: string) => subject.trim().replace(/\s+/g, " ").toLowerCase();

export function coloringPrompt(subject: string, age: number): string {
  const band = ageBand(age);
  return [
    `A printable black-and-white coloring page for a child aged ${band.label}: ${normalizeTheme(subject)}.`,
    `Style: clean black line art on a pure white background, ${band.detail}.`,
    "No shading, no gray fills, no color, no text or letters, no border. Friendly and cheerful. Portrait orientation.",
  ].join(" ");
}

/** The prompt used before v0.2 — only to find pages already cached under its key. */
export function legacyColoringPrompt(subject: string, age: number): string {
  return [
    `A printable black-and-white coloring page for a ${age}-year-old child: ${subject}.`,
    `Style: clean black line art on a pure white background, ${ageBand(age).detail}.`,
    "No shading, no gray fills, no color, no text or letters, no border. Friendly and cheerful. Portrait orientation.",
  ].join(" ");
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 24);
const LEGACY_MODELS = [DEFAULT_GEMINI_IMAGE_MODEL];

export interface GeminiOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly cacheDir?: string;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Gemini image generation (generateContent with IMAGE modality). A picture is generated once per
 * theme + age band and cached on disk forever, whatever the model; concurrent requests for the same
 * picture share one API call. After a quota/auth error the service stops calling for the rest of the run.
 */
export function createGeminiImageService(opts: GeminiOptions): ImageService {
  const model = opts.model ?? DEFAULT_GEMINI_IMAGE_MODEL;
  const doFetch = opts.fetchImpl ?? fetch;
  const inFlight = new Map<string, Promise<string>>();
  let disabledReason: string | undefined;

  async function readCached(subject: string, age: number): Promise<string | undefined> {
    if (!opts.cacheDir) return undefined;
    const keys = [hash(`page|${coloringPrompt(subject, age)}`), ...[model, ...LEGACY_MODELS].map((m) => hash(`${m}|${legacyColoringPrompt(subject, age)}`))];
    for (const k of new Set(keys)) {
      const text = await readFile(join(opts.cacheDir, `${k}.json`), "utf8").catch(() => undefined);
      if (text) return z.object({ dataUrl: z.string() }).parse(JSON.parse(text)).dataUrl;
    }
    return undefined;
  }

  async function generate(prompt: string): Promise<string> {
    if (disabledReason) throw new Error(disabledReason);
    const res = await doFetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4" } },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      const parsed = GeminiError.safeParse(body);
      const message = parsed.success ? parsed.data.error.message.split("\n")[0]! : `HTTP ${res.status}`;
      if (res.status === 429 || res.status === 401 || res.status === 403) {
        disabledReason = `Gemini images unavailable (${res.status}): ${message}${res.status === 429 ? " — image models need billing enabled on the Google AI project." : ""}`;
        throw new Error(disabledReason);
      }
      throw new Error(`Gemini image request failed (${res.status}): ${message}`);
    }
    const parts = GeminiResponse.parse(body).candidates?.[0]?.content?.parts ?? [];
    const image = parts.find((p) => p.inlineData && /^image\/(png|jpeg|webp)$/.test(p.inlineData.mimeType))?.inlineData;
    if (!image) throw new Error("Gemini returned no image (possibly blocked by safety filters)");
    return `data:${image.mimeType};base64,${image.data}`;
  }

  async function cachedOrNew(subject: string, age: number, key: string, prompt: string): Promise<string> {
    const cached = await readCached(subject, age);
    if (cached) return cached;
    const dataUrl = await generate(prompt);
    if (opts.cacheDir) {
      await mkdir(opts.cacheDir, { recursive: true });
      await writeFile(join(opts.cacheDir, `${key}.json`), JSON.stringify({ model, prompt, createdAt: new Date().toISOString(), dataUrl }));
    }
    log.info(`🖼  New coloring page generated (${model}): ${normalizeTheme(subject)}`);
    return dataUrl;
  }

  return {
    coloringPage(subject, age) {
      const prompt = coloringPrompt(subject, age);
      const key = hash(`page|${prompt}`);
      const pending = inFlight.get(key);
      if (pending) return pending;
      const job = cachedOrNew(subject, age, key, prompt).finally(() => inFlight.delete(key));
      inFlight.set(key, job);
      return job;
    },
  };
}
