import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { claudeJson, type MessagesClient } from "../src/ai/claude.js";
import { createHash } from "node:crypto";
import { coloringPrompt, createGeminiImageService, legacyColoringPrompt } from "../src/ai/gemini-images.js";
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

  describe("never pays twice for the same picture", () => {
    const ok = { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_B64 } }] } }] };
    const setup = async (model?: string, cacheDir?: string) => {
      const calls = { n: 0 };
      const dir = cacheDir ?? (await mkdtemp(join(tmpdir(), "ks-cache-")));
      return { calls, dir, svc: createGeminiImageService({ apiKey: "k", model, cacheDir: dir, fetchImpl: fakeFetch(200, ok, calls) }) };
    };
    it("reuses a page across a birthday inside the same age band and across spelling/case", async () => {
      const { calls, svc } = await setup();
      await svc.coloringPage("a bear", 4);
      await svc.coloringPage("A Bear ", 5);
      expect(calls.n).toBe(1);
      await svc.coloringPage("a bear", 7); // older band = more detail = a new picture
      expect(calls.n).toBe(2);
    });
    it("reuses pages after switching image model", async () => {
      const first = await setup("model-a");
      await first.svc.coloringPage("a bear", 4);
      const second = await setup("model-b", first.dir);
      await second.svc.coloringPage("a bear", 4);
      expect(second.calls.n).toBe(0);
    });
    it("shares one request when two sheets ask for the same picture at once", async () => {
      const { calls, svc } = await setup();
      await Promise.all([svc.coloringPage("a bear", 4), svc.coloringPage("a bear", 4)]);
      expect(calls.n).toBe(1);
    });
    it("still finds pages cached under the old key", async () => {
      const { calls, dir, svc } = await setup();
      const legacyKey = createHash("sha256").update(`gemini-3.1-flash-image|${legacyColoringPrompt("a bear", 4)}`).digest("hex").slice(0, 24);
      await writeFile(join(dir, `${legacyKey}.json`), JSON.stringify({ dataUrl: `data:image/png;base64,${PNG_B64}` }));
      expect(await svc.coloringPage("a bear", 4)).toBe(`data:image/png;base64,${PNG_B64}`);
      expect(calls.n).toBe(0);
    });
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
    expect(coloringPrompt("a cat", 4)).toBe(coloringPrompt("a cat", 5));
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

  it("tiers models by purpose (Haiku for identify, Sonnet for text/insights, Opus for grade)", async () => {
    const seen: { model?: string }[] = [];
    const client = stub({ stop_reason: "end_turn", content: [{ type: "text", text: '{"ok":true}' }] }, seen as unknown[]);
    const base = { system: "s", parts: [{ type: "text" as const, text: "hi" }], schema: { type: "object" }, parse };
    await claudeJson(client, { ...base, purpose: "identify" });
    await claudeJson(client, { ...base, purpose: "text" });
    await claudeJson(client, { ...base, purpose: "insights" });
    await claudeJson(client, { ...base, purpose: "grade" });
    await claudeJson(client, { ...base, purpose: "identify", model: "claude-opus-5-5" });
    expect(seen.map((s) => s.model)).toEqual([
      "claude-haiku-5-5",
      "claude-sonnet-5-5",
      "claude-sonnet-5-5",
      "claude-opus-5-5",
      "claude-opus-5-5",
    ]);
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

describe("text cache", () => {
  it("asks Claude once per sheet, so --redo keeps the same story", async () => {
    const { cachedTextService } = await import("../src/ai/text-cache.js");
    const dir = await mkdtemp(join(tmpdir(), "ks-text-"));
    let calls = 0;
    const inner = { generateJson: async <T>({ parse }: { parse: (v: unknown) => T }) => parse({ title: `story ${++calls}` }) };
    const svc = cachedTextService(inner, dir);
    const req = (cacheKey?: string) => ({ cacheKey, system: "s", prompt: "p", schema: {}, parse: (v: unknown) => z.object({ title: z.string() }).parse(v) });
    expect(await svc.generateJson(req("sam/R-PASSAGE · 001"))).toEqual({ title: "story 1" });
    expect(await svc.generateJson(req("sam/R-PASSAGE · 001"))).toEqual({ title: "story 1" });
    expect(await svc.generateJson(req("sam/R-PASSAGE · 002"))).toEqual({ title: "story 2" });
    expect(await svc.generateJson(req())).toEqual({ title: "story 3" }); // no key: never cached
    expect(calls).toBe(3);
  });
  it("regenerates when a cached entry no longer matches the schema", async () => {
    const { cachedTextService } = await import("../src/ai/text-cache.js");
    const dir = await mkdtemp(join(tmpdir(), "ks-text-"));
    let calls = 0;
    const svc = cachedTextService({ generateJson: async <T>({ parse }: { parse: (v: unknown) => T }) => parse({ n: ++calls }) }, dir);
    await svc.generateJson({ cacheKey: "k", system: "s", prompt: "p", schema: {}, parse: (v) => v });
    const strict = await svc.generateJson({ cacheKey: "k", system: "s", prompt: "p", schema: {}, parse: (v) => z.object({ n: z.number().min(2) }).parse(v) });
    expect(strict).toEqual({ n: 2 });
  });
});
