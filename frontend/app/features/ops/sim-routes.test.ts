import { expect, it, vi } from "vitest";

import { loadSimLevel } from "./sim-routes";

// The metadata chunk never arrives: offline, or a stale hash after a deploy.
vi.mock("./levels", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

it("keeps the level's name when its metadata chunk cannot load", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await loadSimLevel("operations", "ops-rush-hour")).toEqual({
    id: "ops-rush-hour",
    zoneId: "operations",
    title: "Giờ cao điểm",
    brief: "",
    concepts: [],
  });
  expect(quiet).toHaveBeenCalled();
});
