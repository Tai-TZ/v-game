import { useId, type ReactElement, type ReactNode } from "react";

import { Flip } from "./Flip";
import { SIM_BACKSIDE_VI } from "./simCopy";

/** Lật mặt sau: what the simulation simplifies and what the real thing does, behind a button. */
export function SimBackside({ children }: { children: ReactNode }): ReactElement {
  const id = useId();
  return (
    <Flip words={SIM_BACKSIDE_VI} data-sim-backside-toggle="">
      <section aria-labelledby={id} data-sim-backside="" className="mt-4">
        <h2 id={id} className="text-lg font-semibold">
          {SIM_BACKSIDE_VI.heading}
        </h2>
        {children}
      </section>
    </Flip>
  );
}

/** The backside as titled paragraphs, for a level that needs no table or list. */
export function BacksideText({
  sections,
}: {
  sections: readonly { title: string; lines: readonly string[] }[];
}): ReactElement[] {
  return sections.map(({ title, lines }) => (
    <div key={title} className="max-w-prose">
      <h3 className="mt-6 font-semibold">{title}</h3>
      {lines.map((line) => (
        <p key={line} className="mt-2 text-sm">
          {line}
        </p>
      ))}
    </div>
  ));
}
