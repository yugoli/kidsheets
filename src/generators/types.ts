import type { Rng } from "../core/rng.js";
import type { ChildRef, Sheet, Style } from "../core/schema.js";
import type { Level } from "../curriculum/ladders.js";

/** Optional AI services. Every generator must work when these are undefined. */
export interface TextService {
  /** Returns JSON matching `schema`, validated by the caller-supplied parser. */
  generateJson<T>(request: {
    /** Stable id of the sheet this content is for; lets regenerating reuse it instead of re-billing. */
    cacheKey?: string;
    system: string;
    prompt: string;
    schema: Record<string, unknown>;
    parse: (value: unknown) => T;
  }): Promise<T>;
}

export interface ImageService {
  /** Returns a data: URL (PNG) for a black-and-white line-art coloring page. */
  coloringPage(subject: string, age: number): Promise<string>;
}

export interface AiServices {
  readonly text?: TextService;
  readonly images?: ImageService;
}

export interface GenContext {
  readonly child: ChildRef;
  readonly level: Level;
  readonly difficulty: number;
  readonly style: Style;
  /** Math: "Break it apart" sheets per day where they apply (default 1, 0 = none). */
  readonly splitPerDay?: number;
  /** 0-based count of sheets already produced at this level (drives sequential content). */
  readonly sheetIndex: number;
  readonly rng: Rng;
  readonly ai: AiServices;
  /** Other subjects' settings, for cross-subject sheets (e.g. color-by-answer uses math). */
  readonly siblings: Readonly<Record<string, { level: string; difficulty: number } | undefined>>;
  readonly warn: (message: string) => void;
  /**
   * Items to re-practice, distilled from photo reviews. Subject-specific tokens:
   * math "7+5" / "12-4" / "kind:balance", reading letters ("b") or words ("said"), chinese characters ("我").
   */
  readonly focus: readonly string[];
  /** Chinese: characters the child already reads, from the subject's `known` setting (empty = not set). */
  readonly known?: readonly string[];
  /** Chinese: characters to learn next, in order, from the subject's `learning` setting. */
  readonly learning?: readonly string[];
  /** Chinese: characters already taught on earlier sheets (prevents skips/repeats when difficulty changes). */
  readonly taught?: readonly string[];
  /** Problem keys already used on earlier days of the same multi-day packet (generators avoid them when possible). */
  readonly recentKeys?: ReadonlySet<string>;
}

export type Generator = (ctx: GenContext) => Promise<readonly Sheet[]>;

export function sheetCode(ctx: Pick<GenContext, "level" | "sheetIndex">, suffix = ""): string {
  return `${ctx.level.id}${suffix} · ${String(ctx.sheetIndex + 1).padStart(3, "0")}`;
}
