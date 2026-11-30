/**
 * Built-in content for the word, sentence and story levels, used when Claude is unavailable.
 * Every item is only used when all of its characters are in the child's allowed set.
 */

/** Common two-character words: [word, English meaning]. */
export const WORDS: ReadonlyArray<readonly [word: string, meaning: string]> = [
  ["大人", "grown-up"], ["上下", "up and down"], ["左右", "left and right"], ["多少", "how many"],
  ["日月", "sun and moon"], ["山水", "landscape"], ["火山", "volcano"], ["木头", "wood"],
  ["土地", "land"], ["天气", "weather"], ["天上", "in the sky"], ["生日", "birthday"],
  ["手心", "palm"], ["星星", "star"], ["今天", "today"], ["明天", "tomorrow"],
  ["下雨", "to rain"], ["有名", "famous"], ["小鱼", "little fish"], ["牛奶", "milk"],
  ["马车", "horse cart"], ["花草", "flowers and grass"], ["男生", "boy"], ["女生", "girl"],
  ["儿子", "son"], ["好人", "good person"], ["朋友", "friend"], ["我们", "we"],
  ["你们", "you all"], ["他们", "they"], ["爸爸", "dad"], ["妈妈", "mom"],
  ["哥哥", "older brother"], ["姐姐", "older sister"], ["弟弟", "younger brother"], ["妹妹", "younger sister"],
  ["爷爷", "grandpa"], ["奶奶", "grandma"], ["工人", "worker"], ["中午", "noon"],
  ["上午", "morning"], ["下午", "afternoon"], ["不是", "is not"], ["可以", "can / may"],
  ["一个", "one (of something)"], ["什么", "what"], ["名字", "name"], ["这里", "here"],
  ["那里", "there"], ["哪里", "where"], ["学校", "school"], ["学生", "student"],
  ["社区", "neighborhood"], ["美国", "America"], ["中国", "China"], ["地方", "place"],
  ["动物", "animal"], ["植物", "plant"], ["大海", "sea"], ["河水", "river water"],
  ["东西", "thing"], ["南方", "the south"], ["北方", "the north"], ["因为", "because"],
  ["作业", "homework"], ["晚上", "evening"], ["说话", "to talk"], ["听话", "to listen / obey"],
  ["帮忙", "to help"], ["早上", "morning"], ["白天", "daytime"], ["大门", "front door"],
  ["一半", "half"], ["叶子", "leaf"], ["气球", "balloon"], ["地球", "Earth"],
  ["家人", "family"], ["国家", "country"], ["火车", "train"], ["小羊", "lamb"],
  ["如果", "if"], ["但是", "but"], ["请问", "excuse me, may I ask"], ["开心", "happy"],
  ["起来", "get up"], ["一起", "together"], ["看书", "read a book"], ["颜色", "color"],
  ["很好", "very good"], ["外面", "outside"], ["时间", "time"], ["知道", "to know"],
];

/**
 * Sentences with one character to fill in, written as 我{爱}我的家。 The braces mark the answer.
 * The two distractors must make the sentence clearly wrong.
 */
export const SENTENCES: ReadonlyArray<readonly [sentence: string, distractors: readonly [string, string], meaning: string]> = [
  ["我家{有}五口人。", ["白", "土"], "There are five people in my family."],
  ["天上有星{星}。", ["牛", "口"], "There are stars in the sky."],
  ["小{鱼}在水里。", ["马", "车"], "The little fish is in the water."],
  ["我们在学{校}。", ["牙", "耳"], "We are at school."],
  ["下{雨}了。", ["手", "木"], "It's raining."],
  ["他是我的好朋{友}。", ["大", "火"], "He is my good friend."],
  ["你叫什{么}名字？", ["牛", "日"], "What is your name?"],
  ["我{爱}爸爸妈妈。", ["土", "木"], "I love Dad and Mom."],
  ["妹妹{还}小。", ["耳", "门"], "Little sister is still small."],
  ["{中}国在东方。", ["羊", "手"], "China is in the east."],
  ["我{会}说话。", ["牙", "草"], "I can talk."],
  ["小羊在{草}地上。", ["火", "门"], "The lamb is on the grass."],
  ["早上，哥哥去学{校}。", ["山", "鱼"], "In the morning, big brother goes to school."],
  ["晚上，我们在{家}里。", ["牙", "牛"], "In the evening we are at home."],
  ["爷爷{和}奶奶住在山下。", ["口", "耳"], "Grandpa and Grandma live at the foot of the mountain."],
  ["这{是}我的作业。", ["鱼", "雨"], "This is my homework."],
];

export interface ChinesePassage {
  readonly title: string;
  readonly text: string;
  readonly questions: ReadonlyArray<{ readonly q: string; readonly a: string; readonly en: string }>;
}

export const PASSAGES: readonly ChinesePassage[] = [
  {
    title: "我的家",
    text: "我叫小美。我家有五口人：爸爸、妈妈、哥哥、妹妹和我。我们住在大山下。早上，爸爸去工作，哥哥和我去学校。妹妹还小，她不去学校。晚上，我们一家人在家里说话。我爱我的家。",
    questions: [
      { q: "小美家有几口人？", a: "五口人", en: "How many people are in Xiaomei's family? — five" },
      { q: "早上，哥哥和小美去哪里？", a: "去学校", en: "Where do big brother and Xiaomei go in the morning? — to school" },
      { q: "妹妹为什么不去学校？", a: "因为她还小", en: "Why doesn't little sister go to school? — because she is still small" },
    ],
  },
  {
    title: "小羊和小鱼",
    text: "山下有一个大湖。湖里有大鱼，也有小鱼。一只小羊在湖的左边。小羊说：“小鱼，你好！我们做朋友，好不好？”小鱼说：“好！”小羊和小鱼是好朋友了。早上，小羊又去湖那里，小鱼在水里听小羊说话。",
    questions: [
      { q: "湖里有什么？", a: "大鱼和小鱼", en: "What is in the lake? — big fish and little fish" },
      { q: "小羊和小鱼是什么？", a: "好朋友", en: "What are the lamb and the little fish? — good friends" },
      { q: "早上，小羊去哪里？", a: "去湖那里", en: "Where does the lamb go in the morning? — to the lake" },
    ],
  },
];
