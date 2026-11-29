import { readFileSync } from "node:fs";
import path from "node:path";

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { recordVisit } from "~/features/progress/visit";
import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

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

/** The top bar as /play wires it: a row of the list talks through the store. */
function show() {
  const router = createMemoryRouter([
    {
      path: "*",
      element: (
        <HubTopBar
          zones={undefined}
          onTalk={(who) => hubStore.getState().talkTo(who)}
          onRetry={() => undefined}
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
  it("offers a way back to the level last opened, and nothing before one was", () => {
    show();
    expect(screen.queryByRole("link", { name: "Tiếp tục màn đang làm" })).toBeNull();
    cleanup();
    recordVisit("library", "chunk-tuning");
    show();
    expect(screen.getByRole("link", { name: "Tiếp tục màn đang làm" }).getAttribute("href")).toBe(
      "/play/library/chunk-tuning",
    );
  });

  it("opens the review notebook from the zone list", () => {
    show();
    openList();
    expect(
      within(list()).getByRole("link", { name: "Mở sổ ôn", hidden: true }).getAttribute("href"),
    ).toBe("/play/so-on");
  });
});
