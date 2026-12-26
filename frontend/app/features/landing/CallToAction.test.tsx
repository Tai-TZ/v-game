import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ZoneContentSchema } from "~/features/zones/schema";

import { CallToAction } from "./CallToAction";

const { zones } = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ),
);

/** The first level of the content that a visitor can play, and its zone. */
const first = zones
  .filter((zone) => zone.status === "open")
  .flatMap((zone) =>
    zone.levels.filter((level) => level.status === "open").map((level) => ({ zone, level })),
  )[0];

beforeEach(() => {
  const router = createMemoryRouter([{ path: "*", element: <CallToAction /> }]);
  render(<RouterProvider router={router} />);
});
afterEach(cleanup);

describe("CallToAction", () => {
  // The section gets no zones data, so its path is held to the content here.
  it("opens the first open level, in the zone its heading names", () => {
    const link = screen.getByRole("link", { name: "Vào màn đầu tiên" });
    expect(link.getAttribute("href")).toBe(`/play/${first?.zone.id}/${first?.level.id}`);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      `${first?.zone.name} đang mở`,
    );
  });

  it("keeps a way into the campus", () => {
    const link = screen.getByRole("link", { name: "Vào khuôn viên" });
    expect(link.getAttribute("href")).toBe("/play");
  });
});
