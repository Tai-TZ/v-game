import type { ReactElement } from "react";

import { CONTROL_BACKSIDE_VI as B } from "./copy";

/**
 * Lật mặt sau (control-room.md §6): multi-window burn-rate alerts (backside only, never in the
 * menu: builder decision 3), alerting on symptoms rather than causes, label cardinality and PII,
 * and how V-Game itself is watched today. The V-Game lines are read from the repository, not
 * guessed (`copy.ts`, task-4 report); `Backside.test` pins them to the docs.
 */
export function Backside({ id }: { id: string }): ReactElement {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} data-cr-backside="" className="mt-4">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {B.heading}
      </h2>
      <p className="mt-1 max-w-prose text-sm">{B.lede}</p>

      <h3 className="mt-6 font-semibold">{B.burnHeading}</h3>
      {B.burn.map((line) => (
        <p key={line} data-cr-burn="" className="mt-2 max-w-prose text-sm">
          {line}
        </p>
      ))}

      <h3 className="mt-6 font-semibold">{B.symptomHeading}</h3>
      {B.symptom.map((line) => (
        <p key={line} data-cr-symptom="" className="mt-2 max-w-prose text-sm">
          {line}
        </p>
      ))}

      <h3 className="mt-6 font-semibold">{B.labelHeading}</h3>
      <p data-cr-labels="" className="mt-2 max-w-prose text-sm">
        {B.label}
      </p>

      <h3 className="mt-6 font-semibold">{B.vgameHeading}</h3>
      <ul data-cr-vgame="" className="mt-2 max-w-prose list-disc space-y-2 pl-5 text-sm">
        {B.vgame.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
