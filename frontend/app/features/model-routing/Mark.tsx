import type { ReactElement } from "react";

import type { State } from "./simulate";

/** What came of a task, as a shape of its own: a tick, a question mark, a warning, a clock. */
export function MarkShape({ state }: { state: State }): ReactElement {
  return (
    <g data-mr-mark={state} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      {state === "dung" && (
        <>
          <circle r={5.5} className="fill-success" />
          <path d="M-2.6 0.2 -0.8 2.1 2.7 -1.9" className="fill-none stroke-surface" />
        </>
      )}
      {state === "doan" && (
        <>
          <path d="M0 -6.8 6.8 0 0 6.8 -6.8 0Z" className="fill-warning" />
          <path d="M-1.7 -1.6A1.8 1.8 0 1 1 0 0.6M0 2.9V3" className="fill-none stroke-surface" />
        </>
      )}
      {state === "qua_suc" && (
        <>
          <path d="M0 -6.2 6.4 5 -6.4 5Z" className="fill-danger" />
          <path d="M0 -2V1.2M0 3.2V3.3" className="fill-none stroke-surface" />
        </>
      )}
      {state === "qua_han" && (
        <>
          <circle r={5.3} className="fill-highlight stroke-ink" />
          <path d="M0 -3V0L2.1 1.3" className="fill-none stroke-ink" />
        </>
      )}
    </g>
  );
}

/** The mark beside the words it stands for. */
export function Mark({ state }: { state: State }): ReactElement {
  return (
    <svg viewBox="-7 -7 14 14" aria-hidden="true" className="size-4 shrink-0">
      <MarkShape state={state} />
    </svg>
  );
}
