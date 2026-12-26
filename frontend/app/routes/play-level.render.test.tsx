import { cleanup, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import { SIM_ROUTES } from "~/features/ops/sim-routes";
import { readVisit } from "~/features/progress/visit";
import type { LevelPageData } from "~/features/workbench/api";

import PlayLevel from "./play-level";

/** `/play/:zoneId/:levelId` as the route renders each thing its loader answers. */
const show = (loaderData: LevelPageData, entry = "/") =>
  renderLesson(
    createElement(PlayLevel, { loaderData } as unknown as Parameters<typeof PlayLevel>[0]),
    entry,
  );

beforeEach(() => window.localStorage.clear());

afterEach(cleanup);

describe("the level route for a simulation level", () => {
  /** Something only that level's page draws: the page's own hook just repeats the level's id. */
  const OWN: Readonly<Record<string, string>> = {
    "library-intake": "[data-intake-station]",
    "history-compaction": "[data-hc-summary]",
    "context-packing": "[data-cp-summary]",
    "model-routing": "[data-mr-rails]",
    "ops-rush-hour": "[data-ops-board]",
    "ops-control-room": "[data-cr-rules]",
  };
  const LEVELS = Object.entries(SIM_ROUTES).map(([id, route]) => ({ id, ...route }));
  const simulation = (level: { id: string; zoneId: string; title: string }): LevelPageData => ({
    kind: "simulation",
    level: { ...level, brief: "Một câu.", concepts: [] },
  });

  it.each(LEVELS)(
    "holds “$title” while its chunk loads, then opens its own page",
    async (level) => {
      const { id, zoneId, title } = level;
      const { container } = show(simulation(level));
      const width = () => container.querySelector("main")?.className.match(/max-w-\w+/)?.[0];
      // The Suspense fallback first: the level's name and brief, never the workbench.
      expect(container.querySelector("[data-ops-placeholder]")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
      expect(screen.getByText("Một câu.")).toBeDefined();
      expect(screen.getByText("Đang mở màn…").getAttribute("role")).toBe("status");
      expect(container.querySelector("[style]")).toBeNull();
      // The page's own width, so nothing jumps when the page replaces it.
      expect(width()).toBe("max-w-6xl");

      // Then the page itself, from its own chunk, and no other level's.
      await waitFor(
        () => expect(container.querySelector(`[data-sim-page="${id}"]`)).not.toBeNull(),
        {
          timeout: 5_000,
        },
      );
      const drawn = Object.keys(OWN).filter((key) => container.querySelector(OWN[key] ?? ""));
      expect(drawn).toEqual([id]);
      expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
      expect(width()).toBe("max-w-6xl");
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
      expect(screen.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
        `/play/${zoneId}`,
      );
      expect(container.querySelector("[style]")).toBeNull();
      // The place Tiếp tục points to.
      expect(readVisit()).toMatchObject({ zone: zoneId, level: id });
    },
  );

  it.each(LEVELS)("records no visit to “$title” on the projector", async (level) => {
    const { container } = show(simulation(level), "/?chieu=1");
    await waitFor(() => expect(container.querySelector("[data-sim-page]")).not.toBeNull(), {
      timeout: 5_000,
    });
    expect(readVisit()).toBeNull();
  });

  it("leaves every other answer to the workbench's level page", () => {
    const { container } = show({ kind: "not-found", zoneId: "library" });
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-sim-page]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Không tìm thấy màn này");
  });
});
