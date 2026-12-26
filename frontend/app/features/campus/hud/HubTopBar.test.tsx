import { readFileSync } from "node:fs";
import path from "node:path";

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { recordStars } from "~/features/progress/progress";
import { recordVisit } from "~/features/progress/visit";
import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";
import type { ZoneListResult } from "~/features/zones/api";
import type { ZoneSummary } from "~/features/zones/schema";

import { BACK_SPOT, NPCS, routeTo, SPAWN, SPAWN_HEADING, SPEAKERS, talkSpot } from "../layout";
import { hubStore } from "../store";
import { HubTopBar } from "./HubTopBar";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));
const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};
const names = Object.fromEntries(
  NPCS.map(({ id }) => [id, catalog.manifests[catalog.defaultId]?.campus.npcs[id].name]),
);

const summary = (id: ZoneSummary["id"], status: ZoneSummary["status"]): ZoneSummary => ({
  id,
  name: id,
  summary: "",
  concepts: [],
  location: id as ZoneSummary["location"],
  status,
  level_count: 3,
});
const OPEN_LIBRARY: ZoneListResult = {
  ok: true,
  zones: [summary("library", "open"), summary("market", "coming_soon")],
};

/** The top bar as /play wires it: a row of the list talks through the store. */
function show(zones?: ZoneListResult, night: string | null = null) {
  const router = createMemoryRouter([
    {
      path: "*",
      element: (
        <HubTopBar
          zones={zones}
          onTalk={(who) => hubStore.getState().talkTo(who)}
          onRetry={() => undefined}
          night={night}
        />
      ),
    },
  ]);
  render(
    <ThemeProvider catalog={catalog}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
}

const list = () => {
  const panel = document.getElementById("hub-zone-list");
  if (!panel) throw new Error("No zone list.");
  return panel;
};
const openList = () => fireEvent.click(screen.getByRole("button", { name: "Các khu" }));
const row = (name: string) => within(list()).getByRole("button", { name, hidden: true });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  hubStore.getState().closeDialog();
  hubStore.setState({ met: {} });
  hubStore.getState().placePlayer(SPAWN, SPAWN_HEADING);
});

describe("the zone list's rows for people", () => {
  it("has a row for the librarian and for every NPC, and each opens its own dialog", () => {
    show();
    openList();
    const who = SPEAKERS.map((s) => s.id);
    expect(who).toHaveLength(NPCS.length + 1);
    for (const id of who) {
      const label = id === "lan" ? "Nói chuyện với cô Lan" : `Nói chuyện với ${names[id]}`;
      fireEvent.click(row(label));
      expect(hubStore.getState().dialog, id).toEqual({ who: id, lines: "first" });
      expect(hubStore.getState().motion.position, id).toEqual(talkSpot(id));
      act(() => hubStore.getState().closeDialog());
    }
  });
});

describe("the zone list's way to the back of campus", () => {
  it("walks the player from the front to the back point", () => {
    show();
    openList();
    fireEvent.click(row("Đi tới khuôn viên phía sau"));
    const { motion } = hubStore.getState();
    expect([motion.target, ...motion.route]).toEqual(routeTo(SPAWN, BACK_SPOT));
    expect(motion.route.at(-1)).toEqual(BACK_SPOT);
  });

  it("offers the way back, to the spawn, once a talk from the open list put the player behind", () => {
    show();
    openList();
    const examiner = names.examiner ?? "";
    fireEvent.click(row(`Nói chuyện với ${examiner}`));
    act(() => hubStore.getState().closeDialog());
    // The list stayed open while the talk moved the player to the back.
    expect(within(list()).queryByRole("button", { name: "Đi tới khuôn viên phía sau" })).toBeNull();
    fireEvent.click(row("Về mặt trước"));
    const { motion } = hubStore.getState();
    expect(motion.route.at(-1) ?? motion.target).toEqual(SPAWN);
  });
});

