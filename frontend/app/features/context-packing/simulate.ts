/**
 * What one request's box holds for a question (context-packing.md §4). Pure and deterministic:
 * no model answers here. A question counts as right when every section it needs is in the box
 * and no replaced version of those sheets is; a real model can still get it wrong.
 *
 * The box is shared: instructions, the sheets, the question, and the room kept for the answer.
 * Sheets go in best score first, and what no longer fits is cut from the tail.
 */

import { CAP, SYSTEM_TOKENS, THIS_YEAR, type PackingConfig } from "./config";
import type { Question, Sheet, Shelf, Spot } from "./content";

/** Estimated tokens of a Vietnamese text: characters over 3 (history-compaction.md §4). */
const textTokens = (text: string): number => Math.ceil(text.length / 3);

/** Every needed section and nothing outdated; both versions; the old one alone; something missing. */
export type Outcome = "du" | "lan" | "cu" | "thieu";
/** What a section is to the question. */
export type Role = "can" | "cu" | "sao" | "khac";

export interface PackedSection {
  title: string;
  tokens: number;
  role: Role;
  /** False when the box was full before it. */
  inside: boolean;
}

export interface PackedSheet {
  sheet: Sheet;
  sections: readonly PackedSection[];
}

export interface Box {
  question: Question;
  sheets: readonly PackedSheet[];
  /** Hits the filters turned away, best score first. */
  filtered: readonly { sheet: Sheet; why: "cu" | "nam" | "sao" }[];
  /** Tokens read: instructions, question and the sections inside. */
  read: number;
  /** The same by part, for the bar. */
  fixed: number;
  byRole: Readonly<Record<Role, number>>;
  /** Sections cut because the box was full. */
  cut: number;
  outcome: Outcome;
  /** The answer needs more room than was kept for it. */
  short: boolean;
}

export interface Packing {
  boxes: readonly Box[];
  /** Mean tokens read per question. */
  read: number;
}

const original = (sheet: Sheet): string => sheet.copyOf ?? sheet.id;
const same = (a: Spot, b: Spot) => a.sheet === b.sheet && a.section === b.section;

export function pack({ sheets }: Shelf, question: Question, config: PackingConfig): Box {
  const sheetOf = (id: string): Sheet => {
    const found = sheets.get(id);
    if (!found) throw new Error(`Unknown sheet ${id}`);
    return found;
  };

  // 1. Filter, then take the best scores.
  const taken: { sheet: Sheet; section: number }[] = [];
  const filtered: { sheet: Sheet; why: "cu" | "nam" | "sao" }[] = [];
  const seen = new Set<string>();
  for (const hit of question.hits) {
    const sheet = sheetOf(hit.sheet);
    if (config.fresh === "con_hieu_luc" && sheet.replacedBy) filtered.push({ sheet, why: "cu" });
    else if (config.fresh === "nam_nay" && sheet.year !== THIS_YEAR)
      filtered.push({ sheet, why: "nam" });
    else if (config.dedupe && seen.has(original(sheet))) filtered.push({ sheet, why: "sao" });
    else {
      seen.add(original(sheet));
      if (taken.length < config.take) taken.push({ sheet, section: hit.section });
    }
  }

  // 2. Lay the sections down in order until one does not fit; it and the rest are cut.
  const fixed = SYSTEM_TOKENS + textTokens(question.user);
  const byRole: Record<Role, number> = { can: 0, cu: 0, sao: 0, khac: 0 };
  const inBox: Spot[] = [];
  let read = fixed;
  let cut = 0;
  const packed = taken.map(({ sheet, section: hit }): PackedSheet => {
    const reach = config.piece === "muc_khop" ? 0 : config.piece === "muc_ke" ? 1 : Infinity;
    const parts: PackedSection[] = [];
    for (const [index, { title, tokens }] of sheet.sections.entries()) {
      if (Math.abs(index - hit) > reach) continue;
      const spot = { sheet: original(sheet), section: index };
      const role: Role = sheet.replacedBy
        ? "cu"
        : inBox.some((s) => same(s, spot))
          ? "sao"
          : question.needs.some((s) => same(s, spot))
            ? "can"
            : "khac";
      const inside = cut === 0 && read + tokens + config.reserve <= CAP;
      if (inside) {
        read += tokens;
        byRole[role] += tokens;
        inBox.push(spot);
      } else cut += 1;
      parts.push({ title, tokens, role, inside });
    }
    return { sheet, sections: parts };
  });

  // 3. Is everything it needs in there, and nothing that contradicts it?
  const missing = question.needs.filter((need) => !inBox.some((s) => same(s, need)));
  const outdated = (need: Spot, section?: number) =>
    inBox.some(
      (s) =>
        sheetOf(s.sheet).replacedBy === need.sheet &&
        (section === undefined || s.section === section),
    );
  const outcome: Outcome =
    missing.length > 0
      ? missing.some((need) => outdated(need, need.section))
        ? "cu"
        : "thieu"
      : question.needs.some((need) => outdated(need))
        ? "lan"
        : "du";

  return {
    question,
    sheets: packed,
    filtered,
    read,
    fixed,
    byRole,
    cut,
    outcome,
    short: question.answerTokens > config.reserve,
  };
}

export function packAll(shelf: Shelf, config: PackingConfig): Packing {
  const boxes = shelf.questions.map((q) => pack(shelf, q, config));
  return { boxes, read: Math.round(boxes.reduce((s, b) => s + b.read, 0) / boxes.length) };
}
