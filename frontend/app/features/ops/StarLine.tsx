import type { ReactElement } from "react";

import { StarIcon } from "~/components/ui/icons";

const STARS = [1, 2, 3] as const;

/**
 * The stars of a grade, shared by the zone's levels: earned stars solid, missing ones a dashed
 * ring, and the count in words beside them (`words`, the level's own copy), so the icons are
 * never the only sign.
 */
export function StarLine({ stars, words }: { stars: number; words: string }): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span aria-hidden="true" className="flex gap-1">
        {STARS.map((n) =>
          n <= stars ? (
            <StarIcon
              key={n}
              data-star="earned"
              className="size-8 shrink-0 fill-accent stroke-accent"
            />
          ) : (
            <StarIcon
              key={n}
              data-star="empty"
              className="size-8 shrink-0 fill-none stroke-fg-muted [stroke-dasharray:7_3] [stroke-dashoffset:3.5] [stroke-linejoin:round]"
            />
          ),
        )}
      </span>
      <p data-ops-stars={stars} className="text-2xl font-bold">
        {words}
      </p>
    </div>
  );
}
