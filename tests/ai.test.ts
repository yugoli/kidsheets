import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { claudeJson, type MessagesClient } from "../src/ai/claude.js";
import { coloringPrompt, createGeminiImageService } from "../src/ai/gemini-images.js";
import { chainImageServices, createLocalImageService } from "../src/ai/local-images.js";
import { buildAiServices, hasClaudeCredentials } from "../src/ai/services.js";
import { parseFamilyConfig } from "../src/core/config.js";

const PNG_B64 = "iVBORw0KGgo=";

function fakeFetch(status: number, body: unknown, calls: { n: number }): typeof fetch {
  return (async () => {
    calls.n++;
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}

describe("gemini images", () => {
  it("returns a data URL from inlineData and caches it", async () => {
    const calls = { n: 0 };
    const cacheDir = await mkdtemp(join(tmpdir(), "ks-cache-"));
    const svc = createGeminiImageService({
      apiKey: "k",
      cacheDir,
      fetchImpl: fakeFetch(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_B64 } }] } }] }, calls),
    });
    expect(await svc.coloringPage("a bear", 4)).toBe(`data:image/png;base64,${PNG_B64}`);
    expect(await svc.coloringPage("a bear", 4)).toBe(`data:image/png;base64,${PNG_B64}`);
    expect(calls.n).toBe(1);
    expect(await readdir(cacheDir)).toHaveLength(1);
  });

  it("stops calling after a quota error and explains billing", async () => {
    const calls = { n: 0 };
    const svc = createGeminiImageService({ apiKey: "k", fetchImpl: fakeFetch(429, { error: { code: 429, message: "quota" } }, calls) });
    await expect(svc.coloringPage("x", 5)).rejects.toThrow(/billing/);
    await expect(svc.coloringPage("y", 5)).rejects.toThrow(/billing/);
    expect(calls.n).toBe(1);
  });

  it("errors when no image comes back", async () => {
    const svc = createGeminiImageService({ apiKey: "k", fetchImpl: fakeFetch(200, { candidates: [{ content: { parts: [{ text: "no" }] } }] }, { n: 0 }) });
    await expect(svc.coloringPage("x", 5)).rejects.toThrow(/no image/);
  });

  it("prompt adapts detail to age and forbids text/shading", () => {
    expect(coloringPrompt("a cat", 3)).toMatch(/extra-thick/);
    expect(coloringPrompt("a cat", 7)).toMatch(/medium detail/);
    expect(coloringPrompt("a cat", 5)).toMatch(/No shading/);
  });
});

describe("local images + chain", () => {
  it("prefers a file whose name matches the theme", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ks-img-"));
    await writeFile(join(dir, "dinosaur.png"), Buffer.from(PNG_B64, "base64"));
    await writeFile(join(dir, "plants-flower.png"), Buffer.from(PNG_B64, "base64"));
    await writeFile(join(dir, "notes.txt"), "ignore me");
    const svc = createLocalImageService(dir);
    expect(await svc.coloringPage("how plants grow", 5)).toMatch(/^data:image\/png;base64,/);
  });

  it("chain falls through to the next service and reports all failures", async () => {
    const bad = { coloringPage: async () => Promise.reject(new Error("first down")) };
    const good = { coloringPage: async () => "data:image/png;base64,AA==" };
    expect(await chainImageServices([bad, good]).coloringPage("x", 4)).toBe("data:image/png;base64,AA==");
    await expect(chainImageServices([bad]).coloringPage("x", 4)).rejects.toThrow(/first down/);
  });
});

describe("claudeJson", () => {
  const stub = (response: unknown, seen?: unknown[]): MessagesClient =>
    ({ beta: { messages: { create: async (p: unknown) => (seen?.push(p), response) } } }) as unknown as MessagesClient;
  const parse = (v: unknown) => z.object({ ok: z.boolean() }).parse(v);

  it("sends structured output + fallbacks and parses JSON", async () => {
    const seen: unknown[] = [];
    const out = await claudeJson(stub({ stop_reason: "end_turn", content: [{ type: "text", text: '{"ok":true}' }] }, seen), {
      system: "s",
      parts: [{ type: "text", text: "hi" }],
      schema: { type: "object" },
      parse,
    });
    expect(out).toEqual({ ok: true });
    expect(seen[0]).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", output_config: { format: { type: "json_schema" } } });
  });

  it("raises on refusal, truncation and bad JSON", async () => {
    const req = { system: "s", parts: [{ type: "text" as const, text: "x" }], schema: {}, parse };
    await expect(claudeJson(stub({ stop_reason: "refusal", stop_details: { category: "cyber" }, content: [] }), req)).rejects.toThrow(/declined/);
    await expect(claudeJson(stub({ stop_reason: "max_tokens", content: [] }), req)).rejects.toThrow(/cut off/);
    await expect(claudeJson(stub({ stop_reason: "end_turn", content: [{ type: "text", text: "nope" }] }), req)).rejects.toThrow(/not valid JSON/);
  });
});

describe("buildAiServices", () => {
  const cfg = parseFamilyConfig("children:\n  - id: a\n    name: A\n    age: 5\n    subjects: {}\n");
  it("turns features on only when credentials exist", () => {
    expect(buildAiServices(cfg, {}).text).toBeUndefined();
    expect(buildAiServices(cfg, { GEMINI_API_KEY: "k" }).images).toBeDefined();
    expect(hasClaudeCredentials({ ANTHROPIC_API_KEY: "x" })).toBe(true);
  });
  it("respects config switches", () => {
    const off = parseFamilyConfig("children:\n  - id: a\n    name: A\n    age: 5\n    subjects: {}\nai: { images: false, text: false }\n");
    expect(buildAiServices(off, { GEMINI_API_KEY: "k", ANTHROPIC_API_KEY: "x" })).toEqual({ text: undefined, images: undefined });
  });
});
