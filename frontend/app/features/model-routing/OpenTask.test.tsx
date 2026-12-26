import { cleanup, render } from "@testing-library/react";
import axe from "axe-core";
import { createElement, createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { STARTER, WORKED_EXAMPLE, type RoutingConfig } from "./config";
import { SAMPLE } from "./grade";
import { OpenTask } from "./OpenTask";
import { travel } from "./simulate";

const open = (n: number, config: RoutingConfig) => {
  const task = SAMPLE[n - 1];
  if (!task) throw new Error(`no task ${n}`);
  return render(
    createElement(OpenTask, {
      trip: travel(task, config),
      n,
      sure: config.sure,
      headingRef: createRef<HTMLHeadingElement>(),
    }),
  );
};
const texts = (selector: string) =>
  [...document.querySelectorAll(selector)].map((node) => node.textContent);
const cell = (name: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(`[data-mr-option="${name}"]`);
  if (!found) throw new Error(`no cell ${name}`);
  return found;
};

afterEach(cleanup);

describe("one task laid open", () => {
  it("walks through the switch, each lookup and the answer, with what each call cost", () => {
    open(5, WORKED_EXAMPLE);
    expect(texts("[data-mr-step-name]")).toEqual([
      "Cỡ Nhỏ ghi việc",
      "Cỡ Vừa mở bảng giảm giá",
      "Cỡ Vừa mở bảng phí giao",
      "Cỡ Vừa trả lời",
    ]);
    expect(texts("[data-mr-step-cost]")).toEqual(["0,3 xu", "21,5 xu", "23,7 xu", "31,9 xu"]);
    const [switching, first, second, answer] = texts("[data-mr-step]");
    expect(switching).toContain("Đoán ray Tra và tính, chắc 93%");
    expect(first).toContain("khách quen được giảm 10%");
    expect(second).toContain("giao ra Dốc Sỏi 15.000 đồng");
    // The second lookup reads the first one's question and answer again.
    expect(first).toContain("Đọc 825, viết 50 token.");
    expect(second).toContain("Đọc 935, viết 50 token.");
    expect(answer).toContain("195.000 đồng");
    expect(texts("[data-mr-total]")).toEqual(["Cả việc77,4 xu6,1 giây, hạn 8 giây"]);
  });

  it("opens the story's task on a guess: no ledger, and no small model to pay for", () => {
    open(1, STARTER);
    expect(texts("[data-mr-step-name]")).toEqual(["Ghi việc", "Cỡ Lớn trả lời"]);
    expect(texts("[data-mr-step-cost]")).toEqual(["0 xu", "20,7 xu"]);
    expect(document.querySelector("[data-mr-open]")?.textContent).toContain(
      "Đoán số. Phải xem sổ đơn hàng",
    );
  });

  it("quotes the task, and says how much came attached to it", () => {
    open(6, WORKED_EXAMPLE);
    expect(texts("[data-mr-open] blockquote")).toEqual([SAMPLE[5]?.text]);
    expect(texts("[data-mr-open]")[0]).toContain("Kèm 420 token đính kèm.");
    cleanup();
    open(1, WORKED_EXAMPLE);
    expect(texts("[data-mr-open]")[0]).not.toContain("đính kèm");
  });

  it("says a late answer is late", () => {
    const config = {
      ...WORKED_EXAMPLE,
      rays: { ...WORKED_EXAMPLE.rays, phan_loai: { size: "lon", tools: false } as const },
    };
    open(2, config);
    expect(texts("[data-mr-total]")[0]).toContain("2,2 giây, quá hạn 2 giây");
  });
});

describe("the size by tools table", () => {
  it("shows the same task on every size, with and without the ledger", () => {
    open(1, STARTER);
    expect(document.querySelectorAll("[data-mr-option]")).toHaveLength(6);
    for (const name of ["nho", "vua", "lon"]) {
      expect(cell(name).textContent, name).toContain("Đoán số");
      expect(cell(`${name}+`).textContent, name).toContain("Đúng");
    }
    // The point of the level: the small model with the ledger is right, and far cheaper.
    expect(cell("nho+").textContent).toContain("2,3 xu, 1,9 giây");
    expect(cell("lon").textContent).toContain("20,7 xu, 2,9 giây");
    expect(cell("nho+").querySelector('[data-mr-mark="dung"]')).not.toBeNull();
    expect(cell("lon").querySelector('[data-mr-mark="doan"]')).not.toBeNull();
  });

  it("marks the one in use, in words", () => {
    open(5, WORKED_EXAMPLE);
    expect(cell("vua+").textContent).toContain("Đang dùng");
    expect(texts("[data-mr-option]").filter((text) => text.includes("Đang dùng"))).toHaveLength(1);
    expect(cell("vua+").textContent).toContain("77,4 xu");
  });

  it("names its rows and columns, and passes axe", async () => {
    const { container } = open(5, WORKED_EXAMPLE);
    expect(texts('[data-mr-open] th[scope="col"]')).toEqual(["Cỡ", "Không dụng cụ", "Có dụng cụ"]);
    expect(texts('[data-mr-open] th[scope="row"]')).toEqual(["Nhỏ", "Vừa", "Lớn"]);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
    expect(result.passes.length).toBeGreaterThan(5);
  });
});
