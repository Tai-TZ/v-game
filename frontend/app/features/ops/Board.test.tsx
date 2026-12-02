import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { BOARD_COLUMNS, Board } from "./Board";
import { SAMPLE_SEED, STARTER } from "./config";
import { simulate } from "./simulate";

afterEach(cleanup);

describe("the per-minute board", () => {
  const result = simulate(STARTER, SAMPLE_SEED);

  it("has the §6 columns, in order, after the minute", () => {
    render(<Board result={result} />);
    const headers = within(screen.getByRole("table").querySelector("thead") as HTMLElement)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toEqual([
      "Phút",
      "Câu tới",
      "Trả lời trong 20 s",
      "429",
      "Thử lại",
      "Sang dự phòng",
    ]);
    expect(BOARD_COLUMNS).toEqual(["arrived", "answeredIn20", "r429", "retries", "fallbacks"]);
  });

  it("draws ten minute rows of five numbers, the simulation's own", () => {
    const { container } = render(<Board result={result} />);
    const rows = container.querySelectorAll("tbody tr[data-ops-minute]");
    expect(rows).toHaveLength(10);
    rows.forEach((row, minute) => {
      expect(row.querySelector("th")?.textContent).toBe(`19:0${minute}`);
      const cells = [...row.querySelectorAll("td")].map((td) => Number(td.textContent));
      const source = result.perMinute[minute];
      if (!source) throw new Error(`no minute ${minute}`);
      expect(cells).toEqual([
        source.arrived,
        source.answeredIn20,
        source.r429,
        source.retries,
        source.fallbacks,
      ]);
    });
    const total = [...container.querySelectorAll("tfoot td")].map((td) => Number(td.textContent));
    expect(total[3]).toBe(result.stats.retries);
    expect(total[2]).toBe(result.stats.r429);
  });

  it("marks each retries cell so hint 2 can find the column", () => {
    const { container } = render(<Board result={result} />);
    expect(container.querySelectorAll('[data-ops-col="retries"]')).toHaveLength(12);
  });

  it("marks retries beside arrivals for hint 2, bold and tinted, and nothing without it", () => {
    const { container, rerender } = render(<Board result={result} />);
    expect(container.querySelector("[data-ops-hint]")).toBeNull();
    rerender(<Board result={result} mark />);
    const marked = [...container.querySelectorAll("[data-ops-hint]")];
    expect(marked).toHaveLength(24);
    expect(new Set(marked.map((n) => n.getAttribute("data-ops-col")))).toEqual(
      new Set(["arrived", "retries"]),
    );
    for (const node of marked) expect(node.className).toContain("font-bold");
  });
});
