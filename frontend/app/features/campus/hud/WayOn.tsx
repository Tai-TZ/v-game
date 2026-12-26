import { useState } from "react";
import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";
import { hasAllStars, readProgress } from "~/features/progress/progress";
import { useVisit } from "~/features/progress/visit";
import type { ZoneListResult } from "~/features/zones/api";

/**
 * What to do next, in one place for everybody. A newcomer had the scene and a "!" over the
 * librarian's head, and no word on where to begin. A returning player goes back to the level they
 * were in, or once it has all its stars to its zone, whose list leads to the next one: the hub has
 * no level list to name it from, and its bundle budget is tight.
 */
export function WayOn({
  zones,
  onStart,
}: {
  /** Undefined while loading. */
  zones: ZoneListResult | undefined;
  onStart: () => void;
}) {
  const visit = useVisit();
  const [progress] = useState(readProgress);
  if (!visit) {
    return (
      <button type="button" data-hub-start="" onClick={onStart} className={buttonClass("primary")}>
        Bắt đầu: gặp cô Lan
      </button>
    );
  }
  // Only a way back into a zone the list says is open: a record of a zone that has gone, or is
  // coming soon now, would lead to a page with no level. Until the list is here there is none.
  const open =
    zones?.ok && zones.zones.some((zone) => zone.id === visit.zone && zone.status === "open");
  if (!open) return null;
  const won = hasAllStars(progress, visit.zone, visit.level);
  return (
    <Link
      to={won ? `/play/${visit.zone}` : `/play/${visit.zone}/${visit.level}`}
      prefetch="intent"
      data-hub-continue=""
      className={buttonClass("primary")}
    >
      {won ? "Chọn màn kế" : "Tiếp tục màn đang làm"}
    </Link>
  );
}
