import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeJson, type MessagesClient } from "../src/ai/claude.js";
import { daysBefore, runUsage } from "../src/commands/usage.js";
import { collectUsage, loadUsage, withUsage, type UsageEntry } from "../src/usage/log.js";
import { costUsd, priceFor } from "../src/usage/pricing.js";
import { callsLine, formatUsage, summarizeUsage } from "../src/usage/summary.js";

const usage = (over: Record<string, unknown> = {}) => ({
  input_tokens: 2000,
  output_tokens: 500,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  cache_creation: null,
  iterations: null,
  ...over,
});

function stubClient(reply: Record<string, unknown> | Error): MessagesClient {
  return {
    beta: {
      messages: {
        create: async () => {
          if (reply instanceof Error) throw reply;
          return { model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ok: true }) }], usage: usage(), ...reply };
        },
      },
    },
  } as unknown as MessagesClient;
}

const call = (client: MessagesClient, extra: Partial<Parameters<typeof claudeJson>[1]> = {}) =>
  claudeJson(client, { purpose: "grade", system: "s", parts: [{ type: "text", text: "hi" }], schema: {}, parse: (v) => v as { ok: boolean }, ...extra });

async function tempLog() {
  return join(await mkdtemp(join(tmpdir(), "ks-usage-")), "usage.jsonl");
}

describe("pricing", () => {
  it("prices input, output, cache reads and both cache-write TTLs per 1M tokens", () => {
    // Opus 5.5: $4 in, $20 out, $0.20 cache read; writes 1.25x (5m) / 2x (1h) input.
    const c = costUsd("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWrite5mTokens: 1_000_000, cacheWrite1hTokens: 1_000_000 });
    expect(c).toBeCloseTo(4 + 2 + 0.2 + 5 + 8, 6);
  });
  it("returns null for a model with no known price instead of guessing", () => {
    expect(priceFor("claude-future-9")).toBeUndefined();
    expect(costUsd("claude-future-9", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 })).toBeNull();
  });
});

