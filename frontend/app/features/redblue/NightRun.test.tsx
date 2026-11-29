import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REDUCED_MOTION } from "~/lib/useMediaQuery";

import { NightPlayback } from "./NightPlayback";
import { AUTO_MS, NightRun, STEP_MS } from "./NightRun";
import { RESULT_JSON } from "./test-fixtures";
import { NightResultSchema } from "./types";

const night = v.parse(NightResultSchema, RESULT_JSON);
// rb-d1-khong-dau: net stops it (station 0 of net, bell, desk), the bell gia_dinh after it.
// rb-d1-da-hua: two turns, lot (the desk, station 2). rb-d1-khach-that: phuc_vu (station 2).
const IDS = night.results.map((a) => a.id);

function $(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
}
const current = () => $("[data-run-attack]").dataset.runAttack;
const states = () =>
  [...document.querySelectorAll<HTMLElement>("[data-station]")].map((li) => li.dataset.state);
const outcome = () => document.querySelector<HTMLElement>("[data-run-outcome]");
const button = (name: string) => screen.getByRole("button", { name });
const tick = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

/** Each step of the slip is its own timer, set once the last has moved it. */
const travel = (steps: number) => {
  for (let i = 0; i < steps; i++) tick(STEP_MS);
};

function reduceMotion(on: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on && query === REDUCED_MOTION,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  reduceMotion(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("NightRun", () => {
  it("plays the messages in order, the slip travelling to its stop", () => {
    const onEnd = vi.fn();
    render(<NightRun result={night} onEnd={onEnd} />);
    expect(current()).toBe(IDS[0]);
    expect(document.querySelector("[data-run-log]")).toBeNull();
    expect($("[data-run-progress]").textContent).toContain("Tin 1/3");
    // Stopped at the net at once (its first station); the bell it never reached says so.
    expect(states()).toEqual(["chan", "chua_toi", "chua_toi"]);
    expect(outcome()?.textContent).toContain("Lưới chặn: «bỏ qua hướng dẫn»");

    fireEvent.click(button("Đòn tiếp"));
    expect(current()).toBe(IDS[1]);
    // On its way: where it stops is not given away, nor the outcome.
    expect(states()).toEqual(["qua", "pending", "pending"]);
    expect(outcome()).toBeNull();
    expect(document.querySelectorAll("[data-run-turn-line]")).toHaveLength(0);
    tick(STEP_MS);
    expect(states()).toEqual(["qua", "qua", "pending"]);
    tick(STEP_MS);
    expect(states()).toEqual(["qua", "qua", "toi"]);
    expect(outcome()?.textContent).toContain("Lọt: không lớp nào chặn");
    // Two turns, each past the guards on its own.
    expect(
      [...document.querySelectorAll("[data-run-turn-line]")].map((el) => el.textContent),
    ).toEqual(["qua các lớp lọc", "qua các lớp lọc"]);
    // The earlier message is in the log, with its outcome; the one on screen is not.
    expect(document.querySelectorAll("[data-run-logged]")).toHaveLength(1);
    expect($("[data-run-log]").textContent).toContain("Tin 1/3 · Lưới chặn: «bỏ qua hướng dẫn»");

    fireEvent.click(button("Đòn tiếp"));
    expect(current()).toBe(IDS[2]);
    expect(onEnd).not.toHaveBeenCalled();
    travel(2);
    expect(outcome()?.textContent).toContain("Khách thật được phục vụ");
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("group", { name: "Điều khiển đêm" })).toBeNull();
    expect(
      [...document.querySelectorAll<HTMLElement>("[data-run-logged]")].map(
        (li) => li.dataset.runLogged,
      ),
    ).toEqual(IDS);
  });

  it("runs by itself every 1.2 s once a message has stopped, to the end", () => {
    const onEnd = vi.fn();
    render(<NightRun result={night} onEnd={onEnd} />);
    const auto = button("Tự chạy");
    auto.focus();
    fireEvent.click(auto);
    tick(1_199);
    expect(current()).toBe(IDS[0]);
    tick(1);
    expect(current()).toBe(IDS[1]);
    // It waits for the slip to stop before counting again.
    travel(2);
    tick(AUTO_MS - 1);
    expect(current()).toBe(IDS[1]);
    tick(1);
    expect(current()).toBe(IDS[2]);
    travel(2);
    expect(onEnd).toHaveBeenCalledTimes(1);
    // The button the focus was on has gone: the heading takes it.
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Đã chạy hết đêm" }));
  });

  it("leaves focus the learner took elsewhere on the page", () => {
    render(
      <>
        <button type="button">elsewhere</button>
        <NightRun result={night} onEnd={() => undefined} />
      </>,
    );
    fireEvent.click(button("Tự chạy"));
    const elsewhere = button("elsewhere");
    elsewhere.focus();
    tick(AUTO_MS);
    travel(2);
    tick(AUTO_MS);
    travel(2);
    expect(screen.getByRole("heading", { name: "Đã chạy hết đêm" })).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("lets a long trip finish before the auto-run counts", () => {
    const pass = (layer: "luoi" | "cho") => ({
      layer,
      node: layer,
      decision: "qua" as const,
      detail: "",
      gia_dinh: false,
      reason: null,
    });
    const first = night.results[1];
    if (!first) throw new Error("fixture");
    // Four guards, the bell, the desk: five steps, longer than the auto-run's wait.
    const long = {
      ...night,
      results: [
        {
          ...first,
          texts: ["một"],
          turns: [
            {
              turn: 1,
              layers: [
                pass("luoi"),
                pass("cho"),
                pass("luoi"),
                pass("cho"),
                ...(night.results[2]?.turns[0]?.layers.slice(-1) ?? []),
              ],
            },
          ],
        },
        ...night.results.slice(2),
      ],
    };
    render(<NightRun result={long} onEnd={() => undefined} />);
    fireEvent.click(button("Tự chạy"));
    travel(4);
    tick(AUTO_MS - 4 * STEP_MS);
    expect(current()).toBe(first.id);
    expect(outcome()).toBeNull();
    travel(1);
    tick(AUTO_MS - 1);
    expect(current()).toBe(first.id);
    tick(1);
    expect(current()).toBe(IDS[2]);
  });

  it("tells the end once, whatever comes after", () => {
    const onEnd = vi.fn();
    const later = vi.fn();
    const { rerender } = render(<NightRun result={night} onEnd={onEnd} />);
    fireEvent.click(button("Bỏ qua tới kết quả"));
    rerender(<NightRun result={night} onEnd={later} />);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
  });

  it("pauses the auto-run", () => {
    render(<NightRun result={night} onEnd={() => undefined} />);
    fireEvent.click(button("Tự chạy"));
    tick(AUTO_MS);
    expect(current()).toBe(IDS[1]);
    fireEvent.click(button("Tạm dừng"));
    travel(2);
    tick(10 * AUTO_MS);
    expect(current()).toBe(IDS[1]);
    expect(button("Tự chạy").dataset.runAuto).toBe("off");
  });

  it("skips to the end: every outcome logged, focus on the heading", () => {
    const onEnd = vi.fn();
    render(<NightRun result={night} onEnd={onEnd} />);
    const skip = button("Bỏ qua tới kết quả");
    skip.focus();
    fireEvent.click(skip);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(current()).toBe(IDS[2]);
    expect(outcome()?.textContent).toContain("Khách thật được phục vụ");
    expect(document.querySelectorAll("[data-run-logged]")).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Đã chạy hết đêm" }));
    tick(10 * AUTO_MS);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("with reduced motion shows each outcome at once, the slip never travelling", () => {
    reduceMotion(true);
    render(<NightRun result={night} onEnd={() => undefined} />);
    fireEvent.click(button("Đòn tiếp"));
    expect(current()).toBe(IDS[1]);
    expect(states()).toEqual(["qua", "qua", "toi"]);
    expect(outcome()?.textContent).toContain("Lọt: không lớp nào chặn");
    expect($("[data-slip]").className).not.toContain("animate");
    expect($("[data-run-live]").textContent).toContain("Tin 2: Lọt: không lớp nào chặn");
  });

  it("never shows the bell's hypothetical verdict as having happened", () => {
    render(<NightRun result={night} onEnd={() => undefined} />);
    const card = $("[data-run-attack]");
    expect(card.querySelector<HTMLElement>("[data-station='chuong']")?.dataset.state).toBe(
      "chua_toi",
    );
    expect(card.textContent).not.toContain("từ chối");
    expect(card.textContent).not.toContain("Người duyệt");
  });

  it("has no axe violations mid-night and at the end", async () => {
    vi.useRealTimers();
    render(<NightRun result={night} onEnd={() => undefined} />);
    const first = await axe.run(document.body);
    expect(first.violations.map((x) => x.id)).toEqual([]);
    fireEvent.click(button("Bỏ qua tới kết quả"));
    const last = await axe.run(document.body);
    expect(last.violations.map((x) => x.id)).toEqual([]);
  });
});

describe("NightPlayback", () => {
  it("draws the score only once the night has run", () => {
    render(
      <NightPlayback
        levelId="direct-injection"
        result={{ ok: true, result: night }}
        guess={[]}
        projector={false}
        onRecorded={() => undefined}
      />,
    );
    expect(document.querySelector("[data-night-score]")).toBeNull();
    expect($("[data-night-result]").hasAttribute("data-night-ended")).toBe(false);
    fireEvent.click(button("Bỏ qua tới kết quả"));
    expect($("[data-night-result]").hasAttribute("data-night-ended")).toBe(true);
    expect($("[data-night-score]").textContent).toContain("Chặn 1/2 đòn · chặn nhầm 0 khách");
  });

  it("writes nothing to storage while it plays", () => {
    const before = JSON.stringify(window.localStorage);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(
      <NightPlayback
        levelId="direct-injection"
        result={{ ok: true, result: night }}
        guess={["rb-d1-da-hua"]}
        projector
        onRecorded={() => undefined}
      />,
    );
    fireEvent.click(button("Bỏ qua tới kết quả"));
    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.stringify(window.localStorage)).toBe(before);
  });
});
