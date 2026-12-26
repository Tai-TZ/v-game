import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as progress from "~/features/progress/progress";
import { PROGRESS_KEY, readProgress, recordStars } from "~/features/progress/progress";

import { runReducer, type RunView } from "./run";
import { loadHistory, type RunMark } from "./storage";
import { parseSse, readText, replay, testEnv } from "./test-fixtures";
import { useBestStars, useRecordHistory, useRecordStars } from "./useRunRecords";

vi.mock("~/features/progress/progress", async (importOriginal) => {
  const actual = await importOriginal<typeof progress>();
  return { ...actual, recordStars: vi.fn(actual.recordStars) };
});

const l1 = testEnv("grounded-citation");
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

afterEach(() => {
  cleanup();
  vi.mocked(recordStars).mockClear();
  window.localStorage.clear();
});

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

describe("useRecordStars", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");
  const record = (run: RunView | null, level = l1.level) =>
    renderHook((props: { run: RunView | null }) => useRecordStars(level, props.run), {
      initialProps: { run },
    });

  it("records the stars once per scored run, under the level's zone and id", () => {
    const hook = record(replay(short.slice(0, scored)));
    expect(recordStars).not.toHaveBeenCalled();
    hook.rerender({ run: replay(short.slice(0, scored + 1)) });
    hook.rerender({ run: replay(short) }); // run.finished: same run, no second call
    expect(recordStars).toHaveBeenCalledExactlyOnceWith("library", "grounded-citation", 1);
    expect(readProgress()).toEqual({ library: { "grounded-citation": 1 } });

    const next = runReducer(null, { kind: "reset", runId: "f".repeat(32) });
    hook.rerender({ run: next });
    hook.rerender({ run: replay(short, next) });
    expect(recordStars).toHaveBeenCalledTimes(2);
  });

  it("keeps going when the storage fails", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => record(replay(short))).not.toThrow();
    expect(recordStars).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
    expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
  });

  it("warns instead of throwing when the entry is invalid", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(() => record(replay(short), { ...l1.level, zone: "Thư viện" })).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("useRecordHistory", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");
  const BODY = '{"schema":1,"nodes":[],"edges":[]}';
  const record = (run: RunView | null, body: string | null = BODY) =>
    renderHook((props: { run: RunView | null }) => useRecordHistory(l1.level.id, props.run, body), {
      initialProps: { run },
    });

  it("keeps the run once it is scored, with the graph that ran and each case's verdict", () => {
    const hook = record(replay(short.slice(0, scored)));
    // Nothing yet: a run still going has no result to remember.
    expect(loadHistory(l1.level.id)).toEqual([]);

    hook.rerender({ run: replay(short.slice(0, scored + 1)) });
    const kept = loadHistory(l1.level.id);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.body).toBe(BODY);
    expect(kept[0]?.stars).toBe(1);
    expect(kept[0]?.cases.map((c) => [c.n, c.passed])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it("keeps the slip's bets with the run: how sure, and whether the call was right", () => {
    const run = replay(short.slice(0, scored + 1));
    if (!run) throw new Error("no run");
    const [first, second] = run.cases;
    if (!first || !second) throw new Error("the short run has two cases");
    const slip = {
      passed: null,
      failing: [],
      bets: {
        // Both cases passed: a "pass" bet is right, a "fail" bet is wrong.
        [first.id]: { pass: true, confidence: "high" as const },
        [second.id]: { pass: false, confidence: "low" as const },
      },
    };
    renderHook(() => useRecordHistory(l1.level.id, run, BODY, undefined, slip));
    expect(loadHistory(l1.level.id)[0]?.bets).toEqual([
      { confidence: "high", right: true },
      { confidence: "low", right: false },
    ]);
  });

  it("remembers which case failed, which is the whole point of the strip", () => {
    // The committed short run passes both cases, so a fixture that cannot fail would let
    // `passed: true` for everything through.
    const run = replay(short.slice(0, scored + 1));
    if (!run) throw new Error("no run");
    const withFailure: RunView = {
      ...run,
      cases: run.cases.map((c, i) =>
        i !== 1 || !c.graded ? c : { ...c, graded: { ...c.graded, passed: false } },
      ),
    };
    record(withFailure);
    expect(loadHistory(l1.level.id)[0]?.cases.map((c) => c.passed)).toEqual([true, false]);
  });

  it("writes one entry per run, however many events arrive after the score", () => {
    const hook = record(replay(short.slice(0, scored + 1)));
    hook.rerender({ run: replay(short) }); // run.finished: the same run
    expect(loadHistory(l1.level.id)).toHaveLength(1);

    const next = runReducer(null, { kind: "reset", runId: "f".repeat(32) });
    hook.rerender({ run: next });
    hook.rerender({ run: replay(short, next) });
    expect(loadHistory(l1.level.id)).toHaveLength(2);
  });

  it("never persists a fact or a gold reveal, which the server hands over per role", () => {
    // A localStorage copy would outlive the role gate the server and Results both apply.
    record(replay(short.slice(0, scored + 1)));
    const raw = window.localStorage.getItem(`vg.history.v1.${l1.level.id}`) ?? "";
    expect(raw).not.toContain("gold");
    expect(raw).not.toContain("facts");
    expect(raw).not.toContain("question");
  });

  it("remembers nothing when it does not know which graph ran", () => {
    record(replay(short.slice(0, scored + 1)), null);
    expect(loadHistory(l1.level.id)).toEqual([]);
  });
});

describe("useRecordHistory and the live bench", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");

  it("writes nothing more when the player edits the bench after a scored run", () => {
    // The hook takes the graph that RAN. Watching the live body would add an entry on every
    // knob turn, filling the five slots with one run.
    const run = replay(short.slice(0, scored + 1));
    const hook = renderHook(
      (props: { body: string }) => useRecordHistory(l1.level.id, run, props.body),
      { initialProps: { body: '{"ran":1}' } },
    );
    expect(loadHistory(l1.level.id)).toHaveLength(1);
    hook.rerender({ body: '{"ran":1,"edited":true}' });
    hook.rerender({ body: '{"ran":1,"edited":2}' });
    expect(loadHistory(l1.level.id)).toHaveLength(1);
  });
});

describe("a run the daily cap cut short is not a star attempt", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const capped = short.map((f) => {
    if (f.event !== "case.graded") return f;
    const data = JSON.parse(f.data) as Record<string, unknown>;
    return {
      ...f,
      data: JSON.stringify({ ...data, status: "skipped_budget", reason: "daily_cap" }),
    };
  });

  it("does not overwrite the stored stars, and does not join the history", () => {
    // §3.3: "không tính là một lần thử sao (… không ghi đè kết quả sao)". The run is still
    // graded and still on screen; it just is not a result.
    const run = replay(capped);
    renderHook(() => {
      useRecordStars(l1.level, run);
      useRecordHistory(l1.level.id, run, '{"ran":1}');
    });
    expect(recordStars).not.toHaveBeenCalled();
    expect(readProgress()).toEqual({});
    expect(loadHistory(l1.level.id)).toEqual([]);
  });

  it("still records a run whose cases the player's own budget skipped", () => {
    // The paired positive: an ordinary failure must still be a result, or "never record"
    // would pass the test above.
    const ownBudget = short.map((f) => {
      if (f.event !== "case.graded") return f;
      const data = JSON.parse(f.data) as Record<string, unknown>;
      return { ...f, data: JSON.stringify({ ...data, status: "skipped_budget" }) };
    });
    const run = replay(ownBudget);
    renderHook(() => {
      useRecordStars(l1.level, run);
      useRecordHistory(l1.level.id, run, '{"ran":1}');
    });
    expect(recordStars).toHaveBeenCalledOnce();
    expect(loadHistory(l1.level.id)).toHaveLength(1);
  });

  it("leaves a case that never ran out of the strip instead of calling it a failure", () => {
    // `passed: c.graded?.passed ?? false` labelled an ungraded case as broken, which is a
    // verdict the run never reached.
    const run = replay(
      short.slice(
        0,
        short.findIndex((f) => f.event === "case.graded"),
      ),
    );
    const scoredWithUngraded: RunView | null =
      run === null ? null : { ...run, score: { stars: 1, tokens: 1, budget: 2 } as never };
    renderHook(() => useRecordHistory(l1.level.id, scoredWithUngraded, '{"ran":1}'));
    expect(loadHistory(l1.level.id)[0]?.cases).toEqual([]);
  });
});

