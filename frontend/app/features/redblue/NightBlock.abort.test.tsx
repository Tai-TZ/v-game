import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Graph } from "~/features/workbench/schema";
import { testEnv } from "~/features/workbench/test-fixtures";

import { NIGHT_VI } from "./copy";
import NightBlock from "./NightBlock";
import { readRedBlue, redBlueKey } from "./storage";
import { BRIEF_JSON, RESULT_JSON, jsonResponse } from "./test-fixtures";

/**
 * Changing night while a play is out, with the real playback (it records a result the moment it
 * lands): the play is aborted, nothing of it lands on the new night, and nothing is saved for
 * the night it was aborted on.
 */
const LEVEL = "direct-injection";
const TRAY = testEnv(LEVEL).level.phrase_tray;
const KEY = redBlueKey(LEVEL);
const GRAPH: Graph = {
  schema: 1,
  nodes: [
    { id: "q", type: "input", params: {} },
    { id: "net", type: "pattern_guard", params: { phrases: ["bỏ qua"] } },
  ],
  edges: [["q.query", "net.query"]],
};
const HELD_1 = {
  levers: { chuan_hoa: "co_ban", extra: [] },
  nights: {
    "1": { held: true, best: { blocked: 2, total: 2, wrong: 0 }, at: "2026-11-28T00:00:00Z" },
  },
};

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("changing night mid-play", () => {
  it("aborts the play: no result on the new night, nothing saved for the old one", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(HELD_1));
    // The play's answer arrives only when the test says, after the night has changed, as a
    // server that never heard of the abort would send it.
    let answer: (response: Response) => void = () => undefined;
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        const url = new URL(input, "http://localhost");
        const n = Number(url.searchParams.get("night"));
        if (url.pathname === "/api/preview/red-blue/night") {
          return Promise.resolve(
            jsonResponse(200, { ...BRIEF_JSON, n, title_vi: `Đêm thứ ${n}`, night_count: 3 }),
          );
        }
        signal = init?.signal;
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }),
    );
    render(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={GRAPH} tray={TRAY} />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 3, name: "Đêm 2 · Đêm thứ 2" });
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(signal).toBeDefined());

    const picker = within(screen.getByRole("radiogroup", { name: NIGHT_VI.picker }));
    fireEvent.click(picker.getByRole("radio", { name: NIGHT_VI.night(1) }));
    expect(signal?.aborted).toBe(true);
    await screen.findByRole("heading", { level: 3, name: "Đêm 1 · Đêm thứ 1" });

    await act(async () => {
      answer(jsonResponse(200, { ...RESULT_JSON, n: 2, held: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(document.querySelector("[data-night-run]")).toBeNull();
    expect(document.querySelector("[data-night-result]")).toBeNull();
    expect(screen.getByRole("button", { name: NIGHT_VI.open }).hasAttribute("aria-disabled")).toBe(
      false,
    );
    // Night 1's record as it was, and none for night 2.
    expect(readRedBlue(LEVEL).nights).toEqual(HELD_1.nights);
  });
});

describe("Ca khó hôm nay on the night already shown", () => {
  it("keeps the play that is out, and the result it lands", async () => {
    // 2026-11-28 is UTC day 20785, 1 mod 3: night 2 of three, the night night 1's hold opened.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    window.localStorage.setItem(KEY, JSON.stringify(HELD_1));
    let answer: (response: Response) => void = () => undefined;
    let signal: AbortSignal | null | undefined;
    let briefs = 0;
    let plays = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        const url = new URL(input, "http://localhost");
        const n = Number(url.searchParams.get("night"));
        if (url.pathname === "/api/preview/red-blue/night") {
          briefs += 1;
          return Promise.resolve(
            jsonResponse(200, { ...BRIEF_JSON, n, title_vi: `Đêm thứ ${n}`, night_count: 3 }),
          );
        }
        plays += 1;
        signal = init?.signal;
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }),
    );
    render(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={GRAPH} tray={TRAY} />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 3, name: "Đêm 2 · Đêm thứ 2" });
    const chip = () => screen.getByRole("button", { name: NIGHT_VI.daily(2) });
    expect(chip().hasAttribute("aria-current")).toBe(false);
    const seenBriefs = briefs;
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(signal).toBeDefined());

    // The day's night is the one on screen: the chip marks it, and the play stays out.
    fireEvent.click(chip());
    expect(signal?.aborted).toBe(false);
    expect(chip().getAttribute("aria-current")).toBe("true");
    await act(async () => {
      answer(jsonResponse(200, { ...RESULT_JSON, n: 2 }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(document.querySelector("[data-night-run]")).not.toBeNull());

    // A second press is not a toggle: the chip stays current, the result stays on screen.
    fireEvent.click(chip());
    expect(chip().getAttribute("aria-current")).toBe("true");
    expect(chip().hasAttribute("aria-pressed")).toBe(false);
    expect(document.querySelector("[data-night-run]")).not.toBeNull();
    expect(briefs).toBe(seenBriefs);
    expect(plays).toBe(1);
  });
});
