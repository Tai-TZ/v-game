import type { ReactElement } from "react";

import { GRADE_VI, HINTS_VI, VARIANT_VI } from "./copy";
import { evidence } from "./GradePanel";
import { HintLadder } from "./HintLadder";
import type { OpsRecord } from "./ladder";
import type { VariantRun } from "./nights";

/**
 * Giờ cao điểm's hint ladder (rush-hour.md §8, N16) and its variant night: the zone's
 * `HintLadder` with this level's copy, the variant's evidence read from its totals.
 */
export function Hints({
  record,
  variantRun,
  onOpen,
  onVariant,
}: {
  record: OpsRecord;
  /** The variant night's last run on this page, if any. */
  variantRun: VariantRun | null;
  onOpen: () => void;
  onVariant: () => void;
}): ReactElement {
  return (
    <HintLadder
      record={record}
      copy={HINTS_VI}
      variantCopy={VARIANT_VI}
      starLabel={GRADE_VI.star}
      variantRun={
        variantRun && {
          star: variantRun.star,
          passed: variantRun.passed,
          evidence: evidence(variantRun.totals, variantRun.star),
        }
      }
      onOpen={onOpen}
      onVariant={onVariant}
    />
  );
}
