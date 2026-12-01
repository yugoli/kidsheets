import Anthropic from "@anthropic-ai/sdk";
import type { TextService } from "../generators/types.js";
import { recordUsage, type Outcome, type UsageAttempt, type UsageEntry } from "../usage/log.js";
import { costUsd } from "../usage/pricing.js";

export const CLAUDE_MODEL = "claude-opus-5-5";
/**
 * Per-purpose model tiering: reserve Opus for handwriting vision grading, use Sonnet for
 * worksheet text & weekly insights, and Haiku for simple printed-header fallback reads.
 */
export const CLAUDE_MODELS: Readonly<Record<string, string>> = {
  grade: "claude-opus-5-5",
  text: "claude-sonnet-5-5",
  insights: "claude-sonnet-5-5",
  identify: "claude-haiku-5-5",
};

export function modelForPurpose(purpose?: string): string {
  return (purpose ? CLAUDE_MODELS[purpose] : undefined) ?? CLAUDE_MODEL;
}

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** The slice of the SDK client we use, so tests can inject a stub. */
export type MessagesClient = Pick<Anthropic, "beta">;

/** Content parts for a user message: text and/or base64 images. */
export type UserPart =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string };

function toContent(parts: readonly UserPart[]) {
  return parts.map((p) =>
    p.type === "text" ? { type: "text" as const, text: p.text } : { type: "image" as const, source: { type: "base64" as const, media_type: p.mediaType, data: p.data } },
  );
}

const DEFAULT_EFFORT: Effort = "medium";
export type Effort = "low" | "medium" | "high";

type Usage = Anthropic.Beta.Messages.BetaUsage;
type Iteration = { type: string; model?: string | null; input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; cache_creation: Anthropic.Beta.Messages.BetaCacheCreation | null };

function attempt(model: string, u: Omit<Iteration, "type" | "model">): UsageAttempt {
  const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const counts = { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWrite5mTokens: Math.max(0, write - write1h), cacheWrite1hTokens: write1h };
  return { model, inputTokens: counts.inputTokens, outputTokens: counts.outputTokens, cacheReadTokens: counts.cacheReadTokens, cacheWriteTokens: write, costUsd: costUsd(model, counts) };
}

/** Per-attempt billing: `usage.iterations` is the source of truth when a fallback ran; top-level usage covers only the final attempt. */
function attemptsOf(usage: Usage | undefined, servedModel: string): UsageAttempt[] {
  if (!usage) return [];
  const iterations = ((usage.iterations ?? []) as readonly Iteration[]).filter((i) => i.type === "message" || i.type === "fallback_message");
  if (iterations.length === 0) return [attempt(servedModel, { ...usage, cache_read_input_tokens: usage.cache_read_input_tokens ?? 0, cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0 })];
  return iterations.map((i) => attempt(i.model ?? servedModel, i));
}

const sum = (xs: readonly UsageAttempt[], f: (a: UsageAttempt) => number) => xs.reduce((n, a) => n + f(a), 0);

function usageFields(response: Anthropic.Beta.Messages.BetaMessage | undefined) {
  const attempts = response ? attemptsOf(response.usage, response.model) : [];
  const priced = attempts.every((a) => a.costUsd !== null);
  return {
    model: response?.model ?? null,
    fallback: Boolean(response?.usage?.iterations?.some((i) => i.type === "fallback_message")),
    stopReason: response?.stop_reason ?? null,
    requestId: (response as { _request_id?: string | null } | undefined)?._request_id ?? undefined,
    inputTokens: sum(attempts, (a) => a.inputTokens),
    outputTokens: sum(attempts, (a) => a.outputTokens),
    cacheReadTokens: sum(attempts, (a) => a.cacheReadTokens),
    cacheWriteTokens: sum(attempts, (a) => a.cacheWriteTokens),
    // No attempts = the request never reached a model (network/auth error): nothing billed.
    costUsd: attempts.length === 0 ? 0 : priced ? sum(attempts, (a) => a.costUsd ?? 0) : null,
    attempts,
  };
}

