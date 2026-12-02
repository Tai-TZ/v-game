import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SAMPLE_SEED, STARTER } from "./config";
import { DAY_COLUMNS, DayTable } from "./DayTable";
import { evaluate } from "./rules";
import { dayRows } from "./stripGeometry";
import { telemetry } from "./telemetry";

afterEach(cleanup);

const rows = () => {
  const s = telemetry(SAMPLE_SEED);
  return dayRows(s, evaluate(s, STARTER).episodes);
};

describe("the 14-day table", () => {
  it("has a row per day, Monday first, and the six columns of §6", () => {
    const { container } = render(<DayTable rows={rows()} />);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(14);
    const heads = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual([
      "Ngày",
      "Lượt hỏi",
      "P95 lớn nhất (ms)",
      "Từ chối lớn nhất (%)",
      "5xx lớn nhất (%)",
      "Số chuỗi lớn nhất",
      "Đợt báo động",
    ]);
    const days = [...container.querySelectorAll("tbody th")].map((th) => th.textContent);
    expect(days[0]).toBe("1 T2");
    expect(days[5]).toBe("6 T7");
    expect(days[13]).toBe("14 CN");
  });

  it("writes Vietnamese numbers that match the rows", () => {
    const data = rows();
    const { container } = render(<DayTable rows={data} />);
    const first = data[0];
    const cell = (col: string, day = 1) =>
      container.querySelector(`tr[data-cr-day="${day}"] td[data-cr-col="${col}"]`)?.textContent;
    expect(cell("requests")).toBe(first?.requests.toLocaleString("de-DE"));
    expect(cell("tu_choi")).toBe(first?.tu_choi.toFixed(1).replace(".", ","));
    expect(cell("so_chuoi", 11)).toMatch(/^9\.\d{3}$/);
    const episodes = [...container.querySelectorAll('td[data-cr-col="episodes"]')].reduce(
      (sum, td) => sum + Number(td.textContent),
      0,
    );
    expect(episodes).toBe(data.reduce((sum, r) => sum + r.episodes, 0));
  });

  it("marks the columns hint 2 names, with a hook and bold, never colour alone", () => {
    const { container } = render(<DayTable rows={rows()} mark={["tu_choi", "so_chuoi"]} />);
    const marked = new Set(
      [...container.querySelectorAll("[data-cr-hint]")].map((n) => n.getAttribute("data-cr-col")),
    );
    expect([...marked].sort()).toEqual(["so_chuoi", "tu_choi"]);
    expect(container.querySelector('th[data-cr-col="tu_choi"]')?.className).toContain("font-bold");
    expect(DAY_COLUMNS).toHaveLength(6);
  });
});
