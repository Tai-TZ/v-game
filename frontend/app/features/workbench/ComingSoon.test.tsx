import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

import { LevelPage } from "./WorkbenchPage";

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

afterEach(cleanup);

const nothing = () => undefined;

describe("LevelPage for a level that is still coming", () => {
  it("shows its title, its line and the way back to the zone, not the not-found page", () => {
    const router = createMemoryRouter([
      {
        path: "*",
        element: (
          <LevelPage
            data={{
              kind: "coming-soon",
              zoneId: "watchtower",
              level: {
                id: "poisoned-documents",
                title: "Tài liệu độc",
                brief: "Tài liệu chứa lệnh ẩn.",
              },
            }}
            onRetry={nothing}
          />
        ),
      },
    ]);
    render(
      <ThemeProvider catalog={catalog}>
        <RouterProvider router={router} />
      </ThemeProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Tài liệu độc" })).toBeDefined();
    expect(screen.getByText("Sắp mở")).toBeDefined();
    expect(screen.getByText("Tài liệu chứa lệnh ẩn.")).toBeDefined();
    expect(screen.queryByText("Không tìm thấy màn này")).toBeNull();
    const back = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href") === "/play/watchtower");
    expect(back.length).toBeGreaterThan(0);
  });
});
