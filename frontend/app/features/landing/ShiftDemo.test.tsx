import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ShiftDemo } from "./ShiftDemo";

afterEach(cleanup);

describe("ShiftDemo", () => {
  // jsdom has no layout: e2e/landing.spec.ts measures the box at 375 px. From lg the grid row
  // stretches it to the height of the question card, so it needs no height of its own there.
  it("reserves no height for a result that is not there yet", () => {
    const { container } = render(<ShiftDemo />);
    const box = container.querySelector("[aria-live]");
    expect(box?.textContent).toBe("Kết quả chạy sẽ hiện ở đây.");
    expect(box?.className ?? "").not.toMatch(/min-h-/);
  });
});
