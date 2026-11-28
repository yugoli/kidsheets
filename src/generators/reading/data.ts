/** Word and picture banks for early literacy. Emoji double as printable pictures. */

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Kumon/Handwriting-Without-Tears-ish order: easy straight-line letters first. */
export const UPPER_ORDER = "LFEHTIDPBRNMVWXYZKAJUCOQGS".split("");
export const LOWER_ORDER = "lticoaduegqfjrnmhbpkvwxyzs".split("");

export const LETTER_PICTURES: Readonly<Record<string, readonly [emoji: string, word: string]>> = {
  A: ["🍎", "apple"],
  B: ["🐻", "bear"],
  C: ["🐱", "cat"],
  D: ["🐶", "dog"],
  E: ["🥚", "egg"],
  F: ["🐟", "fish"],
  G: ["🍇", "grapes"],
  H: ["🎩", "hat"],
  I: ["🐛", "insect"],
  J: ["🧃", "juice"],
  K: ["🪁", "kite"],
  L: ["🍋", "lemon"],
  M: ["🌙", "moon"],
  N: ["🪺", "nest"],
  O: ["🐙", "octopus"],
  P: ["🐷", "pig"],
  Q: ["👑", "queen"],
  R: ["🐰", "rabbit"],
  S: ["☀️", "sun"],
  T: ["🐯", "tiger"],
  U: ["☂️", "umbrella"],
  V: ["🎻", "violin"],
  W: ["🍉", "watermelon"],
  X: ["🦊", "fox"],
  Y: ["🪀", "yo-yo"],
  Z: ["🦓", "zebra"],
};

export const CVC_WORDS: ReadonlyArray<readonly [word: string, emoji: string]> = [
  ["cat", "🐱"],
  ["dog", "🐶"],
  ["pig", "🐷"],
  ["hat", "🎩"],
  ["sun", "☀️"],
  ["bus", "🚌"],
  ["bed", "🛏️"],
  ["cup", "☕"],
  ["fox", "🦊"],
  ["box", "📦"],
  ["bug", "🐛"],
  ["hen", "🐔"],
  ["map", "🗺️"],
  ["pen", "🖊️"],
  ["net", "🥅"],
  ["van", "🚐"],
  ["web", "🕸️"],
  ["bat", "🦇"],
  ["rat", "🐀"],
  ["log", "🪵"],
  ["leg", "🦵"],
  ["pin", "📌"],
  ["jet", "✈️"],
  ["six", "6️⃣"],
  ["ten", "🔟"],
];

/** Dolch lists, grouped by tier. */
export const SIGHT_WORDS: readonly (readonly string[])[] = [
  "a and away big blue can come down find for funny go help here I in is it jump little look make me my not one play red run said see the three to two up we where yellow you".split(" "),
  "all am are at ate be black brown but came did do eat four get good have he into like must new no now on our out please pretty ran ride saw say she so soon that there they this too under want was well went what white who will with yes".split(" "),
  "after again an any as ask by could every fly from give going had has her him his how just know let live may of old once open over put round some stop take thank them then think walk were when".split(" "),
];

/** Simple decodable sentence templates: [sentence, matching emoji, distractor emoji]. */
export const SENTENCES: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["The cat is on the bed.", "🐱🛏️", ["🐶🛁", "🐷🌳"]],
  ["I see a big red bus.", "🚌", ["🚲", "🚀"]],
  ["The dog can run.", "🐕💨", ["🐟🌊", "🐦🌳"]],
  ["A fish is in the water.", "🐟🌊", ["🐱🛏️", "🦊🌲"]],
  ["The sun is up.", "🌞", ["🌙", "🌧️"]],
  ["We like to eat cake.", "🎂", ["🥕", "🧦"]],
  ["The bird is in a tree.", "🐦🌳", ["🐦🚗", "🐟🌳"]],
  ["Mom has a blue hat.", "👒", ["🧤", "👟"]],
  ["The frog can jump.", "🐸", ["🐌", "🐢"]],
  ["Look at the yellow duck.", "🦆", ["🐄", "🐑"]],
  ["The fox is in the box.", "🦊📦", ["🦊🌳", "🐻📦"]],
  ["I have two little pigs.", "🐷🐷", ["🐷", "🐮🐮"]],
  ["The moon is out at night.", "🌙", ["🌞", "🌈"]],
  ["She plays with a ball.", "⚽", ["🪁", "🧸"]],
  ["It is cold and snowy.", "❄️", ["🏖️", "🌻"]],
  ["The bee is on a flower.", "🐝🌸", ["🐝🍎", "🐞🌸"]],
];
