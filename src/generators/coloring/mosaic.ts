import type { Rng } from "../../core/rng.js";

/** Original pixel-art pictures. '.' = leave white; letters are palette keys. */
export const PATTERNS: Readonly<Record<string, readonly string[]>> = {
  heart: ["........", ".RR..RR.", "RRRRRRRR", "RRRRRRRR", "RRRRRRRR", ".RRRRRR.", "..RRRR..", "...RR..."],
  tree: ["...GG...", "..GGGG..", ".GGGGGG.", "GGGGGGGG", ".GGGGGG.", "...NN...", "...NN...", "..NNNN.."],
  apple: ["...NG...", "...N....", ".RRRRRR.", "RRRRRRRR", "RRRRRRRR", "RRRRRRRR", ".RRRRRR.", "..RR.RR."],
  house: ["...RR...", "..RRRR..", ".RRRRRR.", "RRRRRRRR", ".YYYYYY.", ".YBYYBY.", ".YYNNYY.", ".YYNNYY."],
  rocket: ["...RR...", "..BBBB..", "..BYYB..", "..BBBB..", "..BBBB..", ".RBBBBR.", "RR.OO.RR", "...OO..."],
  cat: ["O......O", "OO....OO", "OOOOOOOO", "OKOOOOKO", "OOOOOOOO", "OOOPPOOO", ".OOOOOO.", "..OOOO.."],
  flower: ["..PPP...", ".PPYPP..", "..PPP...", "...G....", ".G.G.G..", "..GGG...", "...G....", "...G...."],
};

export const PALETTE: Readonly<Record<string, readonly [name: string, hex: string]>> = {
  R: ["red", "#e53935"],
  O: ["orange", "#fb8c00"],
  Y: ["yellow", "#fdd835"],
  G: ["green", "#43a047"],
  B: ["blue", "#1e88e5"],
  P: ["pink", "#f06292"],
  N: ["brown", "#8d6e63"],
  K: ["black", "#212121"],
  S: ["light blue", "#90caf9"],
};

export interface MosaicKey {
  readonly colorKey: string;
  readonly label: string;
}

export interface Mosaic {
  readonly name: string;
  /** Rows of cells; each cell is the palette key ('.' = blank) and its printed label. */
  readonly cells: ReadonlyArray<ReadonlyArray<{ readonly color: string; readonly label: string }>>;
  readonly key: readonly MosaicKey[];
}

/**
 * Build a color-by-X mosaic. `labelFor(value)` turns each color's assigned value into the
 * text printed in a cell (a digit, a letter, or a math fact whose answer is that value).
 */
export function buildMosaic(opts: {
  pattern: string;
  /** Distinct values, one per color (e.g. [1,2,3] or ["a","m","s"]). */
  values: readonly (string | number)[];
  labelFor: (value: string | number, rng: Rng) => string;
  /** Paint blank cells as sky, so the background is numbered too. */
  sky: boolean;
  rng: Rng;
}): Mosaic {
  const rows = PATTERNS[opts.pattern];
  if (!rows) throw new Error(`Unknown mosaic pattern "${opts.pattern}"`);
  const grid = rows.map((r) => r.split("").map((c) => (c === "." && opts.sky ? "S" : c)));
  const colors = [...new Set(grid.flat().filter((c) => c !== "."))].sort();
  if (opts.values.length < colors.length) {
    throw new Error(`Pattern "${opts.pattern}" needs ${colors.length} values, got ${opts.values.length}`);
  }
  const valueOf = new Map(colors.map((c, i) => [c, opts.values[i]!]));
  const cells = grid.map((row) =>
    row.map((color) => ({ color, label: color === "." ? "" : opts.labelFor(valueOf.get(color)!, opts.rng) })),
  );
  const key = colors.map((c) => ({ colorKey: c, label: String(valueOf.get(c)) }));
  return { name: opts.pattern, cells, key };
}

export function colorCount(pattern: string, sky: boolean): number {
  const rows = PATTERNS[pattern] ?? [];
  return new Set(rows.join("").split("").map((c) => (c === "." && sky ? "S" : c)).filter((c) => c !== ".")).size;
}
