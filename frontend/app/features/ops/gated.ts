/** Stars of a simulation graded on hidden data, where stars 2 and 3 count only with star 1. */

import type { StarNo } from "./ladder";

export type { StarNo };

export interface GatedGrade {
  stars: 0 | 1 | 2 | 3;
  s1: boolean;
  s2: boolean;
  s3: boolean;
  /** Stars 2 and 3 before the star-1 gate. */
  raw: { s2: boolean; s3: boolean };
}

export function gated(s1: boolean, raw: GatedGrade["raw"]): GatedGrade {
  const s2 = s1 && raw.s2;
  const s3 = s1 && raw.s3;
  return { stars: (Number(s1) + Number(s2) + Number(s3)) as GatedGrade["stars"], s1, s2, s3, raw };
}

export const starOf = (grade: Pick<GatedGrade, "s1" | "s2" | "s3">, star: StarNo): boolean =>
  star === 1 ? grade.s1 : star === 2 ? grade.s2 : grade.s3;

/** A star's own condition, whether or not star 1 lets it count. */
export const metBy = (grade: GatedGrade, star: StarNo): boolean =>
  star === 1 ? grade.s1 : star === 2 ? grade.raw.s2 : grade.raw.s3;

/** Stars the sample earns whose own condition the hidden data does not meet. */
export const sampleOnlyStars = (sample: GatedGrade, hidden: GatedGrade): StarNo[] =>
  ([1, 2, 3] as const).filter((star) => starOf(sample, star) && !metBy(hidden, star));
