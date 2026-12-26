import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { createMemoryRouter, RouterProvider, StaticRouter } from "react-router";
import * as v from "valibot";
import { afterEach, describe, expect, it } from "vitest";

import { recordStars } from "~/features/progress/progress";
import { recordVisit } from "~/features/progress/visit";
import { ZoneContentSchema } from "~/features/zones/schema";

import { ContinueLink } from "./ContinueLink";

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

  it("goes on to the next level once the one last opened has all three stars", () => {
    recordVisit("library", "grounded-citation");
    recordStars("library", "grounded-citation", 2);
    show();
    expect(screen.getByRole("link").textContent).toBe("Tiếp tục: Thôi bịa điều luật");
    cleanup();
    recordStars("library", "grounded-citation", 3);
    show();
    const link = screen.getByRole("link", { name: "Vào màn kế: Lược dao chunk" });
    expect(link.getAttribute("href")).toBe("/play/library/chunk-tuning");
  });

  it("goes on to the next zone once every level of this one has its stars", () => {
    const [library, ...rest] = zones;
    const next = rest.find((zone) => zone.status === "open");
    expect(library?.id).toBe("library");
    for (const { id } of library?.levels ?? []) recordStars("library", id, 3);
    recordVisit("library", "library-intake");
    show();
    const link = screen.getByRole("link", { name: `Sang khu kế: ${next?.name ?? ""}` });
    expect(link.getAttribute("href")).toBe(`/play/${next?.id ?? ""}`);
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

  it("offers nothing for a level that has gone, or is coming soon now", () => {
    recordVisit("library", "old-level");
    show();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    recordVisit("watchtower", "turncoat-agent");
    show();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
