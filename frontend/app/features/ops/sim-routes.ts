import type { SimulationLevel } from "~/features/workbench/api";

/**
 * The simulation levels the route opens without asking the API (Task 4 ruling 1). A 0-call level
 * runs in the browser, so it must open while a free instance sleeps: the route reads this map
 * before any fetch. Only what a workbench level can afford to carry is here; the rest of the
 * metadata is `levels.ts`, a lazy chunk. levels.test.ts pins both to zones.json.
 */
export const SIM_ROUTES: Readonly<Record<string, { zoneId: string; title: string }>> = {
  "library-intake": { zoneId: "library", title: "Cổng nạp liệu" },
  "history-compaction": { zoneId: "market", title: "Lịch sử phình to" },
  "context-packing": { zoneId: "market", title: "Đóng thùng context" },
  "model-routing": { zoneId: "market", title: "Ghi ray" },
  "ops-rush-hour": { zoneId: "operations", title: "Giờ cao điểm" },
  "ops-control-room": { zoneId: "operations", title: "Phòng điều khiển" },
};

/** Whether `/play/:zoneId/:levelId` is a known simulation in that zone. */
export function isSimRoute(
  zoneId: string | undefined,
  levelId: string | undefined,
): levelId is string {
  if (!zoneId || !levelId || !Object.hasOwn(SIM_ROUTES, levelId)) return false;
  return SIM_ROUTES[levelId]?.zoneId === zoneId;
}

/**
 * The level at `/play/:zoneId/:levelId` when it is a known simulation in that zone; else null.
 * If the metadata chunk cannot load (offline, a stale hash after a deploy) the level still has
 * its name, so its placeholder can say what did not open.
 */
export async function loadSimLevel(
  zoneId: string | undefined,
  levelId: string | undefined,
): Promise<SimulationLevel | null> {
  if (!isSimRoute(zoneId, levelId)) return null;
  const route = SIM_ROUTES[levelId];
  if (!route) return null;
  try {
    const level = (await import("./levels")).SIM_LEVELS[levelId];
    if (level) return { id: levelId, ...level, concepts: [...level.concepts] };
  } catch (error) {
    console.error("Simulation level metadata failed to load", error);
  }
  return { id: levelId, ...route, brief: "", concepts: [] };
}
