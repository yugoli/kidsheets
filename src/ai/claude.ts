import Anthropic from "@anthropic-ai/sdk";
import type { TextService } from "../generators/types.js";

export const CLAUDE_MODEL = "claude-opus-5-5";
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

/**
 * One structured-output request: Claude must return JSON matching `schema`; we still
 * validate with the caller's parser because the data feeds printed sheets.
 */
export async function claudeJson<T>(
  client: MessagesClient,
  req: { system: string; parts: readonly UserPart[]; schema: Record<string, unknown>; parse: (v: unknown) => T; maxTokens?: number },
): Promise<T> {
  let response: Anthropic.Beta.Messages.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: req.maxTokens ?? 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: req.system,
      output_config: { effort: "medium", format: { type: "json_schema", schema: req.schema } },
      messages: [{ role: "user", content: toContent(req.parts) }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error("Claude rejected the credentials (check ANTHROPIC_API_KEY)");
    if (error instanceof Anthropic.RateLimitError) throw new Error("Claude rate limit hit; try again in a minute");
    if (error instanceof Anthropic.APIError) throw new Error(`Claude API error ${error.status ?? ""}: ${error.message}`);
    throw error;
  }
  if (response.stop_reason === "refusal") {
    throw new Error(`Claude declined the request (${response.stop_details?.category ?? "unspecified"})`);
  }
  if (response.stop_reason === "max_tokens") throw new Error("Claude response was cut off (max_tokens)");
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Claude returned text that is not valid JSON");
  }
  return req.parse(json);
}

export function createClaudeClient(): MessagesClient {
  return new Anthropic();
}

export function createClaudeTextService(client: MessagesClient): TextService {
  return {
    generateJson: ({ system, prompt, schema, parse }) => claudeJson(client, { system, parts: [{ type: "text", text: prompt }], schema, parse }),
  };
}
