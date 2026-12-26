import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { advanceScene, sceneLoad, STAGE } from "./sceneLoad";
import { ViewControls } from "./ViewControls";

const fresh = sceneLoad.getState();

afterEach(() => {
  cleanup();
  sceneLoad.setState(fresh, true);
});

it("shows the view buttons only once the first frame is up, never over the loader", () => {
  sceneLoad.setState({ stage: STAGE.build });
  render(<ViewControls />);
  expect(screen.queryByRole("group", { name: "Góc nhìn" })).toBeNull();

  act(() => advanceScene(STAGE.done));
  expect(screen.getByRole("group", { name: "Góc nhìn" })).toBeTruthy();
});

it("writes each icon button's own name on it, with the key that does the same", () => {
  sceneLoad.setState({ stage: STAGE.done });
  render(<ViewControls />);
  const tips = screen.getAllByRole("button").map((button) => {
    const name = button.getAttribute("aria-label") ?? "";
    const tip = button.querySelector("[data-tip]")?.textContent ?? "";
    expect(tip.startsWith(name), tip).toBe(true);
    // The key is said to a screen reader too, which does not read the tip.
    return [tip.slice(name.length), button.getAttribute("aria-keyshortcuts")];
  });
  expect(tips).toEqual([
    [" · phím ,", ","],
    ["", null],
    [" · phím .", "."],
  ]);
});
