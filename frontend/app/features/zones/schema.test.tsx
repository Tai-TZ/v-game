import { cleanup, render } from "@testing-library/react";
import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadZoneList } from "./api";
import { ZoneCard } from "./ZoneCard";
import { LevelSchema, ZoneListResponseSchema, ZoneSchema } from "./schema";

const row = (id: string, location: unknown) => ({
  id,
  name: id,
  summary: "Tóm tắt.",
  concepts: [],
  location,
  status: "open",
  level_count: 1,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("zone locations", () => {
  it("knows the operations zone, which has no building", () => {
    const { zones } = v.parse(ZoneListResponseSchema, {
      zones: [row("library", "library"), row("operations", "operations")],
    });
    expect(zones.map((zone) => zone.location)).toEqual(["library", "operations"]);
  });

  // Review focus 3: a newer API names a location this build does not know. The zone stays in
  // the list with no campus spot (location null); the rest of the list is untouched.
  it("keeps a zone of an unknown location, with no location, and the list around it", () => {
    const { zones } = v.parse(ZoneListResponseSchema, {
      zones: [row("library", "library"), row("space-station", "space-station"), row("x-zone", 7)],
    });
    expect(zones.map((zone) => [zone.id, zone.location])).toEqual([
      ["library", "library"],
      ["space-station", null],
      ["x-zone", null],
    ]);
    const { levels, ...rest } = { ...row("space-station", "orbit"), levels: [] };
    expect(v.parse(ZoneSchema, { ...rest, levels }).location).toBeNull();
  });

  it("still refuses a zone whose other fields are off contract", () => {
    expect(v.safeParse(ZoneListResponseSchema, { zones: [row("Bad Id", "library")] }).success).toBe(
      false,
    );
  });

  it("gives the hub the whole list when the API names an unknown location", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ zones: [row("library", "library"), row("moon", "moon-base")] }),
          { status: 200 },
        ),
      ),
    );
    const result = await loadZoneList();
    if (!result.ok) throw new Error("the list failed");
    expect(result.zones.map((zone) => zone.id)).toEqual(["library", "moon"]);
  });

  it("draws a card for a zone with no location, with a neutral bar", () => {
    const zone = v.parse(ZoneListResponseSchema, { zones: [row("moon", "moon-base")] }).zones[0];
    if (!zone) throw new Error("no zone");
    const { container } = render(<ZoneCard zone={zone} variant="full" />);
    expect(container.querySelector("h3")?.textContent).toBe("moon");
    expect(container.querySelector("[aria-hidden='true']")?.className).toContain("bg-line-strong");
  });
});

describe("level kinds", () => {
  it("knows the simulation kind", () => {
    const level = v.parse(LevelSchema, {
      id: "ops-rush-hour",
      order: 1,
      title: "Giờ cao điểm",
      brief: "Mô tả.",
      concepts: [],
      kind: "simulation",
    });
    expect(level.kind).toBe("simulation");
  });
});
