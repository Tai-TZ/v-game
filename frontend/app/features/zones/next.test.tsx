import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readContent } from "~/lib/content.server";
import { siteWithSleepingApi } from "~/test-site";

import { findNextStep, NextLink, nextLevel, nextZone, useNextStep } from "./next";
import { ZoneListResponseSchema, ZoneSchema, type Level, type ZoneSummary } from "./schema";

const level = (id: string, order: number, status: Level["status"] = "open"): Level => ({
  id,
  order,
  title: `Màn ${id}`,
  brief: "",
  concepts: [],
  kind: "standard",
  status,
});
const zone = (id: string, status: ZoneSummary["status"] = "open"): ZoneSummary => ({
  id,
  name: `Khu ${id}`,
  summary: "",
  concepts: [],
  location: null,
  status,
  level_count: 1,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the level after this one", () => {
  it("is the next open one by the zone's own order, wherever it stands in the list", () => {
    const levels = [level("ba", 3), level("mot", 1), level("hai", 2, "coming_soon")];
    expect(nextLevel({ id: "khu", levels }, "mot")).toEqual({
      kind: "level",
      name: "Màn ba",
      to: "/play/khu/ba",
    });
  });

  it("is none after the last one, and for a level the zone does not list", () => {
    const levels = [level("mot", 1), level("hai", 2)];
    expect(nextLevel({ id: "khu", levels }, "hai")).toBeNull();
    expect(nextLevel({ id: "khu", levels }, "la")).toBeNull();
  });
});

describe("the zone after this one", () => {
  it("is the next open one of the list", () => {
    const zones = [zone("a"), zone("b", "coming_soon"), zone("c")];
    expect(nextZone(zones, "a")).toEqual({ kind: "zone", name: "Khu c", to: "/play/c" });
    expect(nextZone(zones, "c")).toBeNull();
    expect(nextZone(zones, "la")).toBeNull();
  });
});

describe("going on from each level of the game", () => {
  it("passes every open level and zone once, and stops at the last", async () => {
    siteWithSleepingApi();
    const { zones } = await readContent("/zones", ZoneListResponseSchema);
    const open = await Promise.all(
      zones
        .filter((item) => item.status === "open")
        .map((item) => readContent(`/zones/${item.id}`, ZoneSchema)),
    );
    for (const [at, item] of open.entries()) {
      const levels = item.levels
        .filter((entry) => entry.status === "open")
        .sort((a, b) => a.order - b.order);
      expect(levels.length, item.id).toBeGreaterThan(0);
      for (const [index, entry] of levels.entries()) {
        const after = levels[index + 1];
        const nextUp = open[at + 1];
        const wanted = after
          ? { kind: "level", name: after.title, to: `/play/${item.id}/${after.id}` }
          : nextUp
            ? { kind: "zone", name: nextUp.name, to: `/play/${nextUp.id}` }
            : null;
        expect(await findNextStep(item.id, entry.id), entry.id).toEqual(wanted);
      }
    }
  });

  it("is left out when the site's files cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await findNextStep("library", "grounded-citation")).toBeNull();
  });
});

function Probe({ levelId, wanted }: { levelId: string; wanted: boolean }) {
  const step = useNextStep("library", levelId, wanted);
  return step && <NextLink step={step} />;
}
const show = (levelId: string, wanted = true, at = "/play/library/x") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Probe levelId={levelId} wanted={wanted} />
    </MemoryRouter>,
  );

describe("the link that goes on", () => {
  it("names the next level, and keeps the projector on", async () => {
    siteWithSleepingApi();
    show("grounded-citation", true, "/play/library/grounded-citation?chieu=1");
    const link = await screen.findByRole("link", { name: "Sang màn kế: Lược dao chunk" });
    expect(link.getAttribute("href")).toBe("/play/library/chunk-tuning?chieu=1");
  });

  it("names the next zone after the last level of one", async () => {
    siteWithSleepingApi();
    show("library-intake");
    const link = await screen.findByRole("link", { name: "Sang khu kế: Tháp canh" });
    expect(link.getAttribute("href")).toBe("/play/watchtower");
  });

  it("asks for nothing until it is wanted", async () => {
    const asked = siteWithSleepingApi();
    const { rerender } = show("grounded-citation", false);
    expect(asked).toEqual([]);
    rerender(
      <MemoryRouter>
        <Probe levelId="grounded-citation" wanted />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.queryByRole("link")).not.toBeNull());
  });
});