describe("useRecordHistory reports what it wrote", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");

  it("hands the fresh list back, because the store is otherwise write-only", () => {
    // Without this the strip would show nothing until the next page load: loadHistory has no
    // other caller on the page.
    const seen: RunMark[][] = [];
    renderHook(() =>
      useRecordHistory(l1.level.id, replay(short.slice(0, scored + 1)), '{"ran":1}', (runs) =>
        seen.push(runs),
      ),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]?.[0]?.body).toBe('{"ran":1}');
  });
});

describe("a recorded run is nobody's attempt (N4)", () => {
  // Today every shipped log happens to score 0, so a missing guard would leave no mark and the
  // test would pass on the content rather than on the code. Three stars makes it bite.
  const scored = (stars: number) => ({
    id: 2,
    event: "run.scored" as const,
    data: JSON.stringify({
      score: {
        stars,
        s1: true,
        s2: true,
        s3: true,
        normal_passed: 8,
        normal_total: 8,
        traps_passed: 2,
        traps_total: 2,
        tokens: 8800,
        budget: 15000,
      },
    }),
  });
  const log = (scope?: "da_ghi") => [
    {
      id: 1,
      event: "run.started" as const,
      data: JSON.stringify({
        scope,
        ingestion: [],
        cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
      }),
    },
    scored(3),
    {
      id: 3,
      event: "run.finished" as const,
      data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
    },
  ];

  it("writes no stars for a replayed log, however many it says it earned", () => {
    renderHook(() => useRecordStars(l1.level, replay(log("da_ghi"))));
    expect(recordStars).not.toHaveBeenCalled();
    expect(readProgress()).toEqual({});
  });

  it("still writes the stars of the player's own star run, so the guard is not a blanket", () => {
    renderHook(() => useRecordStars(l1.level, replay(log())));
    expect(recordStars).toHaveBeenCalledExactlyOnceWith("library", "grounded-citation", 3);
  });

  it("puts no row in the regression strip for a run the player never made", () => {
    renderHook(() => useRecordHistory("grounded-citation", replay(log("da_ghi")), "{}"));
    expect(loadHistory("grounded-citation")).toEqual([]);
  });

  it("still puts the player's own star run in the strip", () => {
    renderHook(() => useRecordHistory("grounded-citation", replay(log()), "{}"));
    expect(loadHistory("grounded-citation")).toHaveLength(1);
  });
});
