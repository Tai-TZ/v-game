import { describe, expect, it } from "vitest";

import type { ZoneSummary } from "~/features/zones/schema";

import { parseArrival, SITES } from "./layout";
import { INTERACT_POINTS, siteInfo, siteLooks } from "./sites";

const zone = (id: string, location: ZoneSummary["location"]): ZoneSummary => ({
  id,
  name: `Khu ${id}`,
  summary: "",
  concepts: [],
  location,
  status: "open",
  level_count: 1,
});

describe("the operations zone on the campus", () => {
  it("has hub info for its NPC to lead to, but no building, door or look", () => {
    const sites = siteInfo([zone("operations", "operations")]);
    expect(sites.operations).toMatchObject({ zoneId: "operations", name: "Khu operations" });
    expect(siteInfo(null).operations).toMatchObject({ name: "Trạm vận hành", status: "open" });
    expect(SITES.map((site) => site.id)).toEqual(["library", "watchtower", "market"]);
    expect(Object.keys(siteLooks(sites, {}, false)).sort()).toEqual([
      "library",
      "market",
      "watchtower",
    ]);
    expect(INTERACT_POINTS.map(({ id }) => id)).not.toContain("operations");
    expect(parseArrival("operations")).toBeNull();
  });

  it("gives a zone of an unknown location (null) no site, and leaves the others alone", () => {
    const sites = siteInfo([zone("library", "library"), zone("moon", null)]);
    expect(Object.values(sites).map((site) => site.zone?.id ?? null)).toEqual([
      "library",
      null,
      null,
      null,
    ]);
  });
});
