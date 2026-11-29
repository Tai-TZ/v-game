import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { starterBench } from "./bench";
import { testEnv } from "./test-fixtures";

/**
 * The night block is a lazy chunk on W1. A chunk that fails to load (offline, a stale hash after
 * a deploy) must cost the night block only, never the page around it.
 */
const w1 = testEnv("direct-injection");

async function openW1() {
  const { WorkbenchPage } = await import("./WorkbenchPage");
  const starter = starterBench(w1);
  if (!starter) throw new Error("the W1 starter is not drawable");
  render(
    <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
      <WorkbenchPage env={w1} starter={starter} back="/play/watchtower" />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetModules();
  // The API is down: the page and the block both cope with that.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response("", { status: 503 }))),
  );
});
afterEach(() => {
  cleanup();
  vi.doUnmock("~/features/redblue/NightBlock");
  vi.unstubAllGlobals();
});

describe("the night block's mount on W1", () => {
  it("draws the block once its chunk arrives", async () => {
    vi.doMock("~/features/redblue/NightBlock", () => ({
      default: () => <p data-mock-night="" />,
    }));
    await openW1();
    await waitFor(() => expect(document.querySelector("[data-mock-night]")).not.toBeNull());
  });

  it("keeps the W1 page when the chunk fails to load", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.doMock("~/features/redblue/NightBlock", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    await openW1();
    await waitFor(() =>
      expect(logged.mock.calls.some((call) => call[0] === "Night block failed to start")).toBe(
        true,
      ),
    );
    expect(screen.getByRole("heading", { level: 1, name: "Cổng thành" })).toBeTruthy();
    expect(document.getElementById("wb-bench-title")).not.toBeNull();
    expect(document.getElementById("wb-aside")).not.toBeNull();
    expect(document.querySelector("[data-night-host]")?.childElementCount).toBe(0);
  });
});
