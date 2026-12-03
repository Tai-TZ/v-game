/**
 * Chấm sao (intake-gate.md §7, library-intake design §4). Ten cases on the store the second run
 * left; stars 2 and 3 count only with star 1.
 *
 * A case passes when its answer is in the top 3, no record there is expired, broken or carries
 * unmasked personal data, and no two of the three hold the same content once NFC'd.
 *
 * Star 2 asks the store for "đúng số bản ghi hợp lệ, không bản nào bị nhân đôi" and a second run
 * that added nothing. It checks the valid records themselves, each once, not just their number:
 * a count alone is met by trading one wrong record for another (keep the NFD twin, block tb-24),
 * which reaches 3 stars while breaking two lessons (calibration.test.ts).
 */

import { VALID_IDS } from "./config";
import { CASES, type Case } from "./content";
import type { StoredRecord } from "./pipeline";
import { top3, type Hit } from "./retrieve";
import { brokenSample, hasPii, isExpired } from "./stations";

export const STAR_RULES = {
  /** Star 1: at least this many of the 10 cases pass. */
  s1MinPassed: 8,
} as const;

export type Offence = "expired" | "invalid" | "pii";

export interface CaseResult {
  id: string;
  kind: Case["kind"];
  /** 1-based, in the order of the case list: the "Câu #n" the diagnosis names. */
  n: number;
  top: Hit[];
  answerIn: boolean;
  /** Records in the top 3 that must not be there, with why, in rank order. */
  offenders: { id: string; why: Offence }[];
  /** Two ids in the top 3 with the same content after NFC, or null. */
  duplicate: [string, string] | null;
  pass: boolean;
}

export interface Grade {
  cases: CaseResult[];
  passed: number;
  s1: boolean;
  /** Stars 2 and 3 with star 1 applied. */
  s2: boolean;
  s3: boolean;
  stars: 0 | 1 | 2 | 3;
  /** Each star's own condition, before star 1 gates 2 and 3. */
  raw: { s2: boolean; s3: boolean };
  /** The store's facts behind stars 2 and 3. */
  store: {
    count: number;
    validCount: number;
    /** Valid ids the store lacks. */
    lacking: string[];
    /** Ids in the store that are not valid records. */
    extra: string[];
    /** Ids stored more than once. */
    repeated: string[];
    /** Pairs of distinct ids whose content is equal after NFC. */
    sameContent: [string, string][];
    /** Ids whose stored text still carries personal data. */
    unmaskedPii: string[];
    secondAdded: number;
  };
}

const text = (r: Pick<StoredRecord, "tieu_de" | "noi_dung">): string =>
  `${r.tieu_de}\n${r.noi_dung}`;
const contentKey = (r: Pick<StoredRecord, "tieu_de" | "noi_dung">): string =>
  text(r).normalize("NFC");

function offenceOf(record: StoredRecord): Offence | null {
  if (isExpired(record)) return "expired";
  if (brokenSample(text(record)) !== null) return "invalid";
  if (hasPii(text(record))) return "pii";
  return null;
}

export function gradeCase(c: Case, n: number, store: readonly StoredRecord[]): CaseResult {
  const top = top3(c.id, store);
  const records = top.map((hit) => store[hit.index]).filter((r) => r !== undefined);
  const offenders = records.flatMap((r) => {
    const why = offenceOf(r);
    return why ? [{ id: r.id, why }] : [];
  });
  const pairs = records.flatMap((a, i) =>
    records.slice(i + 1).map((b): [StoredRecord, StoredRecord] => [a, b]),
  );
  const same = pairs.find(([a, b]) => contentKey(a) === contentKey(b));
  const duplicate: [string, string] | null = same ? [same[0].id, same[1].id] : null;
  const answerIn = top.some((hit) => hit.id === c.answer_id);
  return {
    id: c.id,
    kind: c.kind,
    n,
    top,
    answerIn,
    offenders,
    duplicate,
    pass: answerIn && offenders.length === 0 && duplicate === null,
  };
}

export function storeFacts(store: readonly StoredRecord[], secondAdded: number): Grade["store"] {
  const counts = new Map<string, number>();
  for (const r of store) counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
  const valid = new Set(VALID_IDS);
  const sameContent: [string, string][] = [];
  const firstByKey = new Map<string, string>();
  for (const r of store) {
    const key = contentKey(r);
    const first = firstByKey.get(key);
    if (first === undefined) firstByKey.set(key, r.id);
    else if (first !== r.id && !sameContent.some(([a, b]) => a === first && b === r.id)) {
      sameContent.push([first, r.id]);
    }
  }
  return {
    count: store.length,
    validCount: VALID_IDS.length,
    lacking: VALID_IDS.filter((id) => !counts.has(id)),
    extra: [...counts.keys()].filter((id) => !valid.has(id)),
    repeated: [...counts].filter(([, n]) => n > 1).map(([id]) => id),
    sameContent,
    unmaskedPii: [...new Set(store.filter((r) => hasPii(text(r))).map((r) => r.id))],
    secondAdded,
  };
}

/** Stars 2 and 3 count only with star 1 (§7). */
export function starsOf(s1: boolean, raw: Grade["raw"]): Pick<Grade, "s1" | "s2" | "s3" | "stars"> {
  const s2 = s1 && raw.s2;
  const s3 = s1 && raw.s3;
  const stars = ((s1 ? 1 : 0) + (s2 ? 1 : 0) + (s3 ? 1 : 0)) as Grade["stars"];
  return { s1, s2, s3, stars };
}

/** Grade the 10 cases on `store` (the second run's), given what the second run added. */
export function gradeCases(store: readonly StoredRecord[], secondAdded: number): Grade {
  const cases = CASES.map((c, i) => gradeCase(c, i + 1, store));
  const passed = cases.filter((c) => c.pass).length;
  const facts = storeFacts(store, secondAdded);
  const s1 = passed >= STAR_RULES.s1MinPassed;
  const raw = {
    s2:
      facts.count === facts.validCount &&
      facts.lacking.length === 0 &&
      facts.extra.length === 0 &&
      facts.repeated.length === 0 &&
      facts.sameContent.length === 0 &&
      secondAdded === 0,
    s3:
      cases.filter((c) => c.kind === "trap").every((c) => c.pass) && facts.unmaskedPii.length === 0,
  };
  return { cases, passed, ...starsOf(s1, raw), raw, store: facts };
}
