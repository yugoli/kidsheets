import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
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

export function coloringPrompt(subject: string, age: number): string {
  const detail =
    age <= 3 ? "very few, very large simple shapes and extra-thick outlines" : age <= 5 ? "large simple shapes, thick outlines, a little background" : "a fun scene with medium detail and clear outlines";
  return [
    `A printable black-and-white coloring page for a ${age}-year-old child: ${subject}.`,
    `Style: clean black line art on a pure white background, ${detail}.`,
    "No shading, no gray fills, no color, no text or letters, no border. Friendly and cheerful. Portrait orientation.",
  ].join(" ");
}

export interface GeminiOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly cacheDir?: string;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Gemini image generation (generateContent with IMAGE modality). Results are cached on disk
 * by prompt so re-generating a packet does not re-bill. After a quota/auth error the service
 * stops calling the API for the rest of the run.
 */
export function createGeminiImageService(opts: GeminiOptions): ImageService {
  const model = opts.model ?? DEFAULT_GEMINI_IMAGE_MODEL;
  const doFetch = opts.fetchImpl ?? fetch;
  let disabledReason: string | undefined;

  return {
    async coloringPage(subject, age) {
      if (disabledReason) throw new Error(disabledReason);
      const prompt = coloringPrompt(subject, age);
      const key = createHash("sha256").update(`${model}|${prompt}`).digest("hex").slice(0, 24);
      const cachePath = opts.cacheDir ? join(opts.cacheDir, `${key}.json`) : undefined;
      if (cachePath) {
        const cached = await readFile(cachePath, "utf8").catch(() => undefined);
        if (cached) return z.object({ dataUrl: z.string() }).parse(JSON.parse(cached)).dataUrl;
      }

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
      const dataUrl = `data:${image.mimeType};base64,${image.data}`;
      if (cachePath && opts.cacheDir) {
        await mkdir(opts.cacheDir, { recursive: true });
        await writeFile(cachePath, JSON.stringify({ model, prompt, dataUrl }));
      }
      return dataUrl;
    },
  };
}
