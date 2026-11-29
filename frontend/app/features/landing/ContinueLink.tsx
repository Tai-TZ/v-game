import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";
import { useVisit, type Visit } from "~/features/progress/visit";
import type { Zone } from "~/features/zones/schema";

/** The open level a visit points at, or null when the content no longer has it. */
export function visitedLevel(zones: readonly Zone[], visit: Visit | null) {
  if (!visit) return null;
  const level = zones
    .find((zone) => zone.id === visit.zone && zone.status === "open")
    ?.levels.find((candidate) => candidate.id === visit.level);
  return level?.status === "open" ? level : null;
}

/**
 * "Tiếp tục: <level>" beside "Vào khuôn viên", for a player who has opened a level before. The
 * landing page is pre-rendered, so the record is read after mount: the first paint and the
 * hydrated markup are the same for everyone, and the button appears a moment later.
 */
export function ContinueLink({ zones }: { zones: readonly Zone[] }) {
  const visit = useVisit();
  const level = visitedLevel(zones, visit);
  if (!visit || !level) return null;
  return (
    <Link
      to={`/play/${visit.zone}/${visit.level}`}
      prefetch="intent"
      data-continue=""
      className={buttonClass("secondary", "max-w-full text-center")}
    >
      Tiếp tục: {level.title}
    </Link>
  );
}
