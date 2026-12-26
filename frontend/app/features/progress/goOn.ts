import type { Level, Zone } from "~/features/zones/schema";

import { hasAllStars, type Progress } from "./progress";
import type { Visit } from "./visit";

/**
 * What a returning player is pointed at. A level with all three stars has nothing left to win, so
 * the way on is another one: before, the landing page and the zone page both led back into it.
 */

/** The list from `at` on, then what stands before it. */
const turned = <T>(list: readonly T[], at: number): T[] => [
  ...list.slice(at),
  ...list.slice(0, at),
];

/**
 * The level of a zone to go on with: the one last opened until it has all its stars, then the
 * next one short of them, then one left before it. Null once every open level has them.
 */
export function levelToGoOnWith(
  zone: Pick<Zone, "id" | "levels">,
  progress: Progress,
  lastOpened?: string,
): Level | null {
  const open = zone.levels
    .filter((level) => level.status === "open")
    .sort((a, b) => a.order - b.order);
  const from = open.findIndex((level) => level.id === lastOpened);
  return (
    turned(open, Math.max(from, 0)).find((level) => !hasAllStars(progress, zone.id, level.id)) ??
    null
  );
}

/**
 * The same over the whole game: a zone with nothing left hands over to the next open one. Null
 * when the content no longer has the level last opened, and once every star is won.
 */
export function whereToGoOn(
  zones: readonly Zone[],
  visit: Visit,
  progress: Progress,
): { zone: Zone; level: Level } | null {
  const open = zones.filter((zone) => zone.status === "open");
  const from = open.findIndex(
    (zone) =>
      zone.id === visit.zone &&
      zone.levels.some((level) => level.id === visit.level && level.status === "open"),
  );
  if (from === -1) return null;
  for (const zone of turned(open, from)) {
    const level = levelToGoOnWith(zone, progress, visit.level);
    if (level) return { zone, level };
  }
  return null;
}
