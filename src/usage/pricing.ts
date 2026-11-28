/**
 * Anthropic first-party API list prices, USD per 1M tokens.
 * Update when Anthropic changes prices; unknown models are reported as "unpriced", never guessed.
 */
export const PRICES_AS_OF = "2026-11-03";

export interface ModelPrice {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
}

export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-7": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** Cache writes are billed as a multiple of the input price. */
const CACHE_WRITE_5M = 1.25;
const CACHE_WRITE_1H = 2;

export interface TokenCounts {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWrite5mTokens: number;
  readonly cacheWrite1hTokens: number;
}

export function priceFor(model: string): ModelPrice | undefined {
  return MODEL_PRICES[model];
}

export function costUsd(model: string, t: TokenCounts): number | null {
  const p = priceFor(model);
  if (!p) return null;
  const perToken =
    t.inputTokens * p.input +
    t.outputTokens * p.output +
    t.cacheReadTokens * p.cacheRead +
    t.cacheWrite5mTokens * p.input * CACHE_WRITE_5M +
    t.cacheWrite1hTokens * p.input * CACHE_WRITE_1H;
  return perToken / 1_000_000;
}
