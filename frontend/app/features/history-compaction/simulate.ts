/**
 * What each request of a conversation carries, costs and still knows (history-compaction.md §4).
 * Pure and deterministic: no model answers here. A question counts as right when the fact it
 * needs is in the request; a real model can still get it wrong with the fact in front of it.
 *
 * One request: instructions, then the summary if there is one, then the turns still kept word
 * for word, then the new message. Before sending, the past is compacted if the trigger says so;
 * whatever still does not fit the box is cut from the oldest kept turn (the engine's `cat_duoi`).
 *
 * Cache: the tokens shared with the previous request from its very first token on. Anything
 * changed near the front makes everything behind it fresh again.
 */

import { CAP, PRICE, SUMMARISE_TOKENS, SYSTEM_TOKENS, type HistoryConfig } from "./config";
import { FACTS, type Conversation, type FactId, type Question, type Turn } from "./content";

/** Estimated tokens of a Vietnamese text: characters over 3 (history-compaction.md §4 has the measurement). */
export const textTokens = (text: string): number => Math.ceil(text.length / 3);

export type Outcome = "dung" | "cu" | "quen";

export interface Answer {
  turn: number;
  question: Question;
  outcome: Outcome;
}

export interface Request {
  turn: number;
  /** Lines of the summary in this request, oldest first; empty without one. */
  summary: readonly string[];
  /** Turns up to this one live only in the summary (or nowhere). */
  compactedTo: number;
  /** Older turns the box cut from this request: [compactedTo + 1, cutTo]. */
  cutTo: number;
  /** Tokens by part. */
  system: number;
  summaryTokens: number;
  past: number;
  message: number;
  total: number;
  /** Of `total`, what the cache already held. */
  cached: number;
  /** The past was compacted right before this request; what that extra call cost. */
  compacted: boolean;
  compactionCost: number;
  /** Cost of the request in "token quy đổi", the compaction call included. */
  cost: number;
}

export interface Play {
  requests: readonly Request[];
  answers: readonly Answer[];
  cost: number;
  /** The fullest request, percent of the box. */
  peak: number;
  /** Share of all tokens read that came from the cache, percent. */
  cachedShare: number;
  compactions: number;
}

const userTokens = (turn: Turn) => textTokens(turn.user) + (turn.file?.tokens ?? 0);
const turnTokens = (turn: Turn) => userTokens(turn) + textTokens(turn.reply);
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

interface Line {
  text: string;
  tokens: number;
  fact: FactId | null;
}

/** The summary of turns 1..to: one line per thing its fields keep. */
export function summarise(turns: readonly Turn[], to: number, config: HistoryConfig): Line[] {
  if (config.strategy !== "tom_tat" || to < 1) return [];
  const lines: Line[] = [];
  for (const turn of turns.slice(0, to)) {
    const fact = turn.fact ? FACTS[turn.fact] : null;
    if (fact) {
      if (!config.fields.includes(fact.field)) continue;
      // A correction takes the place of the line it corrects.
      const old = lines.findIndex((line) => line.fact !== null && line.fact === fact.replaces);
      if (old >= 0) lines.splice(old, 1);
      lines.push({ text: fact.note, tokens: textTokens(fact.note), fact: fact.id });
    } else if (config.fields.includes("chuyen_phu")) {
      // Small talk retold, with a fifth of each pasted file copied along.
      const text = turn.file ? `${turn.reply} (chép lại từ ${turn.file.name})` : turn.reply;
      const copied = turn.file ? Math.round(turn.file.tokens / 5) : 0;
      lines.push({ text, tokens: textTokens(text) + copied, fact: null });
    }
  }
  return lines;
}

/** What the assistant can answer from the facts it still has. */
export function outcomeOf(question: Question, known: ReadonlySet<FactId>): Outcome {
  if (question.needs === null) return "quen";
  if (known.has(question.needs)) return "dung";
  let old = FACTS[question.needs].replaces;
  while (old) {
    if (known.has(old)) return "cu";
    old = FACTS[old].replaces;
  }
  return "quen";
}

