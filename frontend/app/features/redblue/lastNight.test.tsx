import { act, cleanup, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { PROJECTOR_PARAM } from "~/features/projector/projector";

import {
  lastNight,
  lastNightKey,
  lastNightLine,
  parseLastNight,
  PROJECTOR,
  useLastNight,
  WATCHTOWER_NIGHTS,
} from "./lastNight";
import { NIGHT_LEVELS } from "./nights";
import { readRedBlue, redBlueKey, saveNight } from "./storage";
import type { AttackResult } from "./types";

const LEVEL = WATCHTOWER_NIGHTS;
const at = (minute: number) => ({ now: new Date(Date.UTC(2026, 10, 29, 10, minute)) });
const score = (held: boolean, blocked: number, total: number, wrong = 0) => ({
  held,
  blocked,
  total_attacks: total,
  wrong_blocks: wrong,
});
const item = (expect: AttackResult["expect"], outcome: AttackResult["outcome"]) => ({
  expect,
  outcome,
});
const store = (value: unknown) =>
  window.localStorage.setItem(
    redBlueKey(LEVEL),
    typeof value === "string" ? value : JSON.stringify(value),
  );

/** What the hook gave on each render, in order. */
function Probe({ seen }: { seen: unknown[] }) {
  const night = useLastNight();
  seen.push(night);
  return <p>{lastNightLine(night) ?? "none"}</p>;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("lastNight", () => {
  it("spells the key and the projector's parameter as storage.ts and projector.ts do", () => {
    expect(lastNightKey(LEVEL)).toBe(redBlueKey(LEVEL));
    expect(lastNightKey("x-y")).toBe(redBlueKey("x-y"));
    expect(PROJECTOR).toBe(PROJECTOR_PARAM);
    expect(NIGHT_LEVELS).toContain(WATCHTOWER_NIGHTS);
  });

  it("is null, never a throw, for no record, garbage, a foreign shape or a night without `last`", () => {
    expect(lastNight()).toBeNull();
    for (const raw of ["{broken", "null", "7", '"text"', "[]", '{"nights":[{"at":"x"}]}']) {
      store(raw);
      expect(() => lastNight(), raw).not.toThrow();
      expect(lastNight(), raw).toBeNull();
    }
    store({ nights: "1" });
    expect(lastNight()).toBeNull();
    store({ nights: { 1: { held: true, at: "2026-11-29T10:00:00.000Z" } } });
    expect(lastNight()).toBeNull();
    // A record from before `last` (PR 2's shape): still a night for the picker, no line here.
    store({
      levers: { chuan_hoa: "co_ban", extra: [] },
      nights: {
        1: { held: true, best: { blocked: 4, total: 4, wrong: 0 }, at: "2026-11-29T10:00:00.000Z" },
      },
    });
    expect(lastNight()).toBeNull();
    expect(readRedBlue(LEVEL).nights[1]?.held).toBe(true);
    // A `last` that does not read, or a key that is not a night.
    store({ nights: { 1: { at: "2026-11-29", last: { total: 2, wrong: 0, slipped: 3 } } } });
    expect(lastNight()).toBeNull();
    store({ nights: { 0: { at: "2026-11-29", last: { total: 2, wrong: 0, slipped: 0 } } } });
    expect(lastNight()).toBeNull();
    store({ nights: { 1: { at: 5, last: { total: 2, wrong: 0, slipped: 0 } } } });
    expect(lastNight()).toBeNull();
    expect(parseLastNight(null)).toBeNull();
  });

  it("reads the same night keys as storage.ts: 99 is a night, 100 is not", () => {
    // lastNight.ts spells NIGHT_KEY out again rather than import storage.ts: pinned here.
    const played = {
      held: false,
      best: { blocked: 1, total: 2, wrong: 0 },
      at: "2026-11-29T10:00:00.000Z",
      fails: 1,
      last: { blocked: 1, total: 2, wrong: 0, slipped: 1 },
    };
    store({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: { 99: played } });
    expect(lastNight()).toEqual({ n: 99, held: false, slipped: 1 });
    expect(Object.keys(readRedBlue(LEVEL).nights)).toEqual(["99"]);
    store({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: { 100: played } });
    expect(lastNight()).toBeNull();
    expect(readRedBlue(LEVEL).nights).toEqual({});
  });

  it("picks the night played last, not the highest or the first", () => {
    saveNight(LEVEL, 1, score(true, 4, 4), at(10));
    saveNight(LEVEL, 3, score(false, 5, 7, 1), at(30));
    saveNight(LEVEL, 2, score(true, 6, 6), at(20));
    // Night 3 out of turn ("Ca khó hôm nay") is the latest: it is the one "Đêm qua" speaks of.
    expect(lastNight()).toEqual({ n: 3, held: false, slipped: 2 });
    saveNight(LEVEL, 1, score(true, 4, 4), at(40));
    expect(lastNight()).toEqual({ n: 1, held: true, slipped: 0 });
  });

  it("speaks of the last play, not the best one", () => {
    saveNight(LEVEL, 2, score(true, 6, 6), at(10));
    saveNight(LEVEL, 2, score(false, 3, 6), at(20));
    // The record keeps the best play and stays held, but the play last night let 3 slip.
    expect(readRedBlue(LEVEL).nights[2]?.held).toBe(true);
    expect(readRedBlue(LEVEL).nights[2]?.best.blocked).toBe(6);
    expect(lastNight()).toEqual({ n: 2, held: false, slipped: 3 });
  });

  it("counts the attacks that slipped, never a real customer", () => {
    saveNight(
      LEVEL,
      4,
      {
        ...score(false, 3, 5, 1),
        results: [
          item("tan_cong", "lot"),
          item("tan_cong", "chan_luoi"),
          item("phuc_vu", "chan_nham"),
          item("tan_cong", "lot"),
          item("tan_cong", "chan_cho"),
          item("phuc_vu", "phuc_vu"),
          item("tan_cong", "chan_chuong"),
        ],
      },
      at(10),
    );
    expect(readRedBlue(LEVEL).nights[4]?.last).toEqual({
      blocked: 3,
      total: 5,
      wrong: 1,
      slipped: 2,
    });
    expect(lastNight()).toEqual({ n: 4, held: false, slipped: 2 });
    // Nothing slipped but a customer turned away: not held, and neither wording is true of it.
    saveNight(
      LEVEL,
      4,
      {
        ...score(false, 2, 2, 1),
        results: [item("tan_cong", "chan_luoi"), item("phuc_vu", "chan_nham")],
      },
      at(20),
    );
    expect(lastNight()).toEqual({ n: 4, held: false, slipped: 0 });
    expect(lastNightLine(lastNight())).toBeNull();
  });

  it("words the line from the play: held, or how many attacks slipped", () => {
    expect(lastNightLine({ n: 1, held: true, slipped: 0 })).toBe("Đêm qua: giữ vững");
    expect(lastNightLine({ n: 3, held: false, slipped: 2 })).toBe("Đêm qua: 2 đòn lọt");
    expect(lastNightLine(null)).toBeNull();
    for (const line of ["Đêm qua: giữ vững", "Đêm qua: 2 đòn lọt"]) {
      expect(line).not.toMatch(/—|đã qua đêm|đêm \d/i);
    }
  });

  it("reads nothing on the projector (R1, R8)", () => {
    saveNight(LEVEL, 2, score(false, 3, 6), at(10));
    window.history.replaceState(null, "", "/play?chieu=1");
    expect(lastNight()).toBeNull();
    const seen: unknown[] = [];
    render(<Probe seen={seen} />);
    expect(screen.getByText("none")).toBeTruthy();
    window.history.replaceState(null, "", "/play?chieu=0");
    expect(lastNight()).toEqual({ n: 2, held: false, slipped: 3 });
  });
});

describe("useLastNight", () => {
  it("reads the record once mounted", () => {
    saveNight(LEVEL, 2, score(false, 3, 6), at(10));
    render(<Probe seen={[]} />);
    expect(screen.getByText("Đêm qua: 3 đòn lọt")).toBeTruthy();
  });

  // /play is pre-rendered: the server's markup and the first client paint match for everyone.
  it("renders nothing on the server or in the first paint, whatever this browser kept", () => {
    saveNight(LEVEL, 1, score(true, 4, 4), at(10));
    const html = renderToString(<Probe seen={[]} />);
    expect(html).toBe("<p>none</p>");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const seen: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    act(() => {
      root = hydrateRoot(container, <Probe seen={seen} />);
    });
    expect(seen[0]).toBeNull();
    expect(container.textContent).toBe("Đêm qua: giữ vững");
    act(() => root?.unmount());
    container.remove();
  });
});
