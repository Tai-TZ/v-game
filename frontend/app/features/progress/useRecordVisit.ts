import { useEffect } from "react";

import { useProjector } from "~/features/projector/projector";

import { recordVisit } from "./visit";

/**
 * Remembers the level page just opened, for "Tiếp tục". Pass nulls while the page is not a level
 * the player can play. Projector mode writes nothing: the screen is the room's (lesson plan R1).
 */
export function useRecordVisit(zoneId: string | null, levelId: string | null) {
  const projector = useProjector().on;
  useEffect(() => {
    if (zoneId && levelId && !projector) recordVisit(zoneId, levelId);
  }, [zoneId, levelId, projector]);
}