function apiError(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) return new Error("Claude rejected the credentials (check ANTHROPIC_API_KEY)");
  if (error instanceof Anthropic.RateLimitError) return new Error("Claude rate limit hit; try again in a minute");
  if (error instanceof Anthropic.APIError) return new Error(`Claude API error ${error.status ?? ""}: ${error.message}`);
  return error instanceof Error ? error : new Error(String(error));
}

export interface ClaudeJsonRequest<T> {
  /** Label for the usage log: identify | grade | insights | text */
  readonly purpose?: string;
  /** Override the default model chosen for `purpose`. */
  readonly model?: string;
  readonly system: string;
  readonly parts: readonly UserPart[];
  readonly schema: Record<string, unknown>;
  readonly parse: (v: unknown) => T;
  readonly maxTokens?: number;
  /** Thinking depth; "low" for simple reads like a printed header. Default medium. */
  readonly effort?: Effort;
  /**
   * Cache the system prompt (5-minute TTL). Worth it only when several calls with the same system prompt
   * run back to back (a batch of photos): later calls read it at 0.05x instead of paying full input.
   */
  readonly cacheSystem?: boolean;
  /** Extra facts about the result worth tracking (e.g. grader confidence). */
  readonly describe?: (result: T) => UsageEntry["meta"];
}

/**
 * One structured-output request: Claude must return JSON matching `schema`; we still
 * validate with the caller's parser because the data feeds printed sheets.
 * Every call — success or failure — is logged with model, tokens, cost and latency.
 */
export async function claudeJson<T>(client: MessagesClient, req: ClaudeJsonRequest<T>): Promise<T> {
  const started = performance.now();
  const requestedModel = req.model ?? modelForPurpose(req.purpose);
  let response: Anthropic.Beta.Messages.BetaMessage | undefined;
  const record = (outcome: Outcome, error?: string, meta: UsageEntry["meta"] = {}) =>
    recordUsage({
      purpose: req.purpose ?? "text",
      requestedModel,
      effort: req.effort ?? DEFAULT_EFFORT,
      images: req.parts.filter((p) => p.type === "image").length,
      latencyMs: Math.round(performance.now() - started),
      outcome,
      ...(error ? { error: error.slice(0, 300) } : {}),
      ...usageFields(response),
      meta,
    });
  const fail = async (outcome: Outcome, error: Error): Promise<never> => {
    await record(outcome, error.message);
    throw error;
  };

  try {
    response = await client.beta.messages.create({
      model: requestedModel,
      max_tokens: req.maxTokens ?? 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: req.cacheSystem ? [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }] : req.system,
      output_config: { effort: req.effort ?? DEFAULT_EFFORT, format: { type: "json_schema", schema: req.schema } },
      messages: [{ role: "user", content: toContent(req.parts) }],
    });
  } catch (error) {
    return fail("error", apiError(error));
  }
  if (response.stop_reason === "refusal") {
    return fail("refusal", new Error(`Claude declined the request (${response.stop_details?.category ?? "unspecified"})`));
  }
  if (response.stop_reason === "max_tokens") return fail("max_tokens", new Error("Claude response was cut off (max_tokens)"));
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("invalid_json", new Error("Claude returned text that is not valid JSON"));
  }
  let result: T;
  try {
    result = req.parse(json);
  } catch (error) {
    return fail("schema_mismatch", error instanceof Error ? error : new Error(String(error)));
  }
  await record("ok", undefined, req.describe?.(result) ?? {});
  return result;
}

export function createClaudeClient(): MessagesClient {
  return new Anthropic();
}

export function createClaudeTextService(client: MessagesClient): TextService {
  return {
    generateJson: ({ system, prompt, schema, parse }) => claudeJson(client, { purpose: "text", system, parts: [{ type: "text", text: prompt }], schema, parse }),
  };
}
