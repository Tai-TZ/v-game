import { ApiError } from "~/lib/api";

import { fetchZone } from "./api";
import type { Zone } from "./schema";

export type ZonePageData =
  | { kind: "open"; zone: Zone }
  | { kind: "locked"; zone: Zone }
  | { kind: "not-found" }
  | { kind: "error" };

const ZONE_ID = /^[a-z][a-z0-9-]{1,31}$/;

/** Everything `/play/:zoneId` can show, as data, so the page renders each state itself. */
export async function loadZonePage(zoneId: string | undefined): Promise<ZonePageData> {
  if (!zoneId || !ZONE_ID.test(zoneId)) return { kind: "not-found" };
  try {
    const zone = await fetchZone(zoneId);
    return zone.status === "open" ? { kind: "open", zone } : { kind: "locked", zone };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { kind: "not-found" };
    return { kind: "error" };
  }
}
