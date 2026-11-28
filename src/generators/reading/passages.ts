import { z } from "zod";
import type { Rng } from "../../core/rng.js";
import type { TextService } from "../types.js";

export interface Passage {
  readonly title: string;
  readonly text: string;
  readonly questions: ReadonlyArray<{ readonly q: string; readonly a: string }>;
  /** 1 = very short / simple, 3 = longer with inference. */
  readonly tier: 1 | 2 | 3;
}

export const PassageSchema = z.object({
  title: z.string().min(1).max(80),
  text: z.string().min(40).max(1500),
  questions: z.array(z.object({ q: z.string().min(3), a: z.string().min(1) })).min(2).max(6),
});

/** Original built-in passages so the tool works offline. */
export const PASSAGES: readonly Passage[] = [
  {
    tier: 1,
    title: "The Red Hen",
    text: "A red hen sat in the sun. She had six eggs. One day, the eggs began to crack. Out came six little chicks! The hen was glad. The chicks ran to her and sat under her wings.",
    questions: [
      { q: "What color is the hen?", a: "red" },
      { q: "How many eggs did she have?", a: "six" },
      { q: "Where did the chicks sit?", a: "under her wings" },
    ],
  },
  {
    tier: 1,
    title: "Kai's Kite",
    text: "Kai has a kite. It is green and long. Kai runs and runs. The wind lifts the kite up, up, up! It goes over the trees. Kai holds the string tight so the kite will not fly away.",
    questions: [
      { q: "What color is the kite?", a: "green" },
      { q: "What lifts the kite up?", a: "the wind" },
      { q: "Why does Kai hold the string tight?", a: "so the kite will not fly away" },
    ],
  },
  {
    tier: 1,
    title: "Rain Day",
    text: "It is raining. Ana puts on her boots and her coat. She jumps in a big puddle. Splash! A frog jumps too. Ana and the frog both like the rain.",
    questions: [
      { q: "What does Ana put on?", a: "boots and a coat" },
      { q: "Who else jumps in the puddle?", a: "a frog" },
      { q: "Do you like rain? Why or why not?", a: "(own answer)" },
    ],
  },
  {
    tier: 2,
    title: "The Lost Mitten",
    text: "On a snowy morning, Leo found one blue mitten on the path. It was small, too small for him. He looked around and saw footprints in the snow. They were tiny, like a little kid's. Leo followed the footprints to a yellow house. A girl was at the window, holding just one blue mitten. Leo smiled and knocked on the door.",
    questions: [
      { q: "What did Leo find?", a: "a blue mitten" },
      { q: "How did Leo know where to go?", a: "he followed the footprints" },
      { q: "Who do you think lost the mitten? How do you know?", a: "the girl at the window — she had the other mitten" },
    ],
  },
  {
    tier: 2,
    title: "Seeds in a Cup",
    text: "Mei put soil in a cup. She pressed three bean seeds into the soil and gave them water. Every day she put the cup by the sunny window. After five days, a tiny green shoot poked out. After ten days, there were two leaves. Mei drew a picture of her plant each day so she could see how much it grew.",
    questions: [
      { q: "How many seeds did Mei plant?", a: "three" },
      { q: "What did the plant need to grow?", a: "soil, water and sun" },
      { q: "Why did Mei draw a picture every day?", a: "to see how much it grew" },
    ],
  },
  {
    tier: 2,
    title: "The Turtle Race",
    text: "Sam and his turtle, Pebble, entered the backyard race. The other pets were fast. A puppy zoomed ahead, but it stopped to chase a butterfly. A kitten ran, but it curled up in a sunny spot and fell asleep. Pebble kept walking, slow and steady, all the way to the finish line.",
    questions: [
      { q: "What is the turtle's name?", a: "Pebble" },
      { q: "Why did the puppy stop?", a: "to chase a butterfly" },
      { q: "Who won the race? Why?", a: "Pebble, because it kept going" },
    ],
  },
  {
    tier: 3,
    title: "The Night Owl",
    text: "Most birds sleep when it gets dark, but owls are different. An owl rests during the day, often in a hollow tree. When the sun goes down, it opens its huge eyes and listens. Owls can hear a tiny mouse moving under the leaves. Their feathers are soft at the edges, so they fly almost without a sound. By morning, the owl returns to its tree to sleep while other birds wake up and sing.",
    questions: [
      { q: "When does an owl sleep?", a: "during the day" },
      { q: "How does an owl find a mouse in the dark?", a: "it listens / has great hearing (and big eyes)" },
      { q: "Why do you think quiet flying helps an owl?", a: "the mouse can't hear it coming" },
      { q: "How is an owl different from most birds?", a: "it is awake at night" },
    ],
  },
  {
    tier: 3,
    title: "Nina's Bridge",
    text: "Nina wanted her toy car to cross a gap between two chairs. First she tried one sheet of paper. It bent, and the car fell. Then she folded the paper back and forth like a fan and tried again. This time the paper held the car! Nina was surprised that the same paper could be so much stronger. She decided to test how many coins the folded bridge could hold.",
    questions: [
      { q: "What problem did Nina want to solve?", a: "getting the car across the gap" },
      { q: "What happened the first time?", a: "the paper bent and the car fell" },
      { q: "What did she change?", a: "she folded the paper like a fan" },
      { q: "What do you predict will happen with the coins?", a: "(own answer: prediction)" },
    ],
  },
];

export function tierFor(difficulty: number): 1 | 2 | 3 {
  return difficulty <= 3 ? 1 : difficulty <= 7 ? 2 : 3;
}

export function pickPassage(difficulty: number, sheetIndex: number): Passage {
  const tier = tierFor(difficulty);
  const pool = PASSAGES.filter((p) => p.tier === tier);
  return pool[sheetIndex % pool.length]!;
}

const PASSAGE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "text", "questions"],
  properties: {
    title: { type: "string" },
    text: { type: "string" },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["q", "a"],
        properties: { q: { type: "string" }, a: { type: "string" } },
      },
    },
  },
} as const;

const WORDS_BY_TIER = { 1: "40-60", 2: "70-100", 3: "110-150" } as const;

/** Ask Claude for a fresh passage; caller falls back to the bank on any failure. */
export async function generatePassage(text: TextService, opts: { age: number; difficulty: number; rng: Rng; cacheKey?: string }): Promise<Passage> {
  const tier = tierFor(opts.difficulty);
  const themes = ["animals", "a friendly neighborhood", "weather", "a small science discovery", "a family outing", "solving a problem", "a garden", "the ocean"];
  const theme = opts.rng.pick(themes);
  const result = await text.generateJson({
    cacheKey: opts.cacheKey,
    system:
      "You write original, warm, age-appropriate reading passages for young children's printable worksheets. Use simple, decodable vocabulary for the level, concrete details, and gender-neutral or varied names. No scary, violent, or brand-name content.",
    prompt: `Write one reading passage for a ${opts.age}-year-old about ${theme}. Length: ${WORDS_BY_TIER[tier]} words. Then write ${tier === 3 ? 4 : 3} comprehension questions with short answers: start with literal recall${tier >= 2 ? ", include one 'why/how do you know' inference question" : ""}${tier === 3 ? ", and end with a prediction or opinion question (answer '(own answer)')" : ""}.`,
    schema: PASSAGE_JSON_SCHEMA,
    parse: (v) => PassageSchema.parse(v),
  });
  return { ...result, tier };
}
