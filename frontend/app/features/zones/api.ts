import { getContent } from "~/lib/api";

import { ZoneListResponseSchema, ZoneSchema, type Zone, type ZoneSummary } from "./schema";

export async function fetchZones(signal?: AbortSignal): Promise<ZoneSummary[]> {
  const { zones } = await getContent("/zones", ZoneListResponseSchema, signal);
  return zones;
}

export function fetchZone(zoneId: string, signal?: AbortSignal): Promise<Zone> {
  return getContent(`/zones/${encodeURIComponent(zoneId)}`, ZoneSchema, signal);
}

export type ZoneListResult = { ok: true; zones: ZoneSummary[] } | { ok: false };

/** Zone list for the hub. Never rejects: the scene keeps working without it. */
export async function loadZoneList(): Promise<ZoneListResult> {
  try {
    return { ok: true, zones: await fetchZones() };
  } catch {
    return { ok: false };
  }
}
