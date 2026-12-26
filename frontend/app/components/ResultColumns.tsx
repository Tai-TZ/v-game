import type { ReactElement, ReactNode } from "react";

/**
 * A level's result: the score, its three stars, then what follows from them. From `lg` the stars
 * stand beside the rest, in the column the star goals have at the head of the page: one under the
 * other they pushed the diagnosis a screen below the score. The projector keeps one column, as its
 * words need the width.
 */
export function ResultColumns({
  band,
  stars,
  children,
}: {
  band: ReactNode;
  stars: ReactNode;
  children: ReactNode;
}): ReactElement {
  return (
    <div
      data-result-columns=""
      // The second row takes what the stars are taller by: the score never drifts from what is
      // under it.
      className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:gap-x-6 chieu:lg:grid-cols-[minmax(0,1fr)] chieu:lg:grid-rows-none"
    >
      <div>{band}</div>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 chieu:lg:col-start-1 chieu:lg:row-span-1 chieu:lg:row-start-2">
        {stars}
      </div>
      <div className="lg:col-start-1">{children}</div>
    </div>
  );
}
