// Read by react-router.config.ts, outside the app's own build: relative imports only.
import { MICRO_LESSONS, microHref } from "./features/micro/registry";
import { ZoneListResponseSchema, ZoneSchema } from "./features/zones/schema";
import { readContent } from "./lib/content.server";

/**
 * Every page whose address the build knows. Zones and levels come from the content files, so a new
 * one is written with no line added here; an address not in this list opens from the SPA fallback.
 */
export async function prerenderPaths(): Promise<string[]> {
  const list = await readContent("/zones", ZoneListResponseSchema);
  const zones = await Promise.all(
    list.zones.map((zone) => readContent(`/zones/${zone.id}`, ZoneSchema)),
  );
  return [
    "/",
    "/play",
    "/play/tu-dien",
    "/play/so-on",
    ...zones.map((zone) => `/play/${zone.id}`),
    ...zones.flatMap((zone) => zone.levels.map((level) => `/play/${zone.id}/${level.id}`)),
    ...MICRO_LESSONS.map(microHref),
  ];
}
