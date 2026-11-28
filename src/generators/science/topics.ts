import { z } from "zod";

/** Built-in science topics for ages ~4-7. Hands-on first, then words. */
export const SortItem = z.tuple([z.string(), z.string(), z.number().int().min(0).max(1)]);
export const ScienceTopic = z.object({
  title: z.string().min(1),
  bigIdea: z.string().min(10),
  sort: z.object({
    prompt: z.string(),
    categories: z.tuple([z.string(), z.string()]),
    items: z.array(SortItem).min(4).max(10),
  }),
  experiment: z.object({ title: z.string(), steps: z.array(z.string()).min(2).max(6) }),
  draw: z.string(),
  questions: z.array(z.object({ q: z.string(), a: z.string() })).min(2).max(5),
  predict: z.object({ q: z.string(), a: z.string() }),
});
export type ScienceTopic = z.infer<typeof ScienceTopic>;

type T = ScienceTopic;

export const SCIENCE_TOPICS: Readonly<Record<string, readonly T[]>> = {
  "S-SENSES": [
    {
      title: "My five senses",
      bigIdea: "We learn about the world with our five senses: we see with our eyes, hear with our ears, smell with our nose, taste with our tongue, and touch with our skin.",
      sort: { prompt: "Which sense do you use most?", categories: ["👀 see", "👂 hear"], items: [["🌈", "rainbow", 0], ["🔔", "bell", 1], ["🎺", "trumpet", 1], ["⭐", "star", 0], ["🐶", "barking dog", 1], ["📖", "picture book", 0]] },
      experiment: { title: "Mystery bag", steps: ["A grown-up puts 3 objects in a bag.", "Close your eyes and feel one.", "Guess what it is before you look!"] },
      draw: "Draw something that smells good.",
      questions: [
        { q: "What body part do you use to hear?", a: "ears" },
        { q: "Name something that feels soft.", a: "(e.g. a blanket, a cat)" },
      ],
      predict: { q: "If you hold your nose, will food taste the same? Try it with an apple!", a: "No — smell helps us taste, so it tastes weaker" },
    },
  ],
  "S-LIVING": [
    {
      title: "Living or not living?",
      bigIdea: "Living things grow, need food and water, and make more of their kind. Rocks and toys do not grow or eat, so they are not living.",
      sort: { prompt: "Is it living?", categories: ["🌱 living", "🪨 not living"], items: [["🐶", "dog", 0], ["🪨", "rock", 1], ["🌳", "tree", 0], ["🚗", "car", 1], ["🐝", "bee", 0], ["🧸", "teddy bear", 1], ["🍄", "mushroom", 0], ["✏️", "pencil", 1]] },
      experiment: { title: "Living hunt", steps: ["Go outside or look out a window.", "Find 3 living things and 3 non-living things.", "Tell a grown-up how you knew."] },
      draw: "Draw a living thing you saw today.",
      questions: [
        { q: "Does a tree need water?", a: "yes" },
        { q: "Why is a teddy bear not living?", a: "it does not grow, eat or breathe" },
      ],
      predict: { q: "A seed looks like a tiny rock. Is it living? How could we find out?", a: "Yes — plant it and see if it grows" },
    },
  ],
  "S-ANIMALS": [
    {
      title: "Animals and their homes",
      bigIdea: "Animals live where they can find food, water and shelter. Fish live in water, birds build nests, and bears sleep in dens.",
      sort: { prompt: "Where does it live?", categories: ["🌊 water", "🌳 land"], items: [["🐟", "fish", 0], ["🐻", "bear", 1], ["🐙", "octopus", 0], ["🐇", "rabbit", 1], ["🐋", "whale", 0], ["🦊", "fox", 1], ["🦀", "crab", 0], ["🐿️", "squirrel", 1]] },
      experiment: { title: "Build a nest", steps: ["Collect twigs, grass and leaves.", "Try to build a little nest.", "Can it hold a small ball like an egg?"] },
      draw: "Draw an animal in its home.",
      questions: [
        { q: "Where does a bird lay its eggs?", a: "in a nest" },
        { q: "Why does a fish need water?", a: "it breathes in water with its gills" },
      ],
      predict: { q: "A frog lives in water AND on land. Which box should it go in?", a: "Both — it is an amphibian" },
    },
  ],
  "S-PLANTS": [
    {
      title: "How plants grow",
      bigIdea: "A plant starts as a seed. With soil, water and sunlight it grows roots, a stem, leaves, and sometimes flowers and fruit.",
      sort: { prompt: "Does a plant need it?", categories: ["✅ needs", "❌ does not need"], items: [["💧", "water", 0], ["☀️", "sunlight", 0], ["🍕", "pizza", 1], ["🟫", "soil", 0], ["📺", "TV", 1], ["💨", "air", 0]] },
      experiment: { title: "Bean in a bag", steps: ["Wet a paper towel and put it in a clear bag.", "Add a dry bean.", "Tape it to a sunny window.", "Check every day: what comes out first?"] },
      draw: "Draw a plant. Label the roots, stem and leaves.",
      questions: [
        { q: "What part of the plant is under the ground?", a: "the roots" },
        { q: "What do leaves need to make food?", a: "sunlight" },
      ],
      predict: { q: "What will happen to a plant kept in a dark closet?", a: "It turns pale/yellow and grows weak" },
    },
  ],
  "S-WEATHER": [
    {
      title: "Weather and seasons",
      bigIdea: "Weather is what the sky and air are like today: sunny, rainy, windy, cloudy or snowy. The seasons are spring, summer, fall and winter.",
      sort: { prompt: "Hot day or cold day?", categories: ["🥵 hot", "🥶 cold"], items: [["🩳", "shorts", 0], ["🧤", "mittens", 1], ["🍦", "ice cream", 0], ["⛄", "snowman", 1], ["🏖️", "beach", 0], ["🧣", "scarf", 1]] },
      experiment: { title: "Weather watcher", steps: ["Each morning, look outside.", "Draw a sun, cloud, raindrop or snowflake on a calendar.", "After a week, count: which weather happened most?"] },
      draw: "Draw yourself dressed for today's weather.",
      questions: [
        { q: "What falls from clouds when it rains?", a: "water / raindrops" },
        { q: "Which season is the coldest?", a: "winter" },
      ],
      predict: { q: "Dark gray clouds are coming. What weather might happen next?", a: "rain or a storm" },
    },
  ],
  "S-BODY": [
    {
      title: "My amazing body",
      bigIdea: "Your heart pumps blood, your lungs breathe air, your bones hold you up, and your muscles help you move. Food and sleep give your body energy.",
      sort: { prompt: "Healthy habit or not?", categories: ["💪 healthy", "🙅 not healthy"], items: [["🥦", "veggies", 0], ["🛌", "good sleep", 0], ["🍭", "candy all day", 1], ["🪥", "brushing teeth", 0], ["📱", "screens all night", 1], ["🚴", "riding a bike", 0]] },
      experiment: { title: "Heartbeat check", steps: ["Put your hand on your chest. Feel your heartbeat.", "Do 20 jumping jacks.", "Feel again. Is it faster or slower?"] },
      draw: "Draw your favorite way to move your body.",
      questions: [
        { q: "What does your heart do?", a: "pumps blood" },
        { q: "What do your lungs fill with?", a: "air" },
      ],
      predict: { q: "Why does your heart beat faster when you run?", a: "your muscles need more blood and air" },
    },
  ],
  "S-WATER": [
    {
      title: "Water: ice, liquid, steam",
      bigIdea: "Water can be a solid (ice), a liquid (water) or a gas (steam). Cold makes water freeze into ice. Heat makes ice melt and water turn into steam.",
      sort: { prompt: "Solid or liquid?", categories: ["🧊 solid", "💧 liquid"], items: [["🧊", "ice cube", 0], ["🥛", "milk", 1], ["🪨", "rock", 0], ["🧃", "juice", 1], ["🧱", "brick", 0], ["🌧️", "rain", 1]] },
      experiment: { title: "Melting race", steps: ["Put one ice cube in the sun and one in the shade.", "Guess which melts first.", "Check every 5 minutes."] },
      draw: "Draw water in all three forms.",
      questions: [
        { q: "What happens to ice when it gets warm?", a: "it melts" },
        { q: "What do we call water when it is very hot and floats up?", a: "steam" },
      ],
      predict: { q: "If you put a cup of water in the freezer overnight, what will you find?", a: "ice" },
    },
  ],
  "S-FORCES": [
    {
      title: "Push, pull, sink, float",
      bigIdea: "A push or a pull makes things move, stop or change direction. Some things float on water and some sink, depending on how heavy they are for their size.",
      sort: { prompt: "Will it sink or float?", categories: ["⬇️ sink", "🛟 float"], items: [["🪙", "coin", 0], ["🍃", "leaf", 1], ["🔑", "key", 0], ["🦆", "rubber duck", 1], ["🪨", "stone", 0], ["🍎", "apple", 1]] },
      experiment: { title: "Sink or float test", steps: ["Fill a bowl with water.", "Guess first: sink or float?", "Drop in each object and check your guess."] },
      draw: "Draw something you push and something you pull.",
      questions: [
        { q: "Is opening a door a push or a pull?", a: "it can be either! (pull to open toward you)" },
        { q: "Did the coin sink or float?", a: "sink" },
      ],
      predict: { q: "A ball of clay sinks. What if you shape it into a little boat?", a: "it can float" },
    },
  ],
  "S-LIFECYCLES": [
    {
      title: "Life cycles",
      bigIdea: "Living things change as they grow. A butterfly starts as an egg, hatches into a caterpillar, makes a chrysalis, and comes out as a butterfly.",
      sort: { prompt: "Baby or grown-up?", categories: ["🍼 baby", "🧑 grown-up"], items: [["🐣", "chick", 0], ["🐔", "hen", 1], ["🐛", "caterpillar", 0], ["🦋", "butterfly", 1], ["🐸", "frog", 1], ["🥚", "egg", 0]] },
      experiment: { title: "My life cycle", steps: ["Look at a baby photo of yourself.", "Compare it to you now.", "Talk about 3 things that changed."] },
      draw: "Draw the 4 steps: egg → caterpillar → chrysalis → butterfly.",
      questions: [
        { q: "What does a caterpillar turn into?", a: "a butterfly" },
        { q: "What hatches from a frog's egg?", a: "a tadpole" },
      ],
      predict: { q: "What will a tadpole grow into?", a: "a frog" },
    },
  ],
  "S-SPACE": [
    {
      title: "Sun, moon and stars",
      bigIdea: "The sun is a star that gives us light and warmth. The Earth spins, so we get day and night. The moon goes around the Earth and seems to change shape.",
      sort: { prompt: "Day sky or night sky?", categories: ["☀️ day", "🌙 night"], items: [["🌞", "sun", 0], ["⭐", "stars", 1], ["🌈", "rainbow", 0], ["🦉", "owl hunting", 1], ["🌙", "moon", 1], ["🌤️", "blue sky", 0]] },
      experiment: { title: "Shadow clock", steps: ["Stand a stick in the ground on a sunny day.", "Mark the end of its shadow in the morning.", "Mark it again after lunch. Did it move?"] },
      draw: "Draw the moon tonight. What shape is it?",
      questions: [
        { q: "Which star is closest to Earth?", a: "the sun" },
        { q: "Why is it dark at night?", a: "our side of the Earth faces away from the sun" },
      ],
      predict: { q: "Will your shadow be longer in the morning or at noon?", a: "morning (sun is low)" },
    },
  ],
};

