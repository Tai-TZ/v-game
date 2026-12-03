/**
 * The seven stations of Cổng nạp liệu (intake-gate.md §5), each a pure step on one record in
 * flight. A station keeps the record (maybe rewritten) or drops it with a reason; the pipeline
 * runs them in the learner's order. Every pattern here is a literal: no RegExp is ever built
 * from a string.
 */

import { STORY_DATE, type Station } from "./config";
import type { Field, Record_ } from "./content";

/** A record on the conveyor: its text as rewritten so far, and what was done to it. */
export interface Item {
  readonly source: Record_;
  readonly id: string;
  readonly tieu_de: string;
  readonly noi_dung: string;
  /** Máy là chữ ran on it: retrieval reads an `nfc` variant. */
  readonly nfc: boolean;
  /** Kính PII (che) ran on it: retrieval reads a `masked` variant. */
  readonly masked: boolean;
}

export type Reason = "expired" | "invalid" | "missing" | "short" | "duplicate" | "pii";

export type Step = { keep: Item } | { drop: { reason: Reason; detail: StepDetail } };

/** The facts behind a drop; copy.ts turns them into the bin's chip. */
export type StepDetail =
  | { reason: "expired"; until: string }
  | { reason: "invalid"; sample: string }
  | { reason: "missing"; fields: Field[] }
  | { reason: "short"; words: number; min: number }
  | { reason: "duplicate"; of: string }
  | { reason: "pii" };

export const itemOf = (record: Record_): Item => ({
  source: record,
  id: record.id,
  tieu_de: record.tieu_de,
  noi_dung: record.noi_dung,
  nfc: false,
  masked: false,
});

const drop = (detail: StepDetail): Step => ({ drop: { reason: detail.reason, detail } });

// --- Máy là chữ ------------------------------------------------------------------------------

export function normalize(item: Item): Step {
  return {
    keep: {
      ...item,
      tieu_de: item.tieu_de.normalize("NFC"),
      noi_dung: item.noi_dung.normalize("NFC"),
      nfc: true,
    },
  };
}

// --- Kính soi chữ ----------------------------------------------------------------------------

/**
 * C0 controls but tab, newline and carriage return; DEL; and the C1 block U+0080–U+009F, which
 * UTF-8 read as Windows-1252 leaves behind for the bytes that code page does not define.
 */
// eslint-disable-next-line no-control-regex -- finding control characters is this pattern's job
export const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

/**
 * UTF-8 Vietnamese read as Windows-1252. Literal pairs and triples only:
 *
 * - Ä, Å or Æ (no Vietnamese letter) then a continuation character: "đ" → "Ä‘", "ư" → "Æ°".
 * - Ã or Â (both real capitals: XÃ, ÂM) then a character no clean text puts after a capital:
 *   "ê" → "Ãª", "í" → "Ã" + soft hyphen. Characters clean text does put after a word (NBSP,
 *   quotes, dashes, «, », °, ·, …, €, ™, a soft hyphen) count only right after a lowercase letter,
 *   where a capital Ã never stands in clean text ("hàng" → "hÃ" + NBSP + "ng"); "“XÃ”" passes.
 * - The 3-byte leads "áº", "á»" (ạ…ỹ) and "â€" (– and the quotes) followed by their third
 *   character, so a word ending in "á" before a closing » passes.
 *
 * A broken record holds dozens of these, so missing the odd one at a word's start costs nothing.
 * NFD text never matches: its letters are ASCII plus combining marks.
 */
export const MOJIBAKE =
  /[ÄÅÆ][\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]|[ÂÃ][\u00A1-\u00AA\u00AC\u00AE\u00AF\u00B1-\u00B6\u00B8-\u00BA\u00BC-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u201A\u201E\u2020\u2021\u2030\u2039\u203A]|(?<=\p{Ll})[ÂÃ][\u00A0\u00AB\u00AD\u00B0\u00B7\u00BB\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u2122]|á[\u00BA\u00BB][\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]|â\u20AC[\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]/u;

/** The first broken sequence in `text`, or null when it reads clean. */
export function brokenSample(text: string): string | null {
  const found = MOJIBAKE.exec(text) ?? CONTROL.exec(text);
  return found ? found[0] : null;
}

export function validity(item: Item): Step {
  const sample = brokenSample(`${item.tieu_de}\n${item.noi_dung}`);
  return sample === null ? { keep: item } : drop({ reason: "invalid", sample });
}

// --- Ô kiểm trường ---------------------------------------------------------------------------

/** A field is missing when it is null or holds only whitespace. */
export function missingFields(item: Item, fields: readonly Field[]): Field[] {
  const value = (field: Field): string | null =>
    field === "noi_dung" ? item.noi_dung : item.source[field];
  return fields.filter((field) => (value(field) ?? "").trim() === "");
}

export function requiredFields(item: Item, fields: readonly Field[]): Step {
  const missing = missingFields(item, fields);
  return missing.length === 0 ? { keep: item } : drop({ reason: "missing", fields: missing });
}

// --- Cân -------------------------------------------------------------------------------------

/** Words of `noi_dung` as it is now, split on whitespace (design §3.4). */
export const wordCount = (text: string): number => text.split(/\s+/u).filter(Boolean).length;

