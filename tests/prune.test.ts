import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatBytes, photoStorageStats, prunePhotos, runPrune } from "../src/commands/prune.js";

describe("photo storage & prune", () => {
  it("measures storage by bucket and prunes old graded/duplicates while sparing unmatched by default", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "ks-prune-"));
    const graded = join(dataDir, "photos", "graded", "sam");
    const dupes = join(dataDir, "photos", "duplicates");
    const unmatched = join(dataDir, "photos", "unmatched");
    await mkdir(graded, { recursive: true });
    await mkdir(dupes, { recursive: true });
    await mkdir(unmatched, { recursive: true });

    await writeFile(join(graded, "2026-01-10_M06-001.jpg"), Buffer.alloc(2048));
    await writeFile(join(graded, "2026-11-20_M06-002.jpg"), Buffer.alloc(1024));
    await writeFile(join(dupes, "2026-02-01_duplicate.jpg"), Buffer.alloc(1500));
    await writeFile(join(dupes, "2026-02-01_duplicate.jpg.txt"), "dup note");
    await writeFile(join(unmatched, "2026-01-05_unmatched.jpg"), Buffer.alloc(3000));
    await writeFile(join(unmatched, "2026-01-05_unmatched.jpg.txt"), "unreadable");

    const now = Date.parse("2026-11-30T12:00:00Z");
    const stats = await photoStorageStats(dataDir);
    expect(stats.graded.files).toBe(2);
    expect(stats.duplicates.files).toBe(1);
    expect(stats.unmatched.files).toBe(1);
    expect(stats.totalBytes).toBeGreaterThan(7500);

    // Dry-run reports without deleting.
    const dry = await prunePhotos({ dataDir, days: 90, dryRun: true, now });
    expect(dry.files).toBe(2);
    expect(await readdir(graded)).toHaveLength(2);

    // Actual prune removes old graded + old duplicate + sidecar, keeps recent graded & unmatched.
    const res = await runPrune({ dataDir, days: 90, now });
    expect(res.files).toBe(2);
    expect(await readdir(graded)).toEqual(["2026-11-20_M06-002.jpg"]);
    expect(await readdir(dupes)).toEqual([]);
    expect(await readdir(unmatched)).toHaveLength(2); // untouched without includeUnmatched

    // With includeUnmatched, old unmatched photo + .txt are removed too.
    const resUnm = await prunePhotos({ dataDir, days: 90, includeUnmatched: true, now });
    expect(resUnm.files).toBe(1);
    expect(await readdir(unmatched)).toEqual([]);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
