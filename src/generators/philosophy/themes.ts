import { z } from "zod";

/**
 * Philosophy for Children (P4C) style: a tiny story, then open questions with no single
 * right answer. The goal is reasons ("because..."), listening, and changing your mind.
 */
export const PhilosophyStory = z.object({
  title: z.string().min(1),
  emoji: z.string(),
  story: z.string().min(20),
  bigQuestion: z.string().min(5),
  questions: z.array(z.string().min(3)).min(2).max(5),
  /** Statements for the agree / not sure / disagree poll. */
  poll: z.array(z.string().min(3)).min(2).max(4),
  draw: z.string(),
});
export type PhilosophyStory = z.infer<typeof PhilosophyStory>;

export const PHILOSOPHY_THEMES: Readonly<Record<string, readonly PhilosophyStory[]>> = {
  "P-FEELINGS": [
    {
      title: "The Rainy Picnic",
      emoji: "🌧️🧺",
      story: "Ivy planned a picnic, but it rained. First she felt sad. Then her brother built a blanket fort and they had the picnic inside. Ivy laughed. 'I was sad and now I'm happy,' she said. 'Can I feel two things in one day?'",
      bigQuestion: "Can you feel happy and sad at the same time?",
      questions: ["Where do you feel feelings in your body?", "Can a feeling change? What makes it change?", "Is it okay to feel angry?"],
      poll: ["It is okay to cry.", "Animals have feelings too.", "You can choose how you feel."],
      draw: "Draw a face for how you feel right now.",
    },
    {
      title: "Brave Theo",
      emoji: "🦁",
      story: "Theo was scared to jump into the pool. His legs shook. He held his dad's hand, counted to three, and jumped. 'Was I brave even though I was scared?' Theo asked.",
      bigQuestion: "Can you be brave and scared at the same time?",
      questions: ["What does being brave mean?", "Is it brave to say 'I need help'?", "What is something brave you did?"],
      poll: ["Brave people never feel scared.", "Saying sorry can be brave.", "Grown-ups get scared too."],
      draw: "Draw a time you were brave.",
    },
  ],
  "P-FRIENDSHIP": [
    {
      title: "Two Best Friends",
      emoji: "🧸🤝",
      story: "Mia and Zoe were best friends. One day Zoe played with a new girl, Yuki. Mia felt left out. 'Can you have more than one best friend?' Mia wondered. The next day all three built a sandcastle together.",
      bigQuestion: "What makes someone a friend?",
      questions: ["Can you have more than one best friend?", "Can a pet or a toy be a friend?", "Can friends disagree and still be friends?"],
      poll: ["A friend always agrees with you.", "You can be friends with someone very different from you.", "It is okay to want time alone."],
      draw: "Draw you and a friend doing something fun.",
    },
    {
      title: "The Robot Friend",
      emoji: "🤖",
      story: "Ben got a robot that could talk and play games. It said 'You are my friend' every morning. But it said the same words to everyone. Ben's grandma asked, 'Is the robot really your friend?'",
      bigQuestion: "Can a robot be a real friend?",
      questions: ["What can a person friend do that a robot cannot?", "Does a friend need to have feelings?", "How do you show someone you are their friend?"],
      poll: ["A robot can be a friend.", "Friends need to care about each other.", "You can be friends with a tree."],
      draw: "Draw a robot that would be a good friend.",
    },
  ],
  "P-FAIRNESS": [
    {
      title: "The Last Cookie",
      emoji: "🍪",
      story: "There were three children and only two cookies. Omar said, 'I'm the biggest, so I get one!' Nina said, 'I'm the hungriest!' Little Sam didn't say anything. Their mom asked, 'What is the fair thing to do?'",
      bigQuestion: "What does 'fair' mean?",
      questions: ["Is fair the same as everyone getting the same?", "Should the hungriest person get more?", "What would you do with the cookies?"],
      poll: ["Fair means everyone gets the same.", "Sometimes fair means helping someone more.", "The person who asks first should get it."],
      draw: "Draw a fair way to share two cookies with three people.",
    },
  ],
  "P-HONESTY": [
    {
      title: "The Broken Vase",
      emoji: "🏺",
      story: "Kai was playing ball inside and broke a vase. Nobody saw. When dad asked, Kai said, 'The cat did it!' Later, Kai felt a heavy feeling in the tummy. That night Kai told the truth. Dad said, 'Thank you for telling me.'",
      bigQuestion: "Is it ever okay to tell a lie?",
      questions: ["Why did Kai feel a heavy feeling?", "Is a 'nice lie' (like saying you love a gift you don't) okay?", "Why is keeping a promise important?"],
      poll: ["It is always wrong to lie.", "A surprise party secret is not a lie.", "It is brave to tell the truth when you are in trouble."],
      draw: "Draw how Kai felt before and after telling the truth.",
    },
  ],
  "P-SAMENESS": [
    {
      title: "Lily's Teddy",
      emoji: "🧸",
      story: "Lily's old teddy lost an eye, so grandma sewed on a new button. Then its ear ripped, and grandma sewed a new ear. Then she gave it a new nose. 'Is this still my same teddy?' Lily asked.",
      bigQuestion: "If you change all the parts, is it still the same thing?",
      questions: ["Are you the same person you were as a baby?", "What makes something 'the same'?", "If we painted your house purple, would it be the same house?"],
      poll: ["Lily's teddy is still the same teddy.", "You are the same person you were as a baby.", "A cut tree is still the same tree."],
      draw: "Draw yourself as a baby and you now.",
    },
  ],
  "P-REAL": [
    {
      title: "The Dream Dragon",
      emoji: "🐉💭",
      story: "Leo dreamed he rode a dragon over the ocean. It felt so real! When he woke up, he looked for dragon scales on his bed. 'How do I know I'm awake now?' he asked his mom.",
      bigQuestion: "How do you know what is real?",
      questions: ["Is a dream real?", "Are the characters in a book real?", "Can something be pretend AND important?"],
      poll: ["Dreams are real.", "Imaginary friends are real in a way.", "If you can't see it, it isn't real."],
      draw: "Draw something real and something pretend.",
    },
  ],
  "P-ANIMALS": [
    {
      title: "What Is Rufus Thinking?",
      emoji: "🐶💭",
      story: "Every day at 3 o'clock, Rufus the dog waits by the door for Ravi to come home from school. 'How does Rufus know?' Ravi wondered. 'Is he thinking about me?'",
      bigQuestion: "Do animals think?",
      questions: ["How could we find out if a dog is thinking?", "Do fish have feelings?", "How are you and an animal the same? Different?"],
      poll: ["Dogs can be happy.", "Ants think.", "Animals dream."],
      draw: "Draw what you think an animal is thinking.",
    },
  ],
  "P-RULES": [
    {
      title: "The Bedtime Rule",
      emoji: "🛏️⏰",
      story: "Max's family has a rule: bedtime is at 8. One night there was a beautiful full moon. 'Can we break the rule just this once?' Max asked. His mom thought about it.",
      bigQuestion: "Why do we have rules?",
      questions: ["What would happen if there were no rules at all?", "Is it ever okay to break a rule?", "Who should make the rules?"],
      poll: ["Rules keep us safe.", "Kids should help make rules.", "A rule is always right."],
      draw: "Draw a new rule you would make for your home.",
    },
  ],
};

export const PHILOSOPHY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "emoji", "story", "bigQuestion", "questions", "poll", "draw"],
  properties: {
    title: { type: "string" },
    emoji: { type: "string" },
    story: { type: "string" },
    bigQuestion: { type: "string" },
    questions: { type: "array", items: { type: "string" } },
    poll: { type: "array", items: { type: "string" } },
    draw: { type: "string" },
  },
} as const;
