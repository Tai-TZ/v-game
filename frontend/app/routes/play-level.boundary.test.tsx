import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderLesson } from "~/features/micro/test-render";
import type { LevelPageData } from "~/features/workbench/api";

import PlayLevel from "./play-level";

// The station's chunk never arrives: offline, or a stale hash after a deploy.
vi.mock("~/features/ops/OpsLevelPage", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

afterEach(cleanup);

describe("the level route when the station's chunk fails to load", () => {
  it("keeps the level's placeholder and offers Tải lại trang", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const loaderData: LevelPageData = {
      kind: "simulation",
      level: {
        id: "ops-rush-hour",
        zoneId: "operations",
        title: "Giờ cao điểm",
        brief: "Bảng đèn đỏ rực.",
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
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Giờ cao điểm");
    expect(screen.getByRole("alert").textContent).toContain("Trạm chưa mở được");
    expect(container.querySelector("[data-ops-page]")).toBeNull();
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    fireEvent.click(screen.getByRole("button", { name: "Tải lại trang" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(quiet).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
