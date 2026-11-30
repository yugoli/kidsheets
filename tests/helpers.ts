import { createRng } from "../src/core/rng.js";
import type { Style, SubjectId } from "../src/core/schema.js";
import { getLevel } from "../src/curriculum/ladders.js";
import type { AiServices, GenContext } from "../src/generators/types.js";

export function makeCtx(
  subject: SubjectId,
  levelId: string,
  opts: {
    difficulty?: number;
    style?: Style;
    sheetIndex?: number;
    age?: number;
    ai?: AiServices;
    siblings?: GenContext["siblings"];
    warnings?: string[];
    focus?: string[];
    known?: string[];
    learning?: string[];
  } = {},
): GenContext {
  return {
    child: { id: "test", name: "Tester", age: opts.age ?? 6 },
    level: getLevel(subject, levelId),
    difficulty: opts.difficulty ?? 5,
    style: opts.style ?? "mixed",
    sheetIndex: opts.sheetIndex ?? 0,
    rng: createRng(99),
    ai: opts.ai ?? {},
    siblings: opts.siblings ?? {},
    warn: (m) => opts.warnings?.push(m),
    focus: opts.focus ?? [],
    known: opts.known,
    learning: opts.learning,
  };
}
