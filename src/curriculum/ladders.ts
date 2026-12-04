import type { SubjectId } from "../core/schema.js";

/**
 * A ladder is an ordered list of small skill steps (Kumon-style). A child sits on one
 * level per subject; the 1-10 difficulty knob tunes how hard sheets are *within* that level.
 * Levels are open-ended: append new ones at the end and existing progress keeps working.
 */
export interface Level {
  readonly id: string;
  readonly subject: SubjectId;
  readonly title: string;
  readonly skill: string;
  /** Key into the generator registry. */
  readonly generator: string;
  /** Kumon-style target completion time at mid difficulty. */
  readonly targetMinutes: number;
  /** Generator-specific settings. */
  readonly params?: Readonly<Record<string, string | number | boolean>>;
}

const L = (
  subject: SubjectId,
  id: string,
  title: string,
  skill: string,
  generator: string,
  targetMinutes: number,
  params?: Level["params"],
): Level => ({ subject, id, title, skill, generator, targetMinutes, params });

const MATH: readonly Level[] = [
  L("math", "M-DIGITS", "Writing digits", "Trace and write 0-9, then to 20", "math.digits", 8),
  L("math", "M-COUNT", "Counting objects", "Count pictures and write the number", "math.count", 8),
  L("math", "M-SEQUENCE", "Number order", "Fill in missing numbers; count on, back and by 2s/5s/10s", "math.sequence", 8),
  L("math", "M-COMPARE", "More and less", "Compare groups and numbers; use > < =", "math.compare", 8),
  L("math", "M-ADD5", "Adding within 5", "Addition facts with sums to 5, with pictures", "math.arith", 8, { op: "add", max: 5 }),
  L("math", "M-ADD10", "Adding within 10", "Addition facts with sums to 10", "math.arith", 8, { op: "add", max: 10 }),
  L("math", "M-SUB10", "Subtracting within 10", "Subtraction facts from 10", "math.arith", 8, { op: "sub", max: 10 }),
  L("math", "M-BONDS", "Number bonds", "Part-part-whole; make 10", "math.bonds", 8),
  L("math", "M-ADDSUB20", "Add and subtract to 20", "Mixed facts within 20, missing numbers", "math.arith", 10, { op: "mixed", max: 20 }),
  L("math", "M-2DIGIT", "Two-digit add & subtract", "Column addition/subtraction, then regrouping", "math.twodigit", 12),
  L("math", "M-GROUPS", "Equal groups", "Skip counting and early multiplication", "math.groups", 10),
  L("math", "M-3DIGIT", "Three-digit add & subtract", "Column addition and subtraction to 999, with regrouping", "math.threedigit", 12),
  L("math", "M-MULT", "Multiplication facts", "Times tables 2–10, dot arrays and missing factors", "math.mult", 10),
  L("math", "M-DIV", "Division and sharing", "Equal sharing, division facts and remainders", "math.div", 10),
  L("math", "M-TIME", "Telling time", "Analog clocks, 5-minute intervals and elapsed time", "math.time", 10),
  L("math", "M-MONEY", "Coins and money", "Count coins and dollars, make change", "math.money", 10),
  L("math", "M-FRACTIONS", "Fractions", "Visual halves to eighths, comparing and equivalent fractions", "math.fractions", 12),
];

const READING: readonly Level[] = [
  L("reading", "R-UPPER", "Capital letters", "Trace and write A-Z", "reading.trace", 8, { case: "upper" }),
  L("reading", "R-LOWER", "Lowercase letters", "Trace and write a-z", "reading.trace", 8, { case: "lower" }),
  L("reading", "R-MATCH", "Big and small letters", "Match capitals to lowercase", "reading.match", 6),
  L("reading", "R-SOUNDS", "First sounds", "Hear the first sound and find its letter", "reading.sounds", 8),
  L("reading", "R-CVC", "Three-letter words", "Blend and spell CVC words", "reading.cvc", 10),
  L("reading", "R-SIGHT", "Sight words", "Read and write high-frequency words", "reading.sight", 10),
  L("reading", "R-SENTENCES", "Reading sentences", "Read a sentence and match its picture", "reading.sentences", 10),
  L("reading", "R-PASSAGE", "Reading stories", "Read short passages and answer questions", "reading.passage", 15),
];

