import { existsSync, readdirSync } from "node:fs";
import type { FamilyConfig } from "../core/schema.js";
import type { AiServices, ImageService } from "../generators/types.js";
import { createClaudeClient, createClaudeTextService, type MessagesClient } from "./claude.js";
import { createGeminiImageService } from "./gemini-images.js";
import { chainImageServices, createLocalImageService } from "./local-images.js";
import { cachedTextService } from "./text-cache.js";

export const IMAGE_CACHE_DIR = ".cache/images";
export const LOCAL_IMAGE_DIR = "assets/coloring";
export const TEXT_CACHE_DIR = ".cache/text";

/** Load .env (gitignored) into process.env if present. Never logs values. */
export function loadEnv(path = ".env"): void {
  if (existsSync(path)) process.loadEnvFile(path);
}

export function hasClaudeCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE);
}

export function claudeClientOrUndefined(env: NodeJS.ProcessEnv = process.env): MessagesClient | undefined {
  return hasClaudeCredentials(env) ? createClaudeClient() : undefined;
}

function hasLocalImages(dir: string): boolean {
  return existsSync(dir) && readdirSync(dir).some((f) => /\.(png|jpe?g|webp|svg)$/i.test(f));
}

/** Build AI services from config flags + available credentials. Missing keys = feature off. */
export function buildAiServices(config: FamilyConfig, env: NodeJS.ProcessEnv = process.env): AiServices {
  const client = config.ai.text ? claudeClientOrUndefined(env) : undefined;
  const imageServices: ImageService[] = [];
  if (config.ai.images && env.GEMINI_API_KEY) {
    imageServices.push(createGeminiImageService({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_IMAGE_MODEL, cacheDir: IMAGE_CACHE_DIR }));
  }
  if (hasLocalImages(LOCAL_IMAGE_DIR)) imageServices.push(createLocalImageService(LOCAL_IMAGE_DIR));
  return {
    text: client ? cachedTextService(createClaudeTextService(client), TEXT_CACHE_DIR) : undefined,
    images: imageServices.length > 0 ? chainImageServices(imageServices) : undefined,
  };
}
