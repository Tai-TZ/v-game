import { useState } from "react";
import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";
import { whereToGoOn } from "~/features/progress/goOn";
import { readProgress } from "~/features/progress/progress";
import { useVisit } from "~/features/progress/visit";
import type { Zone } from "~/features/zones/schema";

/**
 * "Tiếp tục: <level>" beside "Vào khuôn viên", for a player who has opened a level before; the
 * next level or zone once that one has all its stars. The landing page is pre-rendered, so the
 * record is read after mount: the first paint and the hydrated markup are the same for everyone,
 * and the button appears a moment later.
 */
export function ContinueLink({ zones }: { zones: readonly Zone[] }) {
  const visit = useVisit();
  const [progress] = useState(readProgress);
  const next = visit && whereToGoOn(zones, visit, progress);
  if (!next) return null;
  const { zone, level } = next;
  const sameZone = zone.id === visit.zone;
  return (
    <Link
      to={sameZone ? `/play/${zone.id}/${level.id}` : `/play/${zone.id}`}
      prefetch="intent"
      data-continue=""
      className={buttonClass("secondary", "max-w-full text-center")}
    >
      {!sameZone
        ? `Sang khu kế: ${zone.name}`
        : level.id === visit.level
          ? `Tiếp tục: ${level.title}`
          : `Vào màn kế: ${level.title}`}
    </Link>
  );
}
