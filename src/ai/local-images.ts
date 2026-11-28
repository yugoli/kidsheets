import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import type { ImageService } from "../generators/types.js";

const MIME: Readonly<Record<string, string>> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Your own coloring pages (public-domain / CC0 / purchased) dropped into a folder.
 * Picks a file whose name shares a word with the theme, otherwise rotates through them.
 */
export function createLocalImageService(dir: string): ImageService {
  let counter = 0;
  return {
    async coloringPage(subject) {
      const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => MIME[extname(f).toLowerCase()]).sort();
      if (files.length === 0) throw new Error(`No images in ${dir}`);
      const words = subject.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
      const match = files.find((f) => words.some((w) => f.toLowerCase().includes(w)));
      const file = match ?? files[counter++ % files.length]!;
      const data = await readFile(join(dir, file));
      if (data.byteLength > MAX_BYTES) throw new Error(`${file} is larger than 8 MB`);
      return `data:${MIME[extname(file).toLowerCase()]};base64,${data.toString("base64")}`;
    },
  };
}

/** Try each service in order; throw the combined reasons if all fail. */
export function chainImageServices(services: readonly ImageService[]): ImageService {
  return {
    async coloringPage(subject, age) {
      const errors: string[] = [];
      for (const s of services) {
        try {
          return await s.coloringPage(subject, age);
        } catch (error) {
          errors.push((error as Error).message);
        }
      }
      throw new Error(errors.join(" | ") || "no image services configured");
    },
  };
}
