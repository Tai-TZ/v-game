import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { ZoneListResponseSchema, ZoneSchema } from "~/features/zones/schema";

import { readContent } from "./content.server";

describe("readContent", () => {
  it("reads the files the site serves under /content, by the path the API names them", async () => {
    const { zones } = await readContent("/zones", ZoneListResponseSchema);
    expect(zones.length).toBeGreaterThan(0);
    for (const { id, name, level_count } of zones) {
      const zone = await readContent(`/zones/${id}`, ZoneSchema);
      expect(zone.name).toBe(name);
      expect(zone.levels).toHaveLength(level_count);
    }
  });

  it("answers a file that is not there as the site does: 404", async () => {
    await expect(readContent("/levels/khong-co", v.unknown())).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
    });
  });

  it("fails on a file off contract or one it cannot read, neither of which is a 404", async () => {
    await expect(readContent("/zones", v.object({ ten: v.string() }))).rejects.toThrow("ten");
    await expect(readContent("/zones\0", v.unknown())).rejects.toThrow("null bytes");
  });
});
