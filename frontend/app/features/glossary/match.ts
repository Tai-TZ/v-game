import { TERMS, termById, type GlossaryTerm } from "./terms";

/** A piece of a text: plain, or the words of a term. */
export type Part = string | { id: string; text: string };

/**
 * Every name a term answers to: its own, the tail in "(...)" and what comes before it, then its
 * `aka`. "top_k (Móc kéo)" answers to "top_k (Móc kéo)", "top_k" and "Móc kéo".
 */
export function namesOf(term: GlossaryTerm): string[] {
  const { own, other } = nameTiers(term);
  return [...own, ...other];
}

/** The term's own names, and apart from them the other names (`aka`) it answers to. */
function nameTiers(term: GlossaryTerm) {
  const tail = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(term.term);
  const clean = (names: readonly string[]) => [
    ...new Set(names.map((name) => name.trim()).filter((name) => name.length >= 2)),
  ];
  const own = clean(tail ? [term.term, tail[1] ?? "", tail[2] ?? ""] : [term.term]);
  return { own, other: clean(term.aka).filter((name) => !own.includes(name)) };
}

const WORD = /[\p{L}\p{N}_]/u;

/** A name inside a text stands alone: no letter, digit or underscore touches either end. */
const standsAlone = (text: string, from: number, to: number) =>
  !WORD.test(text.charAt(from - 1)) && !WORD.test(text.charAt(to));

interface Hit {
  text: number;
  from: number;
  to: number;
  id: string;
}

/** The first place `names` appear in `lowered` (the longest name wins a tie), if any. */
function firstHit(
  lowered: string,
  names: readonly string[],
  skip: (from: number, to: number) => boolean,
) {
  let best: { from: number; to: number } | null = null;
  for (const name of names) {
    const needle = name.toLowerCase();
    for (let at = lowered.indexOf(needle); at !== -1; at = lowered.indexOf(needle, at + 1)) {
      const to = at + needle.length;
      if (!standsAlone(lowered, at, to) || skip(at, to)) continue;
      if (best === null || at < best.from || (at === best.from && to > best.to))
        best = { from: at, to };
      break;
    }
  }
  return best;
}

/**
 * Where the game's words sit in `texts`, for the explicit list `ids` a place asks for: each
 * term is marked at its first appearance across all the texts and nowhere else (first mention
 * per section), and a word already marked is not marked again under another term. Pure, so a
 * re-render marks the same words.
 */
export function splitTerms(texts: readonly string[], ids: readonly string[]): Part[][] {
  // toLowerCase can change a text's length in a few scripts; indexes would then point elsewhere.
  const lowered = texts.map((text) => text.toLowerCase());
  const usable = texts.map((text, at) => lowered[at]?.length === text.length);
  const hits: Hit[] = [];
  for (const id of ids) {
    const term = termById(id);
    if (!term) continue;
    // The word's own name wins over a plainer one wherever it appears: "prompt injection" is the
    // word a learner cannot read, "chèn lệnh" only says it in passing.
    const tiers = nameTiers(term);
    let found: Hit | undefined;
    for (const names of [tiers.own, tiers.other]) {
      for (let text = 0; text < texts.length && !found; text += 1) {
        if (!usable[text]) continue;
        const taken = hits.filter((hit) => hit.text === text);
        const hit = firstHit(lowered[text] ?? "", names, (from, to) =>
          taken.some((other) => from < other.to && other.from < to),
        );
        if (hit) found = { text, ...hit, id };
      }
    }
    if (found) hits.push(found);
  }
  return texts.map((text, at) => {
    const own = hits.filter((hit) => hit.text === at).sort((a, b) => a.from - b.from);
    const parts: Part[] = [];
    let cursor = 0;
    for (const hit of own) {
      if (hit.from > cursor) parts.push(text.slice(cursor, hit.from));
      parts.push({ id: hit.id, text: text.slice(hit.from, hit.to) });
      cursor = hit.to;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  });
}

/**
 * The term a topic chip ("Chia chunk", "Top-k") is about: the one whose longest name the chip
 * contains as whole words. Chips are server text, so the match is by name, not by a list.
 */
export function termForConcept(concept: string): GlossaryTerm | undefined {
  const lowered = concept.toLowerCase();
  if (lowered.length !== concept.length) return undefined;
  let best: { term: GlossaryTerm; length: number } | undefined;
  for (const term of TERMS) {
    for (const name of namesOf(term)) {
      const hit = firstHit(lowered, [name], () => false);
      if (hit && (best === undefined || name.length > best.length))
        best = { term, length: name.length };
    }
  }
  return best?.term;
}
