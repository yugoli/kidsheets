import { chineseGenerators } from "./chinese/index.js";
import { coloringGenerators } from "./coloring/index.js";
import { mathGenerators } from "./math/index.js";
import { philosophyGenerators } from "./philosophy/index.js";
import { readingGenerators } from "./reading/index.js";
import { scienceGenerators } from "./science/index.js";
import type { Generator } from "./types.js";

export const GENERATORS: Readonly<Record<string, Generator>> = {
  ...mathGenerators,
  ...readingGenerators,
  ...chineseGenerators,
  ...scienceGenerators,
  ...philosophyGenerators,
  ...coloringGenerators,
};

export function getGenerator(id: string): Generator {
  const g = GENERATORS[id];
  if (!g) throw new Error(`No generator registered for "${id}"`);
  return g;
}
