import { getJson } from "~/lib/api";
import { untilAwake } from "~/lib/wake";

import { ZoneListResponseSchema, ZoneSchema, type Zone, type ZoneSummary } from "./schema";

export async function fetchZones(signal?: AbortSignal): Promise<ZoneSummary[]> {
  const { zones } = await getJson("/api/zones", ZoneListResponseSchema, signal);
  return zones;
}

export function fetchZone(zoneId: string, signal?: AbortSignal): Promise<Zone> {
  return getJson(`/api/zones/${encodeURIComponent(zoneId)}`, ZoneSchema, signal);
}

export type ZoneListResult = { ok: true; zones: ZoneSummary[] } | { ok: false };

/**
 * Zone list for the hub, waited for while the API sleeps. Never rejects: the scene keeps working
 * when the API is down.
 */
export async function loadZoneList(): Promise<ZoneListResult> {
  try {
    return { ok: true, zones: await untilAwake(() => fetchZones()) };
  } catch {
    return { ok: false };
  }
}
