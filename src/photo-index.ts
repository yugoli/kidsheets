import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const Entry = z.object({ date: z.string(), childId: z.string(), code: z.string() });
export type PhotoIndexEntry = z.infer<typeof Entry>;
const IndexFile = z.record(z.string(), Entry);

export async function photoHash(path: string): Promise<string> {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

/**
 * Fingerprints of photos already graded, so the same picture dropped in twice (iCloud duplicates,
 * "IMG_1234 2.jpg", a re-share) is never sent to Claude again.
 */
export function createPhotoIndex(dataDir: string) {
  const path = join(dataDir, "photo-index.json");
  const load = async (): Promise<Record<string, PhotoIndexEntry>> => {
    const text = await readFile(path, "utf8").catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return "{}";
      throw e;
    });
    return IndexFile.parse(JSON.parse(text));
  };
  return {
    find: async (hash: string): Promise<PhotoIndexEntry | undefined> => (await load())[hash],
    async add(hash: string, entry: PhotoIndexEntry): Promise<void> {
      const next = { ...(await load()), [hash]: Entry.parse(entry) };
      await mkdir(dataDir, { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(next, null, 1));
      await rename(tmp, path);
    },
  };
}
