import { cleanup, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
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
    // The page's own width, so nothing jumps when the page replaces it.
    const width = () => container.querySelector("main")?.className.match(/max-w-\w+/)?.[0];
    expect(width()).toBe("max-w-6xl");
    // Then the page itself, from its own chunk.
    await waitFor(() => expect(container.querySelector("[data-ops-page]")).not.toBeNull());
    expect(width()).toBe("max-w-6xl");
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-ops-board]")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giờ cao điểm");
    expect(screen.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
      "/play/operations",
    );
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("records the visit, so Tiếp tục can point here, but never on the projector", async () => {
    const { container, unmount } = show(simulation, "/?chieu=1");
    await waitFor(() => expect(container.querySelector("[data-ops-page]")).not.toBeNull());
    expect(readVisit()).toBeNull();
    unmount();
    const again = show(simulation);
    await waitFor(() => expect(again.container.querySelector("[data-ops-page]")).not.toBeNull());
    expect(readVisit()).toMatchObject({ zone: "operations", level: "ops-rush-hour" });
  });

  it("opens the control room's own lazy page for ops-control-room, and rush hour's for the other", async () => {
    const control: LevelPageData = {
      kind: "simulation",
      level: {
        id: "ops-control-room",
        zoneId: "operations",
        title: "Phòng điều khiển",
        brief: "14 ngày số liệu.",
        concepts: [],
      },
    };
    const first = show(control);
    // The same placeholder first (the level's name, the page's own width), then its page.
    expect(first.container.querySelector("[data-ops-placeholder]")).not.toBeNull();
    await waitFor(() =>
      expect(first.container.querySelector("[data-ops-control-page]")).not.toBeNull(),
    );
    expect(first.container.querySelector("[data-ops-page]")).toBeNull();
    expect(first.container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Phòng điều khiển");
    expect(first.container.querySelector("main")?.className).toContain("max-w-6xl");
    expect(first.container.querySelector("[style]")).toBeNull();
    first.unmount();

    const rush = show(simulation);
    await waitFor(() => expect(rush.container.querySelector("[data-ops-page]")).not.toBeNull());
    expect(rush.container.querySelector("[data-ops-control-page]")).toBeNull();
  });

  it("records a visit to the control room too, and none on the projector", async () => {
    const control: LevelPageData = {
      kind: "simulation",
      level: {
        id: "ops-control-room",
        zoneId: "operations",
        title: "Phòng điều khiển",
        brief: "14 ngày số liệu.",
        concepts: [],
      },
    };
    const quiet = show(control, "/?chieu=1");
    await waitFor(() =>
      expect(quiet.container.querySelector("[data-ops-control-page]")).not.toBeNull(),
    );
    expect(readVisit()).toBeNull();
    quiet.unmount();
    const again = show(control);
    await waitFor(() =>
      expect(again.container.querySelector("[data-ops-control-page]")).not.toBeNull(),
    );
    expect(readVisit()).toMatchObject({ zone: "operations", level: "ops-control-room" });
  });

  it("opens Cổng nạp liệu's own lazy page in the Library, behind the same placeholder", async () => {
    const intake: LevelPageData = {
      kind: "simulation",
      level: {
        id: "library-intake",
        zoneId: "library",
        title: "Cổng nạp liệu",
        brief: "30 thông báo.",
        concepts: [],
      },
    };
    const { container } = show(intake);
    expect(container.querySelector("[data-ops-placeholder]")).not.toBeNull();
    await waitFor(() => expect(container.querySelector("[data-intake-page]")).not.toBeNull());
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-ops-page]")).toBeNull();
    expect(container.querySelector("[data-ops-control-page]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Cổng nạp liệu");
    expect(screen.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
      "/play/library",
    );
    // The conveyor and the probe, which reads the cosine table from the page's own chunk.
    expect(container.querySelectorAll("[data-intake-station]")).toHaveLength(7);
    expect(container.querySelector("[data-intake-probe-button]")).not.toBeNull();
    expect(container.querySelector("main")?.className).toContain("max-w-6xl");
    expect(container.querySelector("[style]")).toBeNull();
    expect(readVisit()).toMatchObject({ zone: "library", level: "library-intake" });
  });

  it("records no visit to Cổng nạp liệu on the projector", async () => {
    const intake: LevelPageData = {
      kind: "simulation",
      level: {
        id: "library-intake",
        zoneId: "library",
        title: "Cổng nạp liệu",
        brief: "30 thông báo.",
        concepts: [],
      },
    };
    const { container } = show(intake, "/?chieu=1");
    await waitFor(() => expect(container.querySelector("[data-intake-page]")).not.toBeNull());
    expect(readVisit()).toBeNull();
  });

  it("leaves every other answer to the workbench's level page", () => {
    const { container } = show({ kind: "not-found", zoneId: "library" });
    expect(container.querySelector("[data-ops-placeholder]")).toBeNull();
    expect(container.querySelector("[data-ops-page]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Không tìm thấy màn này");
  });
});
