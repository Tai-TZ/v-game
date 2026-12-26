import type { ReactElement } from "react";

import { BacksideText, SimBackside } from "../ops/SimBackside";
import { BACKSIDE_VI as B } from "./copy";

/**
 * Lật mặt sau (intake-gate.md §9): lineage before prompts, the quality dimensions and the one no
 * station checks, upsert for safe reruns, NFC before hashing, PII before embedding; then how
 * Thư viện's real index takes its data in. The V-Game lines are read from the repository, not
 * guessed (`copy.ts`, task-4 report); `Backside.test` pins each one to the code.
 */
export function Backside(): ReactElement {
  return (
    <SimBackside>
      <p className="mt-1 max-w-prose text-sm">{B.lede}</p>

      <BacksideText
        sections={[
          { title: B.lineageHeading, lines: [B.lineage] },
          { title: B.qualityHeading, lines: B.quality },
          { title: B.rerunHeading, lines: [B.rerun] },
          { title: B.unicodeHeading, lines: [B.unicode] },
          { title: B.piiHeading, lines: [B.pii] },
        ]}
      />

      <h3 className="mt-6 font-semibold">{B.vgameHeading}</h3>
      <ul data-intake-vgame="" className="mt-2 max-w-prose list-disc space-y-2 pl-5 text-sm">
        {B.vgame.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </SimBackside>
  );
}
