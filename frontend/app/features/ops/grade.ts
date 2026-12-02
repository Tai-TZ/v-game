/**
 * The star grade (rush-hour.md §7) over the hidden seeds. Stars 2 and 3 count only with star 1.
 */

import { MODEL } from "./config";
import type { SimResult } from "./simulate";

/**
 * The thresholds. The 20 s SLO and the 15/min limit live in MODEL and are never tuned;
 * the others are the scenario's "chốt lại ở cổng hiệu chỉnh" values.
 */
export const STAR_RULES = {
  /** Star 1: at least this % of regular questions answered within MODEL.sloMs. */
  s1MinPct: 90,
  /**
   * Star 2: provider calls ≤ this × questions answered. The scenario's 1,3 is tuned to 1,5 at
   * the calibration gate: a gateway that respects retry-after still pays one 429 per freed slot
   * when both models run full, about 25 % at this load, so 1,3 failed the reference itself.
   */
  s2MaxCallsPerAnswer: 1.5,
  /** Star 2: no minute with more retries than this (a third of the 15/min limit). */
  s2MaxRetriesPerMinute: 5,
  /** Star 3: the rider gets at most this many answers per minute. */
  s3RiderMaxPerMinute: 3,
} as const;

export interface Grade {
  stars: 0 | 1 | 2 | 3;
  s1: boolean;
  /** Star 2 and 3 as they count: false without star 1. */
  s2: boolean;
  s3: boolean;
  /** The bare conditions, before the star-1 gate. */
  raw: { s2: boolean; s3: boolean };
}

export const passesS1 = (r: SimResult): boolean => r.stats.answeredIn20Pct >= STAR_RULES.s1MinPct;

export const passesS2 = (r: SimResult): boolean =>
  r.stats.providerCalls <= STAR_RULES.s2MaxCallsPerAnswer * r.stats.answered &&
  r.stats.maxRetriesPerMinute <= STAR_RULES.s2MaxRetriesPerMinute;

export const passesS3 = (r: SimResult): boolean =>
  r.stats.riderMaxPerMinute <= STAR_RULES.s3RiderMaxPerMinute &&
  r.stats.regularsBlockedByLimit === 0;

export function grade(results: SimResult[]): Grade {
  const all = (pass: (r: SimResult) => boolean): boolean =>
    results.length > 0 && results.every(pass);
  const s1 = all(passesS1);
  const raw = { s2: all(passesS2), s3: all(passesS3) };
  const s2 = s1 && raw.s2;
  const s3 = s1 && raw.s3;
  const stars = (Number(s1) + Number(s2) + Number(s3)) as Grade["stars"];
  return { stars, s1, s2, s3, raw };
}

/** The SLO the stars are graded against, for copy. */
export const SLO_S = MODEL.sloMs / 1_000;
