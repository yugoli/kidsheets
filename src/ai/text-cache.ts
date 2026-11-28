import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { log } from "../core/log.js";
import type { TextService } from "../generators/types.js";

/**
 * Remember Claude-written content per sheet (`cacheKey`, e.g. "sam/R-PASSAGE · 003") so regenerating
 * a packet (`generate --redo`) reuses it instead of paying again. Requests without a key are not cached.
 * Delete `.cache/text` to force fresh content.
 */
export function cachedTextService(inner: TextService, dir: string): TextService {
  return {
    async generateJson(req) {
      if (!req.cacheKey) return inner.generateJson(req);
      const key = createHash("sha256").update(`${req.cacheKey}|${req.system}|${req.prompt}`).digest("hex").slice(0, 24);
      const path = join(dir, `${key}.json`);
      const text = await readFile(path, "utf8").catch(() => undefined);
      if (text) {
        try {
          return req.parse((JSON.parse(text) as { value: unknown }).value);
        } catch {
          log.warn(`Cached text for ${req.cacheKey} no longer fits; asking Claude again`);
        }
      }
      const value = await inner.generateJson(req);
      try {
        await mkdir(dir, { recursive: true });
        await writeFile(path, JSON.stringify({ cacheKey: req.cacheKey, createdAt: new Date().toISOString(), value }));
      } catch (error) {
        log.warn(`Could not cache text for ${req.cacheKey}: ${(error as Error).message}`);
      }
      return value;
    },
  };
}