export const SCIENCE_TOPIC_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "bigIdea", "sort", "experiment", "draw", "questions", "predict"],
  properties: {
    title: { type: "string" },
    bigIdea: { type: "string" },
    sort: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "categories", "items"],
      properties: {
        prompt: { type: "string" },
        categories: { type: "array", items: { type: "string" } },
        items: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["emoji", "label", "category"],
            properties: { emoji: { type: "string" }, label: { type: "string" }, category: { type: "integer", enum: [0, 1] } },
          },
        },
      },
    },
    experiment: {
      type: "object",
      additionalProperties: false,
      required: ["title", "steps"],
      properties: { title: { type: "string" }, steps: { type: "array", items: { type: "string" } } },
    },
    draw: { type: "string" },
    questions: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" } } },
    },
    predict: { type: "object", additionalProperties: false, required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" } } },
  },
} as const;

/** Shape the AI returns (objects instead of tuples, which structured outputs handle better). */
const AiScienceTopic = ScienceTopic.extend({
  sort: z.object({
    prompt: z.string(),
    categories: z.array(z.string()).length(2),
    items: z.array(z.object({ emoji: z.string(), label: z.string(), category: z.union([z.literal(0), z.literal(1)]) })).min(4).max(10),
  }),
});

export function parseAiScienceTopic(value: unknown): ScienceTopic {
  const t = AiScienceTopic.parse(value);
  return ScienceTopic.parse({
    ...t,
    sort: {
      prompt: t.sort.prompt,
      categories: [t.sort.categories[0], t.sort.categories[1]],
      items: t.sort.items.map((i) => [i.emoji, i.label, i.category]),
    },
  });
}
