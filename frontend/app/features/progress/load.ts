import { fetchZone, fetchZones } from "~/features/zones/api";
import type { Zone } from "~/features/zones/schema";

/** The levels of every open zone, for the notebook. Never rejects: a failure is `ok: false`. */
export async function loadNotebookZones(): Promise<{ ok: true; zones: Zone[] } | { ok: false }> {
  try {
    const open = (await fetchZones()).filter((zone) => zone.status === "open");
    return { ok: true, zones: await Promise.all(open.map((zone) => fetchZone(zone.id))) };
  } catch {
    return { ok: false };
  }
}
