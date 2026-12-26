import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PROGRESS_KEY } from "~/features/progress/progress";

import type { RunView } from "./run";
import { testEnv } from "./test-fixtures";
import { useBestStars } from "./WorkbenchPage";

const level = testEnv("chunk-tuning").level;

/** A finished run as the bench holds it; only the fields the world flag reads. */
function finished(stars: number, scope?: RunView["scope"]): RunView {
  return {
    runId: "r1",
    phase: "finished",
    cases: [],
    ingestion: [],
    score: { stars },
    ...(scope ? { scope } : {}),
  } as unknown as RunView;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe("the best stars of a level", () => {
  it("are none with no star saved and no run", () => {
    expect(renderHook(() => useBestStars(level, null)).result.current).toBe(0);
  });

  it("are the ones this browser holds for the level", () => {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ library: { [level.id]: 2 } }));
    expect(renderHook(() => useBestStars(level, null)).result.current).toBe(2);
  });

  it("are not another level's", () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ library: { "grounded-citation": 3 } }),
    );
    expect(renderHook(() => useBestStars(level, null)).result.current).toBe(0);
  });

  it("grow the moment a scored run earns more, and never shrink", () => {
    expect(renderHook(() => useBestStars(level, finished(1))).result.current).toBe(1);
    expect(renderHook(() => useBestStars(level, finished(0))).result.current).toBe(0);
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ library: { [level.id]: 2 } }));
    expect(renderHook(() => useBestStars(level, finished(1))).result.current).toBe(2);
    expect(renderHook(() => useBestStars(level, finished(3))).result.current).toBe(3);
  });

  // The scene went back to its trouble, and the way on away, the moment another shift opened.
  it("stay when the next run starts from none", () => {
    const { result, rerender } = renderHook<number, RunView | null>(
      (run) => useBestStars(level, run),
      { initialProps: finished(2) },
    );
    rerender(finished(0));
    expect(result.current).toBe(2);
    rerender(null);
    expect(result.current).toBe(2);
  });

  // Projector mode (R4, R8): a rehearsal's star must not stamp the scene before the room guesses.
  it("leave out what this browser saved when told to, and still take the run's", () => {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ library: { [level.id]: 3 } }));
    expect(renderHook(() => useBestStars(level, null, false)).result.current).toBe(0);
    expect(renderHook(() => useBestStars(level, finished(0), false)).result.current).toBe(0);
    expect(renderHook(() => useBestStars(level, finished(1), false)).result.current).toBe(1);
  });

  // A recorded run carries the stars of whoever recorded it, and a sample run earns none:
  // neither is the player's result, so neither may take the poster down.
  it("ignore the stars of a recorded run or a sample run", () => {
    expect(renderHook(() => useBestStars(level, finished(3, "da_ghi"))).result.current).toBe(0);
    expect(renderHook(() => useBestStars(level, finished(3, "mau"))).result.current).toBe(0);
  });
});
