import type { ReactElement } from "react";

import { BACKSIDE_VI as B } from "./copy";

/**
 * Lật mặt sau (intake-gate.md §9): lineage before prompts, the quality dimensions and the one no
 * station checks, upsert for safe reruns, NFC before hashing, PII before embedding; then how
 * Thư viện's real index takes its data in. The V-Game lines are read from the repository, not
 * guessed (`copy.ts`, task-4 report); `Backside.test` pins each one to the code.
 */
export function Backside({ id }: { id: string }): ReactElement {
  const sections: { heading: string; lines: readonly string[]; tag: string }[] = [
    { heading: B.lineageHeading, lines: [B.lineage], tag: "lineage" },
    { heading: B.qualityHeading, lines: B.quality, tag: "quality" },
    { heading: B.rerunHeading, lines: [B.rerun], tag: "rerun" },
    { heading: B.unicodeHeading, lines: [B.unicode], tag: "unicode" },
    { heading: B.piiHeading, lines: [B.pii], tag: "pii" },
  ];
  return (
    <section id={id} aria-labelledby={`${id}-heading`} data-intake-backside="" className="mt-4">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {B.heading}
      </h2>
      <p className="mt-1 max-w-prose text-sm">{B.lede}</p>

      {sections.map(({ heading, lines, tag }) => (
        <div key={tag} data-intake-back={tag}>
          <h3 className="mt-6 font-semibold">{heading}</h3>
          {lines.map((line) => (
            <p key={line} className="mt-2 max-w-prose text-sm">
              {line}
            </p>
          ))}
        </div>
      ))}

      <h3 className="mt-6 font-semibold">{B.vgameHeading}</h3>
      <ul data-intake-vgame="" className="mt-2 max-w-prose list-disc space-y-2 pl-5 text-sm">
        {B.vgame.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
