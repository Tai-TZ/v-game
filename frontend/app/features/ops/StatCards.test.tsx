import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { REFERENCE, SAMPLE_SEED, STARTER } from "./config";
import { blockedRegulars, StatCards } from "./StatCards";
import { simulate, type SimEvent } from "./simulate";
import { fakeResult } from "./test-fixtures";

afterEach(cleanup);

const card = (container: HTMLElement, key: string) =>
  container.querySelector(`[data-ops-card="${key}"]`);
const value = (container: HTMLElement, key: string) =>
  card(container, key)?.querySelector("[data-ops-value]")?.textContent;

const regular = (outcome: SimEvent["outcome"], user: number): SimEvent => ({
  question: user,
  who: "regular",
  user,
  minute: 0,
  t_arrived: 0,
  t_sent: 0,
  t_done: 0,
  outcome,
  model: null,
  retry: 0,
  retryAfter: 0,
  final: true,
});

describe("the stat cards", () => {
  it("show the star-1 share, the tail and the bill from the run", () => {
    const result = simulate(STARTER, SAMPLE_SEED);
    const { container } = render(<StatCards result={result} previous={null} />);
    expect(value(container, "answered")).toBe("17,6 %");
    expect(value(container, "p50")).toBe("3,8 s");
    expect(value(container, "p95")).toBe("52,0 s");
    expect(value(container, "p99")).toBe("57,6 s");
    expect(value(container, "calls")).toBe("500");
    expect(card(container, "calls")?.textContent).toContain("100,0 % trần ngày 500 lời gọi");
    expect(container.querySelector("[data-ops-before]")).toBeNull();
  });

  it("say what the star-1 share counts: questions past Cửa xoay, and how many it refused", () => {
    const result = fakeResult(
      { answeredIn20Pct: 50, regularQuestions: 2 },
      { events: [regular("ok", 1), regular("overloaded", 2), regular("blocked", 3)] },
    );
    expect(blockedRegulars(result)).toBe(1);
    const { container } = render(<StatCards result={result} previous={null} />);
    const text = card(container, "answered")?.textContent ?? "";
    expect(text).toContain("trong số 2 câu của sinh viên thường qua Cửa xoay");
    expect(text).toContain("1 câu khác bị Cửa xoay chặn");
  });

  it("add “trước: x” for every card once there is a previous run", () => {
    const { container } = render(
      <StatCards
        result={simulate(REFERENCE, SAMPLE_SEED)}
        previous={simulate(STARTER, SAMPLE_SEED)}
      />,
    );
    const before = [...container.querySelectorAll("[data-ops-before]")].map((n) => n.textContent);
    expect(before).toEqual([
      "trước: 17,6 %",
      "trước: 3,8 s",
      "trước: 52,0 s",
      "trước: 57,6 s",
      "trước: 500",
    ]);
  });
});
