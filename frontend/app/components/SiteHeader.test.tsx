import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SiteHeader } from "./SiteHeader";

// The toggle needs a theme catalog and is not what these lines are about.
vi.mock("~/features/theme/ThemeToggle", () => ({ ThemeToggle: () => null }));

afterEach(cleanup);

describe("SiteHeader", () => {
  it("keeps the wordmark and the way in on one line each on a narrow phone", () => {
    render(
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>,
    );

    for (const name of ["V-Game", "Vào khuôn viên"]) {
      expect(screen.getByRole("link", { name }).classList, name).toContain("whitespace-nowrap");
    }
  });

  it("leaves the way in out of the header on a phone, where the hero has it", () => {
    render(
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>,
    );

    // A plain `hidden` loses to the button's own `inline-flex`; only the variant wins.
    const names = screen.getByRole("link", { name: "Vào khuôn viên" }).classList;
    expect(names).toContain("max-sm:hidden");
  });
});
