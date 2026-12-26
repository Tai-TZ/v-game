import { useEffect, useRef, useState, type RefObject } from "react";

import { recordStars } from "~/features/progress/progress";
import type { SimulationLevel } from "~/features/workbench/api";
import { focusAtTop } from "~/lib/focus";

import type { GatedGrade } from "./gated";
import type { VariantShown } from "./HintLadder";
import {
  addGrade,
  gradedBefore,
  look,
  openHint,
  variantRan,
  type OpsRecord,
  type StarNo,
} from "./ladder";
import type { useLevelRecord } from "./record";

/** What grading a level's settings gives: their key for the hint ladder, the stars, and the rest. */
export interface SimView {
  key: string;
  grade: GatedGrade;
}

export interface Sim<V extends SimView> {
  level: Pick<SimulationLevel, "id" | "zoneId">;
  record: OpsRecord;
  /** Projector: nothing is read from or written to this browser. */
  quiet: boolean;
  /** The last grade on this page. */
  graded: {
    view: V;
    /** The same settings were graded before: the same result, not counted for hint 3. */
    repeat: boolean;
    /** Counts the presses, so grading the same settings again still moves focus. */
    n: number;
  } | null;
  /** The result's heading, which takes focus on every grade. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** The variant's last run on this page. */
  variant: VariantShown | null;
  grade: () => void;
  runVariant: () => void;
  openHint: () => void;
  /** The learner made the sample run again: a look, for the hint ladder. */
  look: () => void;
  /** The settings moved: the variant's result was the previous ones'. */
  clearVariant: () => void;
}

/**
 * Chấm sao, the hint ladder and its variant for one simulation level: grades on request, keeps the
 * record (`useLevelRecord`) and the best stars (`recordStars`). The projector writes neither and
 * still grades in memory, for a class demo.
 */
export function useSim<V extends SimView>(
  level: Sim<V>["level"],
  { record, commit, quiet }: ReturnType<typeof useLevelRecord>,
  run: {
    /** Grades the settings on the page, on the level's hidden data. */
    grade: () => V;
    /** Runs the variant on them, for the star the ladder asks for. */
    variant: (star: StarNo) => Omit<VariantShown, "star">;
  },
): Sim<V> {
  const [graded, setGraded] = useState<Sim<V>["graded"]>(null);
  const [variant, setVariant] = useState<VariantShown | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const presses = graded?.n ?? 0;
  useEffect(() => {
    if (presses > 0) focusAtTop(headingRef.current);
  }, [presses]);

  return {
    level,
    record,
    quiet,
    graded,
    headingRef,
    variant,
    grade: () => {
      const view = run.grade();
      const { s1, s2, s3, stars } = view.grade;
      let repeat = false;
      commit((now) => {
        repeat = gradedBefore(now, view.key);
        return addGrade(now, { configKey: view.key, s1, s2, s3, at: Date.now() });
      });
      if (!quiet) {
        try {
          recordStars(level.zoneId, level.id, stars); // keeps the best; validates the ids
        } catch (error) {
          console.warn("Không lưu được số sao của màn.", error);
        }
      }
      setGraded((last) => ({ view, repeat, n: (last?.n ?? 0) + 1 }));
    },
    runVariant: () => {
      const star = record.variant?.star;
      if (!star) return;
      const result = run.variant(star);
      setVariant({ star, ...result });
      commit((now) => variantRan(now, result.passed));
    },
    openHint: () => commit(openHint),
    look: () => commit(look),
    clearVariant: () => setVariant(null),
  };
}
