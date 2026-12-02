import { cleanup, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { LevelPageData } from "~/features/workbench/api";

import PlayLevel from "./play-level";

// The control room's chunk never arrives: offline, or a stale hash after a deploy.
vi.mock("~/features/ops/control/ControlRoomPage", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

afterEach(cleanup);

describe("the level route when the control room's chunk fails to load", () => {
  it("keeps the level's placeholder and offers Tải lại trang", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const loaderData: LevelPageData = {
      kind: "simulation",
      level: {
        id: "ops-control-room",
        zoneId: "operations",
        title: "Phòng điều khiển",
        brief: "14 ngày số liệu.",
        concepts: [],
      },
    };
    const { container } = renderLesson(
      createElement(PlayLevel, { loaderData } as unknown as Parameters<typeof PlayLevel>[0]),
      "/",
    );
    await waitFor(() =>
      expect(container.querySelector('[data-ops-placeholder="failed"]')).not.toBeNull(),
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Phòng điều khiển");
    expect(screen.getByRole("button", { name: "Tải lại trang" })).toBeTruthy();
    expect(container.querySelector("[data-ops-control-page]")).toBeNull();
    expect(quiet).toHaveBeenCalled();
  });
});
