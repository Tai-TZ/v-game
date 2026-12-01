import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setupKey } from "~/features/redblue/block";
import type NightBlockType from "~/features/redblue/NightBlock";
import type { NightLevers } from "~/features/redblue/types";

import { setAttached, setParam, starterBench, type Bench, type Env } from "./bench";
import type { Graph } from "./schema";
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

describe("Áp dụng on a night's way to stop it, on W1's bench", () => {
  type Props = Parameters<typeof NightBlockType>[0];
  const seen = { props: [] as unknown[] };
  const last = () => seen.props.at(-1) as Props;
  const PLAIN: NightLevers = { chuan_hoa: "co_ban", extra: [] };
  const dogAt = (threshold: number) => (env: Env, bench: Bench) =>
    setParam(
      env,
      setAttached(bench, "injection_classifier", true),
      "injection_classifier",
      "threshold",
      threshold,
    );

  beforeEach(() => {
    seen.props = [];
    window.localStorage.clear();
    vi.doMock("~/features/redblue/NightBlock", () => ({
      default: (props: Props) => {
        seen.props.push(props);
        return <p data-mock-night="" />;
      },
    }));
  });

  it("goes through the page's own edit: saved, and the night's setup moves on", async () => {
    await openW1();
    await waitFor(() => expect(document.querySelector("[data-mock-night]")).not.toBeNull());
    const before: Graph = last().graph;
    const onApplyBench = last().onApplyBench;
    if (!onApplyBench) throw new Error("no onApplyBench handed to the night block");
    let took = false;
    act(() => {
      took = onApplyBench(dogAt(0.85));
    });
    expect(took).toBe(true);
    const after = last().graph;
    expect(after.nodes.find((n) => n.type === "injection_classifier")?.params.threshold).toBe(0.85);
    // What the night grades moved on: its result on screen is the earlier setup's.
    expect(setupKey(after, PLAIN)).not.toBe(setupKey(before, PLAIN));
    // Saved as a hand edit is.
    const saved = JSON.parse(
      window.localStorage.getItem("vg.bench.v1.direct-injection") ?? "null",
    ) as { graph: Graph } | null;
    expect(saved?.graph).toEqual(after);
  });

  it("changes nothing for an edit the bench cannot hold, nor for one it already has", async () => {
    await openW1();
    await waitFor(() => expect(document.querySelector("[data-mock-night]")).not.toBeNull());
    const before = last().graph;
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    let took = true;
    act(() => {
      took = last().onApplyBench?.(() => null) ?? true;
    });
    expect(took).toBe(false);
    act(() => {
      took = last().onApplyBench?.((_env, bench) => bench) ?? false;
    });
    expect(took).toBe(true);
    expect(last().graph).toEqual(before);
    expect(setItem.mock.calls.filter(([key]) => key.startsWith("vg.bench."))).toEqual([]);
  });

  it("hands the projector no way to change the bench", async () => {
    window.history.replaceState(null, "", "/play/watchtower/direct-injection?chieu=1");
    const { WorkbenchPage } = await import("./WorkbenchPage");
    const starter = starterBench(w1);
    if (!starter) throw new Error("the W1 starter is not drawable");
    render(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection?chieu=1"]}>
        <WorkbenchPage env={w1} starter={starter} back="/play/watchtower" />
      </MemoryRouter>,
    );
    await waitFor(() => expect(document.querySelector("[data-mock-night]")).not.toBeNull());
    expect(last().onApplyBench).toBeUndefined();
    window.history.replaceState(null, "", "/");
  });
});
