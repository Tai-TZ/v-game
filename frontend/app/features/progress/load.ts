import { ZoneListResponseSchema, ZoneSchema, type Zone } from "~/features/zones/schema";
import { getContent, type ReadContent } from "~/lib/api";

/** The levels of every open zone, for the notebook. Never rejects: a failure is `ok: false`. */
export async function loadNotebookZones(
  read: ReadContent = getContent,
): Promise<{ ok: true; zones: Zone[] } | { ok: false }> {
  try {
    const { zones } = await read("/zones", ZoneListResponseSchema);
    const open = zones.filter((zone) => zone.status === "open");
    return {
      ok: true,
      zones: await Promise.all(open.map((zone) => read(`/zones/${zone.id}`, ZoneSchema))),
    };
  } catch {
    return { ok: false };
  }
}