const CHINESE: readonly Level[] = [
  L("chinese", "C-STROKES", "笔画 Basic strokes", "Basic strokes inside 田字格", "chinese.hanzi", 10, { set: "strokes" }),
  L("chinese", "C-NUMBERS", "数字 Numbers", "一 to 十", "chinese.hanzi", 10, { set: "numbers" }),
  L("chinese", "C-NATURE", "自然 Nature", "日 月 山 水 火 ...", "chinese.hanzi", 12, { set: "nature" }),
  L("chinese", "C-BODY", "身体 People & body", "人 口 手 目 ...", "chinese.hanzi", 12, { set: "body" }),
  L("chinese", "C-FAMILY", "家 Family", "爸 妈 我 你 ...", "chinese.hanzi", 12, { set: "family" }),
  L("chinese", "C-ANIMALS", "动物 Animals", "牛 马 羊 鸟 ...", "chinese.hanzi", 12, { set: "animals" }),
  L("chinese", "C-POSITION", "方位 Colors & places", "上 下 左 右 红 白 ...", "chinese.hanzi", 12, { set: "position" }),
  L("chinese", "C-ACTIONS", "动作 Actions", "吃 喝 看 听 ...", "chinese.hanzi", 12, { set: "actions" }),
  // School-list levels: set `known` (and `learning`) on the child's chinese settings to match the class character list.
  L("chinese", "C-WORDS", "词语 Words & sentences", "New characters from the learning list, fill-in words, read sentences", "chinese.words", 15),
  L("chinese", "C-READ", "短文 Short stories", "Read a story in known characters and answer questions", "chinese.story", 15),
];

const SCIENCE_TOPICS = [
  ["S-SENSES", "Five senses"],
  ["S-LIVING", "Living or not living"],
  ["S-ANIMALS", "Animals and homes"],
  ["S-PLANTS", "How plants grow"],
  ["S-WEATHER", "Weather and seasons"],
  ["S-BODY", "My amazing body"],
  ["S-WATER", "Water: ice, liquid, steam"],
  ["S-FORCES", "Push, pull, sink, float"],
  ["S-LIFECYCLES", "Life cycles"],
  ["S-SPACE", "Sun, moon and stars"],
] as const;

const SCIENCE: readonly Level[] = SCIENCE_TOPICS.map(([id, title]) =>
  L("science", id, title, title, "science.topic", 15, { topic: id }),
);

const PHILOSOPHY_THEMES = [
  ["P-FEELINGS", "Feelings"],
  ["P-FRIENDSHIP", "Friendship"],
  ["P-FAIRNESS", "Fairness and sharing"],
  ["P-HONESTY", "Truth and promises"],
  ["P-SAMENESS", "Same or different?"],
  ["P-REAL", "Real or pretend?"],
  ["P-ANIMALS", "Do animals think?"],
  ["P-RULES", "Rules and being good"],
] as const;

const PHILOSOPHY: readonly Level[] = PHILOSOPHY_THEMES.map(([id, title]) =>
  L("philosophy", id, title, title, "philosophy.theme", 15, { theme: id }),
);

const COLORING: readonly Level[] = [
  L("coloring", "K-DIGITS", "Color by number", "Find each digit and color it", "coloring.mosaic", 15, { mode: "digits" }),
  L("coloring", "K-LETTERS", "Color by letter", "Find each letter and color it", "coloring.mosaic", 15, { mode: "letters" }),
  L("coloring", "K-MATH", "Color by answer", "Solve, then color by the answer", "coloring.mosaic", 20, { mode: "math" }),
  L("coloring", "K-PAGES", "Coloring pages", "Theme coloring pages", "coloring.page", 15),
];

export const LADDERS: Readonly<Record<SubjectId, readonly Level[]>> = {
  math: MATH,
  reading: READING,
  chinese: CHINESE,
  science: SCIENCE,
  philosophy: PHILOSOPHY,
  coloring: COLORING,
};

export function levelsFor(subject: SubjectId): readonly Level[] {
  return LADDERS[subject];
}

export function findLevel(subject: SubjectId, id: string): Level | undefined {
  return LADDERS[subject].find((l) => l.id === id);
}

export function getLevel(subject: SubjectId, id: string): Level {
  const level = findLevel(subject, id);
  if (!level) {
    const known = LADDERS[subject].map((l) => l.id).join(", ");
    throw new Error(`Unknown ${subject} level "${id}". Known levels: ${known}`);
  }
  return level;
}

/** Next level on the ladder, or undefined at the top. */
export function nextLevel(subject: SubjectId, id: string): Level | undefined {
  const ladder = LADDERS[subject];
  const idx = ladder.findIndex((l) => l.id === id);
  return idx >= 0 ? ladder[idx + 1] : undefined;
}
