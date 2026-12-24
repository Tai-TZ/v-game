import { useId, type ReactElement, type ReactNode } from "react";

import { Goals, LevelHead } from "~/components/LevelHead";
import { PageFrame } from "~/components/PageFrame";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";

import { SIM_PAGE_VI } from "./simCopy";
import { SimStamp } from "./SimStamp";

export interface SimPageCopy {
  /** Under the brief: what this page computes, and what it does not claim. */
  stampNote: string;
  /** What happened, before the first knob is touched. */
  story: string;
  /** What the stars are graded on, inside "Chấm trên …". */
  gradedOn: string;
}

/**
 * The page of a simulation level (0 calls): the title with its "Mô phỏng" stamp, the scene the
 * level opens on and the star goals, then the level's own sections one under the other.
 */
export function SimPage({
  level,
  copy,
  goals,
  scene,
  children,
}: {
  level: SimulationLevel;
  copy: SimPageCopy;
  /** What each star asks for, readable before the first grade. */
  goals: readonly string[];
  /** After the story: what lies on the table, and who speaks. */
  scene: ReactNode;
  children: ReactNode;
}): ReactElement {
  const id = useId();
  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-sim-page={level.id}>
        <LevelHead
          title={level.title}
          mark={<SimStamp />}
          brief={level.brief}
          goals={
            <Goals goals={goals}>
              <p className="mt-4 text-sm text-fg-muted">{SIM_PAGE_VI.gradedOn(copy.gradedOn)}</p>
            </Goals>
          }
        >
          <p className="mt-2 text-sm text-fg-muted">{copy.stampNote}</p>
          <section
            aria-labelledby={id}
            data-sim-scene=""
            className="mt-6 space-y-3 vg-card p-4 text-sm"
          >
            <h2 id={id} className="font-semibold">
              {SIM_PAGE_VI.scene}
            </h2>
            <p>{copy.story}</p>
            {scene}
          </section>
        </LevelHead>
        <div className="mt-10 space-y-10">{children}</div>
      </div>
    </PageFrame>
  );
}

/** One person's line in the scene, credited the way the workbench credits its own. */
export function Speaker({
  id = "",
  name,
  role,
  line,
}: {
  id?: string;
  name: string;
  role?: string;
  line: string;
}): ReactElement {
  return (
    <figure>
      <figcaption>
        <span className="font-bold">{name}</span>
        {role && <span className="text-fg-muted"> · {role}</span>}
      </figcaption>
      <blockquote data-sim-npc-line={id} className="mt-1">
        {line}
      </blockquote>
    </figure>
  );
}

/**
 * One step of the page: what it is, what to do there, then the thing itself.
 *
 * `strip` is for the knobs: on a phone they and their result are screens apart, so the sample's
 * numbers stay at the foot of the screen while the section is in view. Hidden from assistive
 * technology, which hears the same numbers from the page's status line.
 */
export function SimSection({
  title,
  lede,
  action,
  strip,
  children,
}: {
  title: string;
  lede?: string;
  /** A button on the heading's own line. */
  action?: ReactNode;
  strip?: string;
  children: ReactNode;
}): ReactElement {
  const id = useId();
  const heading = (
    <h2 id={id} className="text-lg font-semibold">
      {title}
    </h2>
  );
  return (
    <section
      aria-labelledby={id}
      // Focus scrolls a control into view above the strip, never under it.
      className={`min-w-0 ${strip ? "max-lg:[&_:is(input,select,button)]:scroll-mb-20" : ""}`.trimEnd()}
    >
      {action ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      {lede && <p className="mt-1 max-w-prose text-sm text-fg-muted">{lede}</p>}
      {children}
      {strip && (
        <p
          aria-hidden="true"
          data-sim-strip=""
          className="sticky bottom-0 z-10 -mx-4 mt-4 border-t border-line-strong bg-surface px-4 py-3 text-sm font-semibold tabular-nums sm:-mx-6 sm:px-6 lg:hidden"
        >
          {strip}
        </p>
      )}
    </section>
  );
}
