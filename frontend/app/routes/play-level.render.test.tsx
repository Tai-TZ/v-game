import { cleanup, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { LevelPageData } from "~/features/workbench/api";

import PlayLevel from "./play-level";

/** `/play/:zoneId/:levelId` as the route renders each thing its loader answers. */
const show = (loaderData: LevelPageData) =>
  renderLesson(
    createElement(PlayLevel, { loaderData } as unknown as Parameters<typeof PlayLevel>[0]),
  );

afterEach(cleanup);

describe("the level route for a simulation level", () => {
  const simulation: LevelPageData = {
    kind: "simulation",
    level: {
      id: "ops-rush-hour",
      zoneId: "operations",
      title: "Giờ cao điểm",
      brief: "Bảng đèn đỏ rực.",
      concepts: [],
    },
  };

  it("holds the title while the station's chunk loads, then opens the lazy ops page", async () => {
    const { container } = show(simulation);
    // The Suspense fallback first: the level's name and brief, never the workbench.
    expect(container.querySelector("[data-ops-placeholder]")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giờ cao điểm");
    expect(screen.getByText("Đang mở trạm…").getAttribute("role")).toBe("status");
    expect(container.querySelector("[style]")).toBeNull();
    // Then the page itself, from its own chunk.
    await waitFor(() => expect(container.querySelector("[data-ops-page]")).not.toBeNull());
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-ops-board]")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giờ cao điểm");
    expect(screen.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
      "/play/operations",
    );
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("leaves every other answer to the workbench's level page", () => {
    const { container } = show({ kind: "not-found", zoneId: "library" });
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-ops-page]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Không tìm thấy màn này");
  });
});