describe("claudeJson usage logging", () => {
  it("records model, tokens, cost, latency, tags and caller annotations", async () => {
    const logPath = await tempLog();
    await withUsage({ logPath, tags: { job: "grade", photo: "a.jpg" } }, () =>
      withUsage({ tags: { childId: "sam" } }, () => call(stubClient({}), { describe: (r) => ({ ok: r.ok }) })),
    );
    const [e] = await loadUsage(logPath);
    expect(e).toMatchObject({ purpose: "grade", requestedModel: "claude-sonnet-5-5", model: "claude-opus-5-5", outcome: "ok", fallback: false, inputTokens: 2000, outputTokens: 500, tags: { job: "grade", photo: "a.jpg", childId: "sam" }, meta: { ok: true } });
    expect(e!.costUsd).toBeCloseTo((2000 * 4 + 500 * 20) / 1e6, 9);
    expect(e!.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("bills each fallback attempt at its own model's price and flags the fallback", async () => {
    const logPath = await tempLog();
    const iterations = [
      { type: "message", model: "claude-opus-5-5", input_tokens: 1000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, cache_creation: null },
      { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 1000, output_tokens: 400, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, cache_creation: null },
    ];
    await withUsage({ logPath }, () => call(stubClient({ model: "claude-opus-4-8", usage: usage({ input_tokens: 1000, output_tokens: 400, iterations }) })));
    const [e] = await loadUsage(logPath);
    expect(e).toMatchObject({ model: "claude-opus-4-8", fallback: true, inputTokens: 2000, outputTokens: 400 });
    expect(e!.attempts.map((a) => a.model)).toEqual(["claude-opus-5-5", "claude-opus-4-8"]);
    expect(e!.costUsd).toBeCloseTo((1000 * 4) / 1e6 + (1000 * 5 + 400 * 25) / 1e6, 9);
  });

  it("records refusals, bad JSON and API errors before rethrowing", async () => {
    const logPath = await tempLog();
    await withUsage({ logPath }, async () => {
      await expect(call(stubClient({ stop_reason: "refusal", stop_details: { category: "bio" } }))).rejects.toThrow(/declined/);
      await expect(call(stubClient({ content: [{ type: "text", text: "nope" }] }))).rejects.toThrow(/not valid JSON/);
      await expect(call(stubClient({}), { parse: () => { throw new Error("bad shape"); } })).rejects.toThrow(/bad shape/);
      await expect(call(stubClient(new Error("socket hang up")))).rejects.toThrow(/socket/);
    });
    const outcomes = (await loadUsage(logPath)).map((e) => e.outcome);
    expect(outcomes).toEqual(["refusal", "invalid_json", "schema_mismatch", "error"]);
  });

  it("does nothing when no usage log is configured", async () => {
    await expect(call(stubClient({}))).resolves.toEqual({ ok: true });
  });

  it("skips corrupt lines when loading the log", async () => {
    const logPath = await tempLog();
    await writeFile(logPath, "not json\n{\"ts\":1}\n");
    expect(await loadUsage(logPath)).toEqual([]);
    expect(await loadUsage(join(logPath, "..", "missing.jsonl"))).toEqual([]);
  });
});

const entry = (over: Partial<UsageEntry>): UsageEntry => ({
  ts: "2026-11-26T10:00:00.000Z",
  day: "2026-11-26",
  purpose: "grade",
  requestedModel: "claude-opus-5-5",
  model: "claude-opus-5-5",
  fallback: false,
  effort: "medium",
  images: 1,
  latencyMs: 4000,
  stopReason: "end_turn",
  outcome: "ok",
  inputTokens: 3000,
  outputTokens: 800,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0.028,
  attempts: [],
  tags: {},
  meta: {},
  ...over,
});

describe("usage summary", () => {
  const entries = [
    entry({ purpose: "identify", costUsd: 0.01, latencyMs: 2000, outputTokens: 100, tags: { photo: "a.jpg" }, meta: { readable: true } }),
    entry({ tags: { photo: "a.jpg" }, meta: { confidence: "high" } }),
    entry({ purpose: "identify", costUsd: 0.01, latencyMs: 3000, outputTokens: 100, tags: { photo: "b.jpg" }, meta: { readable: false } }),
    entry({ ts: "2026-11-27T09:00:00.000Z", day: "2026-11-27", model: "claude-opus-4-8", fallback: true, costUsd: 0.04, tags: { photo: "c.jpg" }, meta: { confidence: "low" } }),
    entry({ outcome: "error", model: null, costUsd: null, inputTokens: 0, outputTokens: 0, latencyMs: 30000, tags: { photo: "d.jpg" } }),
    entry({ ts: "2026-10-01T09:00:00.000Z", day: "2026-10-01", costUsd: 9 }), // outside window
  ];
  const s = summarizeUsage(entries, { start: "2026-11-21", end: "2026-11-27" });

  it("totals cost and counts only the window", () => {
    expect(s.total.calls).toBe(5);
    expect(s.total.costUsd).toBeCloseTo(0.088, 9);
    expect(s.total.errors).toBe(1);
    expect(s.total.fallbacks).toBe(1);
  });
  it("groups by served model and by purpose, with latency percentiles", () => {
    expect(s.byModel.map((g) => g.key)).toEqual(["claude-opus-5-5", "claude-opus-4-8", "(failed)"]);
    const id = s.byPurpose.find((g) => g.key === "identify")!;
    expect(id.calls).toBe(2);
    expect(id.p50Ms).toBe(2000);
    expect(id.p95Ms).toBe(3000);
  });
  it("reports per-photo cost and grader quality", () => {
    expect(s.photos).toMatchObject({ photos: 4, graded: 2, unreadable: 1 });
    expect(s.photos.avgCostUsd).toBeCloseTo(0.088 / 4, 9);
    expect(s.confidence).toEqual({ high: 1, medium: 0, low: 1 });
  });
  it("formats a readable text report", () => {
    const text = formatUsage(s);
    expect(text).toMatch(/\$0\.09/);
    expect(text).toMatch(/claude-opus-4-8/);
    expect(text).toMatch(/fallback/i);
  });
});

describe("usage log file", () => {
  it("is JSON lines, one per call", async () => {
    const logPath = await tempLog();
    await withUsage({ logPath }, async () => {
      await call(stubClient({}));
      await call(stubClient({}));
    });
    expect((await readFile(logPath, "utf8")).trim().split("\n")).toHaveLength(2);
  });
});

describe("per-photo receipt and usage command", () => {
  it("collects a photo's calls even when grading fails", async () => {
    let seen: readonly UsageEntry[] = [];
    await expect(
      collectUsage({ photo: "x.jpg" }, async () => {
        await call(stubClient({}));
        throw new Error("no answer key");
      }, (calls) => (seen = calls)),
    ).rejects.toThrow(/answer key/);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.tags.photo).toBe("x.jpg");
    expect(callsLine(seen)).toMatch(/^Claude: 1 call · \$0\.02 · \d+\.\ds · claude-opus-5-5$/);
    expect(callsLine([])).toBe("");
  });
  it("counts the window back from today and validates --days", async () => {
    expect(daysBefore("2026-11-27", 7)).toBe("2026-11-21");
    expect(daysBefore("2026-03-01", 1)).toBe("2026-03-01");
    await expect(runUsage({ dataDir: tmpdir(), days: 0 })).rejects.toThrow(/--days/);
    await expect(runUsage({ dataDir: await mkdtemp(join(tmpdir(), "ks-u-")), days: 7, json: true })).resolves.toBeUndefined();
  });
});

describe("request cost controls", () => {
  it("sends low effort and a cached system prompt only when asked", async () => {
    const sent: Record<string, unknown>[] = [];
    const client = { beta: { messages: { create: async (p: Record<string, unknown>) => (sent.push(p), { model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: usage() }) } } } as unknown as MessagesClient;
    await call(client, { effort: "low" });
    await call(client, { cacheSystem: true });
    expect(sent[0]).toMatchObject({ system: "s", output_config: { effort: "low" } });
    expect(sent[1]).toMatchObject({ system: [{ type: "text", text: "s", cache_control: { type: "ephemeral" } }], output_config: { effort: "medium" } });
  });
});
