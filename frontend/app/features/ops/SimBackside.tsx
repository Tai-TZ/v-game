import { useId, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

export interface SimBacksideCopy {
  open: string;
  close: string;
  heading: string;
  sections: readonly { title: string; lines: readonly string[] }[];
}

/**
 * Lật mặt sau for the market's levels, button included: what the simulation simplifies and what
 * the real thing does. Words only; Giờ cao điểm has its own table in `Backside.tsx`.
 */
export function SimBackside({ copy }: { copy: SimBacksideCopy }): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-10">
      <button
        type="button"
        data-sim-backside-toggle=""
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className={buttonClass("secondary", "motion-reduce:transition-none")}
      >
        {open ? copy.close : copy.open}
      </button>
      <section
        id={id}
        hidden={!open}
        aria-labelledby={`${id}-heading`}
        data-sim-backside=""
        className="mt-4 max-w-prose"
      >
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {copy.heading}
        </h2>
        {copy.sections.map(({ title, lines }) => (
          <div key={title}>
            <h3 className="mt-6 font-semibold">{title}</h3>
            {lines.map((line) => (
              <p key={line} className="mt-2 text-sm">
                {line}
              </p>
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}
