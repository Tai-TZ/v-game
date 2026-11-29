import { StarIcon } from "~/components/ui/icons";

import type { Stars } from "./progress";

/**
 * Stars earned on a level: filled stars against dashed outlines, with the count in words for a
 * screen reader. Never colour alone: an earned star is solid, an empty one is an open dashed ring.
 */
export function StarRow({ stars, className = "" }: { stars: Stars; className?: string }) {
  return (
    <span data-stars={stars} className={`inline-flex items-center ${className}`.trim()}>
      <span aria-hidden="true" className="flex gap-0.5">
        {([0, 1, 2] as const).map((index) =>
          index < stars ? (
            <StarIcon
              key={index}
              data-star="earned"
              className="size-4 shrink-0 fill-accent stroke-accent"
            />
          ) : (
            <StarIcon
              key={index}
              data-star="empty"
              className="size-4 shrink-0 fill-none stroke-fg-muted [stroke-dasharray:7_3] [stroke-dashoffset:3.5] [stroke-linejoin:round]"
            />
          ),
        )}
      </span>
      <span className="sr-only">{stars}/3 sao</span>
    </span>
  );
}
