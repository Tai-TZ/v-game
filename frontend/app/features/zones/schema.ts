import * as v from "valibot";

/** Mirrors backend/src/vgame/content/models.py. */
const Slug = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{1,31}$/));

export const ZoneLocationSchema = v.picklist(["library", "watchtower", "market", "operations"]);
/**
 * A location this build does not know (a newer API, review focus 3) parses as null rather than
 * failing the whole list: the zone stays in "Các khu" and on its own page, with no campus spot.
 */
const ZoneLocationOrNull = v.fallback(v.nullable(ZoneLocationSchema), null);
export const ZoneStatusSchema = v.picklist(["open", "coming_soon"]);

export const LevelSchema = v.object({
  id: Slug,
  order: v.pipe(v.number(), v.integer(), v.minValue(1)),
  title: v.string(),
  brief: v.string(),
  concepts: v.array(v.string()),
  /** "simulation": a 0-call level that runs in the browser (rush-hour.md). */
  kind: v.picklist(["standard", "incident", "simulation"]),
  /** A level of an open zone can still be coming (Watchtower: W1 opens first). */
  status: v.optional(ZoneStatusSchema, "open"),
});

const zoneFields = {
  id: Slug,
  name: v.string(),
  summary: v.string(),
  concepts: v.array(v.string()),
  location: ZoneLocationOrNull,
  status: ZoneStatusSchema,
};

export const ZoneSummarySchema = v.object({
  ...zoneFields,
  level_count: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

export const ZoneSchema = v.object({
  ...zoneFields,
  levels: v.array(LevelSchema),
});

export const ZoneListResponseSchema = v.object({ zones: v.array(ZoneSummarySchema) });
export const ZoneContentSchema = v.object({ zones: v.array(ZoneSchema) });

export type ZoneLocation = v.InferOutput<typeof ZoneLocationSchema>;
export type ZoneStatus = v.InferOutput<typeof ZoneStatusSchema>;
export type Level = v.InferOutput<typeof LevelSchema>;
export type ZoneSummary = v.InferOutput<typeof ZoneSummarySchema>;
export type Zone = v.InferOutput<typeof ZoneSchema>;