export function play({ turns }: Conversation, config: HistoryConfig): Play {
  const requests: Request[] = [];
  const answers: Answer[] = [];
  let compactedTo = 0;
  let lines: Line[] = [];
  let before: string[] = [];

  for (const turn of turns) {
    const message = userTokens(turn);
    const pastFrom = (from: number) => sum(turns.slice(from, turn.n - 1).map(turnTokens));
    const size = () =>
      SYSTEM_TOKENS + sum(lines.map((l) => l.tokens)) + pastFrom(compactedTo) + message;

    // 1. Compact first, if it is time and something is old enough to compact.
    let compactionCost = 0;
    const upTo = turn.n - 1 - config.keep;
    const due =
      config.strategy !== "noi_het" &&
      (config.trigger === "moi_luot" || size() > (config.trigger / 100) * CAP);
    const compacted = due && upTo > compactedTo;
    if (compacted) {
      const read =
        sum(lines.map((l) => l.tokens)) + sum(turns.slice(compactedTo, upTo).map(turnTokens));
      compactedTo = upTo;
      lines = summarise(turns, upTo, config);
      if (config.strategy === "tom_tat") {
        compactionCost =
          (SUMMARISE_TOKENS + read) * PRICE.fresh + sum(lines.map((l) => l.tokens)) * PRICE.written;
      }
    }

    // 2. Cut from the oldest kept turn until the request fits.
    let cutTo = compactedTo;
    const summaryTokens = sum(lines.map((l) => l.tokens));
    let past = pastFrom(cutTo);
    while (SYSTEM_TOKENS + summaryTokens + past + message > CAP && cutTo < turn.n - 1) {
      cutTo += 1;
      past = pastFrom(cutTo);
    }
    const total = SYSTEM_TOKENS + summaryTokens + past + message;

    // 3. The shared prefix with the previous request, segment by segment.
    const segments: { id: string; tokens: number }[] = [
      { id: "system", tokens: SYSTEM_TOKENS },
      ...lines.map((l) => ({ id: `s:${l.text}`, tokens: l.tokens })),
      ...turns.slice(cutTo, turn.n - 1).flatMap((t) => [
        { id: `u${t.n}`, tokens: userTokens(t) },
        { id: `a${t.n}`, tokens: textTokens(t.reply) },
      ]),
      { id: `u${turn.n}`, tokens: message },
    ];
    let cached = 0;
    for (const [i, segment] of segments.entries()) {
      if (before[i] !== segment.id) break;
      cached += segment.tokens;
    }
    before = segments.map((s) => s.id);

    const cost = cached * PRICE.cached + (total - cached) * PRICE.fresh + compactionCost;
    requests.push({
      turn: turn.n,
      summary: lines.map((l) => l.text),
      compactedTo,
      cutTo,
      system: SYSTEM_TOKENS,
      summaryTokens,
      past,
      message,
      total,
      cached,
      compacted,
      compactionCost,
      cost,
    });

    if (turn.question) {
      const known = new Set<FactId>();
      for (const line of lines) if (line.fact) known.add(line.fact);
      for (const t of turns.slice(cutTo, turn.n - 1)) if (t.fact) known.add(t.fact);
      // A pasted file answers only while its own turn is still there word for word.
      const outcome =
        turn.fileTurn === null
          ? outcomeOf(turn.question, known)
          : turn.fileTurn > cutTo
            ? "dung"
            : "quen";
      answers.push({ turn: turn.n, question: turn.question, outcome });
    }
  }

  const read = sum(requests.map((r) => r.total));
  return {
    requests,
    answers,
    cost: Math.round(sum(requests.map((r) => r.cost))),
    peak: (100 * Math.max(...requests.map((r) => r.total))) / CAP,
    cachedShare: (100 * sum(requests.map((r) => r.cached))) / read,
    compactions: requests.filter((r) => r.compacted).length,
  };
}
