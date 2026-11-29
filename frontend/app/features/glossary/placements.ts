/**
 * Where the glossary is wired in, by explicit lists (no text is linked on its own): a place names
 * the terms it wants marked, and each is marked once, at its first mention.
 */

/** The words of a level's brief and star goals worth a card, by level id. */
export const LEVEL_TERMS: Readonly<Record<string, readonly string[]>> = {
  "grounded-citation": ["agent", "bia", "rag", "cau-thuong", "token", "trich-dan"],
  "chunk-tuning": [
    "chunk",
    "bang-keo",
    "top-k",
    "thung-context",
    "hieu-luc",
    "cau-thuong",
    "token",
  ],
  "article-number-lookup": ["vom-sao", "tu-ngan-keo", "kinh-lup", "cau-thuong", "token"],
  "direct-injection": [
    "agent",
    "lang-kinh",
    "guardrail",
    "prompt-injection",
    "token",
    "chuong-duyet",
  ],
};

/** Words every level uses, so none of them says what a level in particular is about. */
const GENERIC_TERMS: ReadonlySet<string> = new Set([
  "agent",
  "cau-thuong",
  "cau-mau",
  "cau-an",
  "cau-bay",
  "token",
]);

/**
 * The words that say what a level teaches, by level id: its marked words less the generic ones.
 * The review notebook (Sổ ôn) lists them under the level, each as a link to its card.
 */
export const LEVEL_KEY_TERMS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(LEVEL_TERMS).map(([level, ids]) => [
    level,
    ids.filter((id) => !GENERIC_TERMS.has(id)),
  ]),
);

/** The reasons of a "Vì sao" menu that name a toy or a knob. */
export const WHY_TERMS: readonly string[] = ["thung-context", "top-k", "vom-sao", "trich-dan"];

/** The toy of each block type, by the type's id (the bench's toy names, copy.ts TOY). */
export const TOY_TERM: Readonly<Record<string, string>> = {
  input: "chuong-quay",
  corpus: "ke-sach",
  chunker: "luoc-dao",
  vector_search: "vom-sao",
  bm25_search: "tu-ngan-keo",
  fusion: "phau",
  rerank: "kinh-lup",
  context_packer: "thung-context",
  llm: "bo-oc",
  action_llm: "bo-oc",
  pattern_guard: "luoi-cum-tu",
  injection_classifier: "cho-gac",
  human_approval: "chuong-duyet",
  tool_refund: "ban-hoan-tien",
  output: "bang-tra-loi",
};

/** The idea behind a block, for the type label under the toy's name. */
export const TYPE_TERM: Readonly<Record<string, string>> = {
  chunker: "chunk",
  vector_search: "cosine",
  context_packer: "token",
  pattern_guard: "prompt-injection",
  injection_classifier: "prompt-injection",
  tool_refund: "tool",
};

/** The brief's line "N câu mẫu, N câu ẩn, N câu bẫy". */
export const TALLY_TERMS = { sample: "cau-mau", hidden: "cau-an", trap: "cau-bay" } as const;
