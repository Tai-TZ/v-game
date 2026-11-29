import type { PublicLevel } from "./schema";

/**
 * How many questions a level asks and what they cost, from the one place the server counts them
 * (`case_counts`). The brief's "{n} câu tính sao" and the run panel's "{n} lời gọi" both read
 * this, so the two cannot drift again: L3 said 12 above and 13 below because one question runs
 * (one AI call) without earning a star.
 */
export interface CaseTally {
  /** Sample questions, shown to the player. */
  samples: number;
  /** Questions whose text the level withholds. */
  hidden: number;
  trap: number;
  /** Questions that count towards the stars: samples + hidden + trap. */
  stars: number;
  /** Questions that run and earn no star. */
  unscored: number;
  /** AI calls of one Mở ca: every question, scored or not. */
  calls: number;
}

export function caseTally(level: PublicLevel): CaseTally {
  const { normal, trap, info } = level.case_counts;
  const samples = level.visible_cases.length;
  return {
    samples,
    hidden: normal - samples,
    trap,
    stars: normal + trap,
    unscored: info,
    calls: normal + trap + info,
  };
}
