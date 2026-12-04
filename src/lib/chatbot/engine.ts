import { FALLBACK, KNOWLEDGE, type KnowledgeEntry } from "./knowledge";

/**
 * Local, rule-based matching for the Concert Connect assistant: no network, no AI service.
 * A question is normalized into canonical words, every knowledge entry is scored on how many
 * of its keywords and phrasings those words hit (typos allowed), and the best entry wins if it
 * scores high enough. Otherwise the bot says it isn't sure instead of guessing.
 */

const STOPWORDS = new Set(
  (
    "a an the i me to of for in on at is are am be was were do does did can could would should " +
    "will how what where when why which who please pls and or with you your we our us it its " +
    "this that there here im id ive just so some any about tell know want need like"
  ).split(" "),
);

// Words people use for the same thing, mapped to one canonical word.
const SYNONYMS: Record<string, string> = {
  gig: "concert",
  show: "concert",
  event: "concert",
  performance: "concert",
  buy: "book",
  purchase: "book",
  reserve: "book",
  reservation: "booking",
  order: "booking",
  ticks: "ticket",
  tix: "ticket",
  signup: "register",
  signin: "login",
  logout: "logout",
  organiser: "organizer",
  cancellation: "cancel",
  cancelled: "cancel",
  canceled: "cancel",
  refunds: "refund",
  timer: "countdown",
  mins: "minute",
  min: "minute",
};

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function canonical(word: string): string {
  const mapped = SYNONYMS[word] ?? word;
  // Light stemming: tickets -> ticket, concerts -> concert (but keep "is", "yes", "pass").
  const stem =
    mapped.length > 3 && mapped.endsWith("s") && !mapped.endsWith("ss")
      ? mapped.slice(0, -1)
      : mapped;
  return SYNONYMS[stem] ?? stem;
}

export function tokens(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((w) => w && !STOPWORDS.has(w))
    .map(canonical);
}

/** Edit distance counting a swap of two neighbours as one edit ("cancle" -> "cancel"). */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** 1 for the same word, less for a near miss (typo or prefix), 0 for no match. */
function similarity(q: string, k: string): number {
  if (q === k) return 1;
  if (q.length >= 4 && k.length >= 4 && (k.startsWith(q) || q.startsWith(k))) return 0.75;
  // Two typos only in long words: "concert" and "connect" are two edits apart.
  const shorter = Math.min(q.length, k.length);
  const allowed = shorter >= 9 ? 2 : shorter >= 4 ? 1 : 0;
  return allowed && editDistance(q, k) <= allowed ? 0.7 : 0;
}

type Indexed = {
  entry: KnowledgeEntry;
  /** Keyword phrases of two or more words, as canonical words. */
  phrases: string[][];
  keywordWords: Set<string>;
  questionWords: Set<string>;
};

const INDEX: Indexed[] = KNOWLEDGE.map((entry) => {
  const keywordLists = entry.keywords.map(tokens).filter((t) => t.length > 0);
  return {
    entry,
    phrases: keywordLists.filter((t) => t.length > 1),
    // Words of a phrase only count as the whole phrase: "concert connect" must not claim "concert".
    keywordWords: new Set(keywordLists.filter((t) => t.length === 1).flat()),
    questionWords: new Set([entry.question, ...entry.alternatives].flatMap(tokens)),
  };
});

function best(word: string, set: Set<string>): number {
  let top = 0;
  for (const k of set) top = Math.max(top, similarity(word, k));
  return top;
}

function score(words: string[], item: Indexed): number {
  let total = 0;
  for (const phrase of item.phrases) {
    // Each word of the phrase needs its own word in the question.
    const free = [...words];
    const hit = phrase.every((p) => {
      const i = free.findIndex((w) => similarity(w, p) >= 0.7);
      if (i < 0) return false;
      free.splice(i, 1);
      return true;
    });
    if (hit) total += 2 * phrase.length;
  }
  for (const w of words) {
    const keyword = best(w, item.keywordWords);
    total += keyword > 0 ? 2 * keyword : best(w, item.questionWords);
  }
  return total;
}

export type BotReply = {
  text: string;
  entry: KnowledgeEntry | null;
  /** Other entries that also fit, offered as follow-up questions. */
  related: KnowledgeEntry[];
};

const FOLLOW_UP =
  /\b(it|that|this|them|those|they|there|then|more|else|also)\b|^(and|what about|how about)\b/;
// One keyword, even misspelled, is enough; question words alone are not.
const MIN_SCORE = 1.4;

/**
 * Answer a question from the local knowledge base. `previous` is the entry the bot last
 * answered with; short follow-ups ("how do I cancel it?") lean towards the same topic.
 */
export function reply(question: string, previous: KnowledgeEntry | null = null): BotReply {
  const words = tokens(question);
  if (words.length === 0) return { text: FALLBACK, entry: null, related: [] };

  const followUp = previous !== null && words.length <= 5 && FOLLOW_UP.test(normalize(question));
  const ranked = INDEX.map((item) => {
    let s = score(words, item);
    if (followUp && s > 0 && item.entry.category === previous.category) s += 1;
    return { entry: item.entry, s };
  })
    .filter((r) => r.s >= MIN_SCORE)
    .sort((a, b) => b.s - a.s);

  if (ranked.length === 0) return { text: FALLBACK, entry: null, related: [] };
  const [top, ...rest] = ranked;
  return {
    text: top.entry.answer,
    entry: top.entry,
    related: rest
      .filter((r) => r.entry.category !== "smalltalk" && r.s >= top.s * 0.6)
      .slice(0, 2)
      .map((r) => r.entry),
  };
}
