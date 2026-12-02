import { readFileSync } from "node:fs";
import path from "node:path";

import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { ZoneContentSchema } from "~/features/zones/schema";

import { DEFAULT_STATUS } from "./sites";

/** The scene draws before the zones API answers, so its fallback must say what the seed says. */
describe("the campus fallback status", () => {
  it("matches the zones.json seed for every zone", () => {
    const seed = v.parse(
      ZoneContentSchema,
      JSON.parse(
        readFileSync(
          path.resolve(
            process.cwd(),
            "..",
            "backend",
            "src",
            "vgame",
            "content",
            "data",
            "zones.json",
          ),
          "utf8",
        ),
      ),
    );
    // The seed names only locations this build knows: none parses to null.
    const fromSeed = Object.fromEntries(
      seed.zones.map((zone): [string, string] => [zone.location ?? "unknown", zone.status]),
    );
    expect(DEFAULT_STATUS).toEqual(fromSeed);
  });
});
