import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordStars } from "~/features/progress/progress";

import { starterBench } from "./bench";
import { FirstStep } from "./FirstStep";
import { RECORDED_VI } from "./copy";
import { readText, testEnv } from "./test-fixtures";
import { WorkbenchPage } from "./WorkbenchPage";

const env = testEnv("grounded-citation");
const FAULT = "Xem máy đang sai ở đâu";
const RESULTS = "Kết quả ca tối nay";

const scrolled = vi.fn();
let logs: number;
/** Whether the site has the level's recorded run to give. */
let online: boolean;
beforeEach(() => {
  window.localStorage.clear();
  logs = 0;
  online = true;
  Element.prototype.scrollIntoView = scrolled;
  scrolled.mockClear();
  vi.stubGlobal("fetch", (url: string) => {
    const file = url.startsWith("/runs/") || url.startsWith("/content/");
    if (url.startsWith("/runs/")) logs += 1;
    return Promise.resolve(
      file && online
        ? new Response(readText("public", ...url.split("/").filter(Boolean)))
        : new Response("", { status: 503 }),
    );
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(entry = "/play/library/grounded-citation") {
  const starter = starterBench(env);
  if (!starter) throw new Error("the starter is not drawable");
  render(
    <MemoryRouter initialEntries={[entry]}>
      <WorkbenchPage env={env} starter={starter} back="/play/library" />
    </MemoryRouter>,
  );
}
const row = () => {
  const node = document.querySelector<HTMLElement>("[data-first-step]");
  if (!node) throw new Error("no first step");
  return node;
};
const fault = () => within(row()).getByRole("button", { name: FAULT });

describe("the one thing to press at the head of a level", () => {
  it("shows a newcomer where the machine goes wrong, on the recorded run", async () => {
    open();
    expect(row().textContent).toContain("0 lời gọi AI");
    fireEvent.click(fault());
    const heading = await screen.findByRole("heading", { name: RESULTS });
    expect(document.querySelector("[data-recorded-notice]")).not.toBeNull();
    // The result is what the reader is after: its heading at the top of the screen.
    expect(document.activeElement).toBe(heading);
    expect(scrolled.mock.contexts.at(-1)).toBe(heading);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
  });

  it("leads back to the result on the page rather than play the log again", async () => {
    open();
    fireEvent.click(fault());
    const heading = await screen.findByRole("heading", { name: RESULTS });
    act(() => fault().focus());
    fireEvent.click(fault());
    expect(document.activeElement).toBe(heading);
    expect(logs).toBe(1);
  });

  it("says when the log cannot be had, and asks again at the next press", async () => {
    online = false;
    open();
    fireEvent.click(fault());
    await waitFor(() => expect(row().textContent).toContain(RECORDED_VI.failed));
    const spoken = [...document.querySelectorAll("[aria-live]")].map((el) => el.textContent);
    expect(spoken).toContain(RECORDED_VI.failed);
    online = true;
    fireEvent.click(fault());
    expect(await screen.findByRole("heading", { name: RESULTS })).toBeDefined();
    expect(logs).toBe(2);
  });

  it("is the way on, and how far the player got, once the level has a star", async () => {
    recordStars("library", "grounded-citation", 2);
    open();
    const link = await within(row()).findByRole("link", { name: "Sang màn kế: Lược dao chunk" });
    expect(link.getAttribute("href")).toBe("/play/library/chunk-tuning");
    expect(row().textContent).toContain("Bạn đã có 2 sao ở màn này.");
    expect(screen.queryByRole("button", { name: FAULT })).toBeNull();
  });

  it("is not on the projector, where the room guesses first", () => {
    recordStars("library", "grounded-citation", 2);
    open("/play/library/grounded-citation?chieu=1");
    expect(document.querySelector("[data-first-step]")).toBeNull();
  });
});

describe("the row itself", () => {
  const show = (props: Partial<Parameters<typeof FirstStep>[0]>) => {
    const onFault = vi.fn();
    render(
      <MemoryRouter>
        <FirstStep level={env.level} stars={0} state="ready" onFault={onFault} {...props} />
      </MemoryRouter>,
    );
    return onFault;
  };

  it("waits while a shift is on", () => {
    const onFault = show({ state: "running" });
    fireEvent.click(fault());
    expect(onFault).not.toHaveBeenCalled();
    expect(row().textContent).toContain("Ca đang chạy");
  });

  it("says a full set of stars as one", () => {
    show({ stars: 3 });
    expect(row().textContent).toContain("Bạn đã đủ 3 sao ở màn này.");
  });
});
