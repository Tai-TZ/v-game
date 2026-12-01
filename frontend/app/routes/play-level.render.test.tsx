import { cleanup, screen } from "@testing-library/react";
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
  it("shows the station placeholder with the level's name, never the workbench", () => {
    const { container } = show({
      kind: "simulation",
      level: {
        id: "ops-rush-hour",
        zoneId: "operations",
        title: "Giờ cao điểm",
        brief: "Bảng đèn đỏ rực.",
        concepts: [],
      },
    });
    expect(container.querySelector("[data-ops-placeholder]")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giờ cao điểm");
    expect(screen.getByText("Đang mở trạm…").getAttribute("role")).toBe("status");
    expect(screen.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
      "/play/operations",
    );
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("leaves every other answer to the level page", () => {
    const { container } = show({ kind: "not-found", zoneId: "library" });
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Không tìm thấy màn này");
  });
});
