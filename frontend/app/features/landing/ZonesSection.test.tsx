import { cleanup, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import type { Level, Zone } from "~/features/zones/schema";

import { ZonesSection } from "./ZonesSection";

const level = (title: string, over: Partial<Level> = {}): Level => ({
  id: title.toLowerCase(),
  order: 1,
  title,
  brief: "",
  concepts: [],
  kind: "standard",
  status: "open",
  ...over,
});

const zone = (name: string, levels: Level[], over: Partial<Zone> = {}): Zone => ({
  id: name.toLowerCase(),
  name,
  summary: "",
  concepts: [],
  location: "library",
  status: "open",
  levels,
  ...over,
});

// Counts the real content does not have, so a number typed into the copy cannot pass:
// 3 zones, 4 levels a visitor can play, 2 they cannot.
const ZONES: readonly Zone[] = [
  zone("Alpha", [
    level("Mot"),
    level("Hai", { status: "coming_soon" }),
    level("Ba", { kind: "incident" }),
  ]),
  zone("Beta", [level("Bon"), level("Nam")]),
  // Its level says "open", but nobody can get into the zone.
  zone("Gamma", [level("Sau")], { status: "coming_soon" }),
];

const show = (zones: readonly Zone[]) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "*", element: <ZonesSection zones={zones} /> }])}
    />,
  );

const row = (title: string) => {
  const item = screen.getByText(title).closest("li");
  if (!item) throw new Error(`no row for ${title}`);
  return item;
};

/** The heading as it reads: its counts are held to their nouns by no-break spaces. */
const heading = () =>
  screen.getByRole("heading", { level: 2 }).textContent.replaceAll("\u00a0", " ");

afterEach(cleanup);

describe("ZonesSection", () => {
  it("counts the zones and the levels open now from the content", () => {
    show(ZONES);
    expect(heading()).toBe("3 khu học, 4 màn đang mở");
    expect(screen.getByText(/2 màn ghi “Sắp mở” thì chưa chơi được\./)).toBeTruthy();
  });

  it("says “Sắp mở” in words beside every level that cannot be played, and only there", () => {
    show(ZONES);
    const marked = ["Mot", "Hai", "Ba", "Bon", "Nam", "Sau"].filter((title) =>
      within(row(title)).queryByText("Sắp mở"),
    );
    expect(marked).toEqual(["Hai", "Sau"]);
  });

  it("opens a level from its name, and leaves one that cannot be played as text", () => {
    show(ZONES);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mot", "/play/alpha/mot"],
      ["Ba", "/play/alpha/ba"],
      ["Bon", "/play/beta/bon"],
      ["Nam", "/play/beta/nam"],
    ]);
  });

  it("does not speak of levels to come once every one is open", () => {
    show([zone("Beta", [level("Bon"), level("Nam")])]);
    expect(heading()).toBe("1 khu học, 2 màn đang mở");
    expect(screen.queryByText(/Sắp mở/)).toBeNull();
  });
});
