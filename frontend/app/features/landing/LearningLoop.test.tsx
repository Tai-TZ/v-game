import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { NOTEBOOK_COPY } from "~/features/progress/NotebookPage";
import { COMPARE_VI } from "~/features/workbench/copy";

import { LearningLoop } from "./LearningLoop";

beforeEach(() => {
  const router = createMemoryRouter([{ path: "*", element: <LearningLoop /> }]);
  render(<RouterProvider router={router} />);
});
afterEach(cleanup);

// The copy names features by the words they carry in the game. Importing those words into the
// landing page would ship the workbench's copy with it, so they are held together here.
describe("LearningLoop", () => {
  it("ends the loop at the comparison of two runs, under the title the workbench gives it", () => {
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(4);
    expect(steps[3]?.textContent).toContain(`“${COMPARE_VI.heading}”`);
  });

  // A learner's pool of AI calls is small (4 a day on the live site, one try of the samples), so
  // the free reruns of the simulations must not read as a promise about the agent levels.
  it("names the daily limit on AI calls where it promises unlimited reruns", () => {
    const promise = screen.getByText(/bao nhiêu lần cũng được/);
    expect(promise.textContent).toContain("Các màn lắp agent có giới hạn lời gọi AI mỗi ngày.");
  });

  it("says where the notebook keeps its data and leads there", () => {
    expect(
      screen.getByText(new RegExp(`^${NOTEBOOK_COPY.title} giữ .* trên trình duyệt này\\.$`)),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mở sổ ôn" }).getAttribute("href")).toBe("/play/so-on");
  });
});
