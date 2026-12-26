import type { ReactElement, ReactNode } from "react";

/** A level's head: its name, brief and what happened there, with the star goals beside it from `lg`. */
export function LevelHead({
  title,
  mark,
  brief,
  goals,
  children,
}: {
  title: string;
  /** A badge beside the title: what kind of level this is. */
  mark?: ReactNode;
  brief: ReactNode;
  goals?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="max-w-prose">
        <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="vg-page-title">{title}</h1>
          {mark}
        </div>
        <p className="mt-3 text-lg text-fg-muted">{brief}</p>
        {children}
      </div>
      {goals}
    </div>
  );
}

/** What each star asks for, in star order. `children`: whatever has to be said under the list. */
export function Goals({
  goals,
  children,
}: {
  goals: readonly ReactNode[];
  children?: ReactNode;
}): ReactElement {
  return (
    <div data-goals="" className="mt-8 max-w-prose vg-card p-4 lg:mt-0 lg:self-start">
      <h2 className="text-lg font-semibold">Mục tiêu</h2>
      <ol className="mt-3 space-y-2">
        {goals.map((goal, index) => (
          <li key={index} className="grid grid-cols-[3.5rem_1fr] gap-2">
            <span className="font-semibold">Sao {index + 1}</span>
            <span>{goal}</span>
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