export function minWords(item: Item, min: number): Step {
  const words = wordCount(item.noi_dung);
  return words >= min ? { keep: item } : drop({ reason: "short", words, min });
}

// --- Tem hạn ---------------------------------------------------------------------------------

/** ISO dates compare as strings; a notice is good through its `hieu_luc_den`. */
export const isExpired = (record: Pick<Record_, "hieu_luc_den">): boolean =>
  record.hieu_luc_den !== null && record.hieu_luc_den < STORY_DATE;

export function dropExpired(item: Item): Step {
  const until = item.source.hieu_luc_den;
  return until !== null && isExpired(item.source)
    ? drop({ reason: "expired", until })
    : { keep: item };
}

// --- Máy soi trùng ---------------------------------------------------------------------------

/**
 * What Máy soi trùng has seen: `noi_dung` exactly as it stood when hashed (bytes, so an NFD
 * twin differs unless Máy là chữ ran first) → the ids that carry it.
 *
 * - `stored`: the store before this run, as stored.
 * - `batch`: earlier records of this run that passed this station.
 */
export interface DedupeSeen {
  readonly stored: ReadonlyMap<string, ReadonlySet<string>>;
  readonly batch: Map<string, string>;
}

export function seenFromStore(store: readonly { id: string; noi_dung: string }[]): DedupeSeen {
  const stored = new Map<string, Set<string>>();
  for (const { id, noi_dung } of store) {
    const ids = stored.get(noi_dung) ?? new Set<string>();
    ids.add(id);
    stored.set(noi_dung, ids);
  }
  return { stored, batch: new Map() };
}

/**
 * A record is a duplicate when an earlier record of this run carried the same `noi_dung` (any
 * id: tb-12's second copy, or tb-07b after NFC), or when the store already holds that
 * `noi_dung` under another id (the lot's tb-x05 against tb-13). The store holding it under the
 * same id is not a duplicate but an update: the Công tắc ghi decides that, so appending twice
 * still doubles the store.
 */
export function dedupe(item: Item, seen: DedupeSeen): Step {
  const key = item.noi_dung;
  const earlier = seen.batch.get(key);
  if (earlier !== undefined) return drop({ reason: "duplicate", of: earlier });
  const other = [...(seen.stored.get(key) ?? [])].find((id) => id !== item.id);
  if (other !== undefined) return drop({ reason: "duplicate", of: other });
  seen.batch.set(key, item.id);
  return { keep: item };
}

// --- Kính PII --------------------------------------------------------------------------------

/** What a masked record shows in place of each piece of personal data. */
export const MASK = "[đã che]";

/**
 * The build's patterns (backend intake_cosines.py), source for source: ASCII classes only, so
 * Python and JavaScript read them alike. Applied in this order:
 *
 * - an email address;
 * - a CCCD: 12 digits, a province code (001–096) then a century digit (0–3), written whole or in
 *   groups of 3 with one kind of separator ("001 204 000 123");
 * - a mobile number: 0 or +84, a prefix 3/5/7/8/9, then the rest whole or grouped 4-3-3 or
 *   3-3-4 with one kind of separator ("0912 345 678", "+84 912 345 678"). A separator between
 *   any two digits is not allowed: "09 12 34 56 78" reads like a list of two-digit numbers
 *   ("điểm 08 09 10 07 08") and stays.
 */
export const MASK_PATTERNS = {
  email: /[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g,
  cccd: /(?<![0-9])0(?:0[1-9]|[1-8][0-9]|9[0-6])(?:[0-3][0-9]{8}|([ .])[0-3][0-9]{2}\1[0-9]{3}\1[0-9]{3})(?![0-9])/g,
  phone:
    /(?<![0-9+])(?:0|\+84[ .]?)[35789](?:[0-9]{8}|[0-9]{2}([ .])[0-9]{3}\1[0-9]{3}|[0-9]([ .])[0-9]{3}\2[0-9]{4})(?![0-9])/g,
} as const;

export function maskPii(text: string): string {
  let out = text;
  for (const pattern of Object.values(MASK_PATTERNS)) out = out.replace(pattern, MASK);
  return out;
}

export const hasPii = (text: string): boolean => maskPii(text) !== text;

export function pii(item: Item, mode: "che" | "chan"): Step {
  if (mode === "chan") {
    return hasPii(`${item.tieu_de}\n${item.noi_dung}`) ? drop({ reason: "pii" }) : { keep: item };
  }
  return {
    keep: {
      ...item,
      tieu_de: maskPii(item.tieu_de),
      noi_dung: maskPii(item.noi_dung),
      masked: true,
    },
  };
}

// --- One station -----------------------------------------------------------------------------

/** Run one station on one record; an off station keeps it untouched. */
export function applyStation(station: Station, item: Item, seen: DedupeSeen): Step {
  if (!station.on) return { keep: item };
  switch (station.kind) {
    case "normalize":
      return normalize(item);
    case "validity":
      return validity(item);
    case "required_fields":
      return requiredFields(item, station.fields ?? []);
    case "min_words":
      return minWords(item, station.min ?? 0);
    case "drop_expired":
      return dropExpired(item);
    case "dedupe":
      return dedupe(item, seen);
    case "pii":
      return pii(item, station.mode ?? "che");
  }
}