describe("where was I", () => {
  const chip = () => screen.queryByRole("link", { name: "Tiếp tục màn đang làm" });

  it("offers a way back to the level last opened, and nothing before one was", () => {
    show(OPEN_LIBRARY);
    expect(chip()).toBeNull();
    cleanup();
    recordVisit("library", "chunk-tuning");
    show(OPEN_LIBRARY);
    expect(chip()?.getAttribute("href")).toBe("/play/library/chunk-tuning");
  });

  it("offers it only when the zone is one of the open zones the hub has", () => {
    recordVisit("library", "chunk-tuning");
    // While the list loads, or when it failed, there is nothing to check the record against.
    show(undefined);
    expect(chip()).toBeNull();
    cleanup();
    show({ ok: false });
    expect(chip()).toBeNull();
    cleanup();
    // A zone that is coming soon now, or that is not in the list at all.
    show({ ok: true, zones: [summary("library", "coming_soon")] });
    expect(chip()).toBeNull();
    cleanup();
    show({ ok: true, zones: [summary("market", "open")] });
    expect(chip()).toBeNull();
    cleanup();
    show(OPEN_LIBRARY);
    expect(chip()).not.toBeNull();
  });

  it("does not call a level with all three stars 'đang làm': the way is to the zone's list", () => {
    recordVisit("library", "chunk-tuning");
    recordStars("library", "chunk-tuning", 2);
    show(OPEN_LIBRARY);
    expect(chip()).not.toBeNull();
    cleanup();
    recordStars("library", "chunk-tuning", 3);
    show(OPEN_LIBRARY);
    expect(chip()).toBeNull();
    const next = screen.getByRole("link", { name: "Chọn màn kế" });
    expect(next.getAttribute("href")).toBe("/play/library");
  });

  it("tells a newcomer where to start, and opens the librarian's talk", () => {
    show(OPEN_LIBRARY);
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu: gặp cô Lan" }));
    expect(hubStore.getState().dialog).toEqual({ who: "lan", lines: "first" });
    cleanup();
    // The talk needs no zone list: it says so itself when the list has failed.
    show({ ok: false });
    expect(screen.queryByRole("button", { name: "Bắt đầu: gặp cô Lan" })).not.toBeNull();
    cleanup();
    recordVisit("library", "chunk-tuning");
    for (const zones of [undefined, OPEN_LIBRARY]) {
      show(zones);
      expect(screen.queryByRole("button", { name: "Bắt đầu: gặp cô Lan" })).toBeNull();
      cleanup();
    }
  });

  it("opens the review notebook from the zone list", () => {
    show();
    openList();
    expect(
      within(list()).getByRole("link", { name: "Mở sổ ôn", hidden: true }).getAttribute("href"),
    ).toBe("/play/so-on");
  });
});

describe("the watchtower's last night", () => {
  const zones: ZoneListResult = {
    ok: true,
    zones: [summary("library", "open"), summary("watchtower", "open")],
  };
  const lines = () => [...list().querySelectorAll("[data-last-night]")].map((p) => p.textContent);

  it("says the line on the open watchtower's card, and on no other", () => {
    show(zones, "Đêm qua: 2 đòn lọt");
    expect(lines()).toEqual(["Đêm qua: 2 đòn lọt"]);
    const card = list().querySelector("[data-last-night]")?.closest("article");
    expect(card?.textContent).toContain("watchtower");
  });

  it("says nothing without a line, or while the watchtower is not open", () => {
    show(zones, null);
    expect(lines()).toEqual([]);
    cleanup();
    show(
      { ok: true, zones: [summary("library", "open"), summary("watchtower", "coming_soon")] },
      "Đêm qua: giữ vững",
    );
    expect(lines()).toEqual([]);
  });
});

describe("zones beyond the campus buildings", () => {
  const enter = (name: string) =>
    within(list()).queryByRole("link", { name: `Vào ${name}`, hidden: true });

  it("lists the operations zone, which has no building, with its way in", () => {
    show({ ok: true, zones: [summary("library", "open"), summary("operations", "open")] });
    expect(enter("operations")?.getAttribute("href")).toBe("/play/operations");
  });

  // Review focus 3: a newer API names a location this build does not know (parsed to null).
  it("keeps the list, and the zone in it, when a zone's location is unknown", () => {
    show({
      ok: true,
      zones: [summary("library", "open"), { ...summary("moon", "open"), location: null }],
    });
    expect(enter("library")?.getAttribute("href")).toBe("/play/library");
    expect(enter("moon")?.getAttribute("href")).toBe("/play/moon");
  });
});
