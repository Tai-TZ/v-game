import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HydrateFallback } from "../root";

afterEach(cleanup);

describe("HydrateFallback", () => {
  it("says it is loading in a status region", () => {
    render(<HydrateFallback />);

    expect(screen.getByRole("status").textContent).toBe("Đang tải V-Game…");
  });

  it("draws a decorative maquette in theme fills, with no style attribute", () => {
    const { container } = render(<HydrateFallback />);
    const maquette = container.querySelector("[data-loading-maquette]");

    expect(maquette?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
    // It hovers while loading, and only for a reader who accepts motion (art §7).
    expect(maquette?.classList).toContain("motion-safe:animate-hover");
    expect(
      maquette?.querySelectorAll("polygon.fill-highlight, polygon.fill-accent, polygon.fill-brand")
        .length,
    ).toBeGreaterThanOrEqual(3);
  });
});
