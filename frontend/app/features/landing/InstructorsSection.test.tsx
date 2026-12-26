import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PROJECTOR_PARAM, PROJECTOR_SHARE } from "~/features/projector/projector";
import { PROJECTOR_VI, RECORDED_VI } from "~/features/workbench/copy";

import { FIRST_LEVEL } from "./firstLevel";
import { InstructorsSection } from "./InstructorsSection";

const REPO = "https://github.com/Tai-TZ/v-game/blob/main/";

let text = "";
beforeEach(() => {
  const router = createMemoryRouter([{ path: "*", element: <InstructorsSection /> }]);
  text = render(<RouterProvider router={router} />).container.textContent;
});
afterEach(cleanup);

describe("InstructorsSection", () => {
  it("tells how to turn projector mode on, and opens the first level in it", () => {
    expect(text).toContain(`?${PROJECTOR_PARAM}=1`);
    // A ceiling, not a fund kept aside: the calls come out of the server's one daily cap.
    expect(text).toContain(`tối đa ${PROJECTOR_SHARE} lời gọi AI mỗi ngày`);
    expect(
      screen.getByRole("link", { name: "Mở màn đầu tiên trên máy chiếu" }).getAttribute("href"),
    ).toBe(`${FIRST_LEVEL}?${PROJECTOR_PARAM}=1`);
  });

  it("names the buttons a teacher will look for as the workbench writes them", () => {
    expect(text).toContain(`“${PROJECTOR_VI.reveal}”`);
    expect(text).toContain(`“${RECORDED_VI.open}”`);
  });

  it("links to a lesson plan that exists and is what the copy says it is", () => {
    const href = screen.getByRole("link", { name: /^Đọc giáo án/ }).getAttribute("href") ?? "";
    expect(href.startsWith(REPO)).toBe(true);
    const plan = readFileSync(path.resolve(process.cwd(), "..", href.slice(REPO.length)), "utf8");
    const title = /^# (.*)$/m.exec(plan)?.[1] ?? "";
    expect(title).toContain("Giáo án 45 phút");
    expect(title).toContain("Thôi bịa điều luật");
    expect(text).toContain("Giáo án 45 phút cho màn Thôi bịa điều luật");
  });
});
