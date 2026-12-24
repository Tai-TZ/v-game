import { useEffect } from "react";

import { useProjector } from "~/features/projector/projector";
import { useHydrated } from "~/lib/useHydrated";

import { recordVisit } from "./visit";

/**
 * Remembers the level page just opened, for "Tiếp tục". Pass nulls while the page is not a level
 * the player can play. Projector mode writes nothing: the screen is the room's (lesson plan R1),
 * and a pre-rendered page does not know its mode until it has hydrated.
 */
export function useRecordVisit(zoneId: string | null, levelId: string | null) {
  const hydrated = useHydrated();
  const projector = useProjector().on;
  useEffect(() => {
    if (zoneId && levelId && hydrated && !projector) recordVisit(zoneId, levelId);
  }, [zoneId, levelId, hydrated, projector]);
}
