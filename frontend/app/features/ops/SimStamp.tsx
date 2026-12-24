import type { ReactElement } from "react";

import { VIZ_STAMP } from "~/features/workbench/copy";

/** "Mô phỏng", beside a simulation level's title: nothing on the page calls a model. */
export function SimStamp(): ReactElement {
  return (
    <span
      data-sim-stamp=""
      className="inline-flex items-center rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-ink"
    >
      {VIZ_STAMP.simulation}
    </span>
  );
}
