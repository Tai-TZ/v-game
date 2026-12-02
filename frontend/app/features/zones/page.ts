import { simZone } from "~/features/ops/zone";
import { ApiError } from "~/lib/api";

import { fetchZone } from "./api";
import type { Zone } from "./schema";

/*
 * The zone page's loader, apart from api.ts: /play and the level route share api.ts's chunk,
 * and neither needs the bundled operations page (final review I2).
 */

export type ZonePageData =
  | { kind: "open"; zone: Zone }
  | { kind: "locked"; zone: Zone }
  | { kind: "not-found" }
  | { kind: "error" };

const ZONE_ID = /^[a-z][a-z0-9-]{1,31}$/;

/**
 * How long a zone with a bundled page (`simZone`) waits for the API before opening from the
 * bundle. A warm API answers a zone in well under a second; a sleeping free instance takes
 * 30 to 60 s, which left every way into Trạm vận hành doing nothing for a minute (final review
 * I2). The bundled page is the same content, so giving up early costs nothing.
 */
export const ZONE_STUB_AFTER_MS = 2_500;

/** `fetchZone`, abandoned after `ms` even if the request ignores the abort. */
function fetchZoneWithin(zoneId: string, ms: number): Promise<Zone> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timeout"));
    }, ms);
  });
  return Promise.race([fetchZone(zoneId, controller.signal), timeout]).finally(() =>
    clearTimeout(timer),
  );
}

const pageOf = (zone: Zone): ZonePageData =>
  zone.status === "open" ? { kind: "open", zone } : { kind: "locked", zone };

/** Everything `/play/:zoneId` can show, as data, so the page renders each state itself. */
export async function loadZonePage(zoneId: string | undefined): Promise<ZonePageData> {
  if (!zoneId || !ZONE_ID.test(zoneId)) return { kind: "not-found" };
  // A zone whose levels all run in the browser opens without the API: the API's answer when it
  // comes in time, else the bundled page. Any failure falls back, a 404 too: an API deployed
  // before the zone does not know it yet.
  const stub = simZone(zoneId);
  if (stub) {
    try {
      return pageOf(await fetchZoneWithin(zoneId, ZONE_STUB_AFTER_MS));
    } catch {
      return { kind: "open", zone: stub };
    }
  }
  try {
    return pageOf(await fetchZone(zoneId));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { kind: "not-found" };
    return { kind: "error" };
  }
}
