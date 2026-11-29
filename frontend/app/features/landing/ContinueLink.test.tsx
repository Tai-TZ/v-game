import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { createMemoryRouter, RouterProvider, StaticRouter } from "react-router";
import * as v from "valibot";
import { afterEach, describe, expect, it } from "vitest";

import { recordVisit } from "~/features/progress/visit";
import { ZoneContentSchema } from "~/features/zones/schema";

import { ContinueLink, visitedLevel } from "./ContinueLink";

const zones = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ),
).zones;

function show() {
  const router = createMemoryRouter([{ path: "*", element: <ContinueLink zones={zones} /> }]);
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("ContinueLink", () => {
  it("offers the level last opened by its title, once the page is mounted", () => {
    recordVisit("library", "chunk-tuning");
    show();
    const link = screen.getByRole("link", { name: "Tiếp tục: Lược dao chunk" });
    expect(link.getAttribute("href")).toBe("/play/library/chunk-tuning");
  });

  it("offers nothing to a visitor with no visit", () => {
    show();
    expect(screen.queryByRole("link")).toBeNull();
  });

  // The page is pre-rendered: the markup the server produced must not depend on this browser.
  it("renders nothing into the pre-rendered markup, whatever this browser kept", () => {
    recordVisit("library", "chunk-tuning");
    const html = renderToString(
      <StaticRouter location="/">
        <ContinueLink zones={zones} />
      </StaticRouter>,
    );
    expect(html).toBe("");
  });

  it("finds only an open level of an open zone", () => {
    expect(visitedLevel(zones, { zone: "library", level: "chunk-tuning", at: 1 })?.title).toBe(
      "Lược dao chunk",
    );
    // Gone from the content, still coming, or in a zone not open yet: no button to nowhere.
    expect(visitedLevel(zones, { zone: "library", level: "old-level", at: 1 })).toBeNull();
    expect(visitedLevel(zones, { zone: "watchtower", level: "turncoat-agent", at: 1 })).toBeNull();
    expect(visitedLevel(zones, { zone: "market", level: "model-routing", at: 1 })).toBeNull();
    expect(visitedLevel(zones, null)).toBeNull();
  });
});
