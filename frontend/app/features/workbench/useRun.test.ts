import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { RunView } from "./run";
import { replay } from "./test-fixtures";
import { useLastSample, useStarRunAfterSample } from "./useRun";

afterEach(cleanup);

describe("useStarRunAfterSample (N2)", () => {
  const started = (scope?: "mau") => ({
    id: 1,
    event: "run.started" as const,
    data: JSON.stringify({
      scope,
      ingestion: [],
      cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
    }),
  });
  const graded = (passed: boolean) => ({
    id: 2,
    event: "case.graded" as const,
    data: JSON.stringify({
      case: "v01",
      status: passed ? "ok" : "fail",
      passed,
      counted: true,
      criteria: {},
      labels: [],
    }),
  });
  const done = {
    id: 3,
    event: "run.finished" as const,
    data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
  };
  const sample = (passed: boolean) => replay([started("mau"), graded(passed), done]);
  const BODY = '{"schema":1,"nodes":[],"edges":[]}';

  const chain = (run: RunView | null, body: string | null = BODY, samplesOnly = false) => {
    const started: string[] = [];
    const hook = renderHook(
      (props: { run: RunView | null }) =>
        useStarRunAfterSample(props.run, body, (b) => started.push(b), samplesOnly),
      { initialProps: { run } },
    );
    return { started, hook };
  };

  it("stops after the samples when the day's pool only covered them (§5.1)", () => {
    expect(chain(sample(true), BODY, true).started).toEqual([]);
  });

  it("starts the star run on the graph that cleared the gate, not the bench as it stands now", () => {
    const { started } = chain(sample(true));
    expect(started).toEqual([BODY]);
  });

  it("starts nothing when a sample case failed", () => {
    expect(chain(sample(false)).started).toEqual([]);
  });

  it("starts nothing for a star run, which is already the second step", () => {
    expect(chain(replay([started(), graded(true), done])).started).toEqual([]);
  });

  it("starts the star run once, however often the sample run re-renders", () => {
    const { started, hook } = chain(sample(true));
    hook.rerender({ run: sample(true) });
    hook.rerender({ run: sample(true) });
    expect(started).toEqual([BODY]);
  });

  it("starts nothing when nobody knows which graph ran", () => {
    expect(chain(sample(true), null).started).toEqual([]);
  });
});

describe("useLastSample (N2)", () => {
  const started = (scope?: "mau") => ({
    id: 1,
    event: "run.started" as const,
    data: JSON.stringify({
      scope,
      ingestion: [],
      cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
    }),
  });
  const graded = {
    id: 2,
    event: "case.graded" as const,
    data: JSON.stringify({
      case: "v01",
      status: "ok",
      passed: true,
      counted: true,
      criteria: {},
      labels: [],
    }),
  };
  const done = {
    id: 3,
    event: "run.finished" as const,
    data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
  };
  const sample = () => replay([started("mau"), graded, done]);
  const star = () => replay([started(), graded, done]);

  it("remembers nothing before a sample run has finished", () => {
    const { result } = renderHook(() => useLastSample(replay([started("mau")])));
    expect(result.current).toBeNull();
  });

  // "Run chấm sao đang chạy tiếp" is a promise about a state the player must be able to see.
  // Dropping the summary the moment the star run starts makes that sentence unreadable.
  it("keeps the finished sample on screen while the star run behind it runs", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    expect(result.current?.scope).toBe("mau");
    rerender({ run: star() });
    expect(result.current?.scope).toBe("mau");
  });

  // A second Mở ca resets the run rather than clearing it, so "null" is not the signal. While
  // the new samples run, last shift's "Cả 3 câu mẫu đạt" would otherwise still be on screen.
  it("forgets it the moment a new sample run starts, not when that one finishes", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    expect(result.current).not.toBeNull();
    rerender({ run: replay([started("mau")]) });
    expect(result.current).toBeNull();
  });

  it("forgets it once a fresh Mở ca puts a new run in its place", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    rerender({ run: null });
    expect(result.current).toBeNull();
  });
});
