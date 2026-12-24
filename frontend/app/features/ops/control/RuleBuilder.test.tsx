import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { MAX_RULES, RATIO_DOMAIN, STARTER, THRESHOLD_DOMAINS, type Rule } from "./config";
import { RuleBuilder } from "./RuleBuilder";

afterEach(cleanup);

/** The rules as the builder last handed them up (written in the event, never in render). */
const seen: { rules: Rule[] } = { rules: [] };

function Harness({ start }: { start: readonly Rule[] }) {
  const [rules, setRules] = useState<Rule[]>([...start]);
  return (
    <RuleBuilder
      rules={rules}
      onChange={(next) => {
        seen.rules = next;
        setRules(next);
      }}
    />
  );
}

const cards = (container: HTMLElement) => container.querySelectorAll("fieldset[data-cr-rule]");
const card = (container: HTMLElement, index: number) => {
  const node = container.querySelector<HTMLElement>(`fieldset[data-cr-rule="${index}"]`);
  if (!node) throw new Error(`no card ${index}`);
  return node;
};

describe("the rule builder", () => {
  it("labels every control of a card, the slider with its value beside it and spoken", () => {
    const { container } = render(<Harness start={STARTER} />);
    expect(cards(container)).toHaveLength(2);
    const first = within(card(container, 0));
    expect(screen.getByRole("group", { name: "Luật 1" })).toBe(card(container, 0));
    expect(first.getByLabelText<HTMLSelectElement>("Metric").value).toBe("p95_ms");
    expect(first.getByLabelText<HTMLSelectElement>("Kiểu").value).toBe("nguong");
    expect(first.getByLabelText<HTMLSelectElement>("Cửa sổ").value).toBe("5");
    expect(first.getByLabelText<HTMLSelectElement>("Thời gian giữ").value).toBe("0");
    const slider = first.getByLabelText<HTMLInputElement>("Ngưỡng");
    expect(slider.type).toBe("range");
    expect(slider.getAttribute("aria-valuetext")).toBe("4.000 ms");
    expect(card(container, 0).querySelector("[data-sim-value]")?.textContent).toBe("4.000 ms");
  });

  it("is a list of the rules, with the next rule's place at its end", () => {
    const { container } = render(<Harness start={STARTER} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.querySelectorAll("[data-cr-rule]").length)).toEqual([1, 1, 0]);
    expect(items[2]?.querySelector("[data-cr-add]")).not.toBeNull();
    expect(cards(container)).toHaveLength(2);
  });

  it("adds a card with focus on its first menu, and stops at 4 with the reason shown", () => {
    const { container } = render(<Harness start={STARTER} />);
    const add = screen.getByRole<HTMLButtonElement>("button", { name: "Thêm luật" });
    fireEvent.click(add);
    expect(cards(container)).toHaveLength(3);
    expect(document.activeElement).toBe(within(card(container, 2)).getByLabelText("Metric"));
    expect(seen.rules[2]?.metric).toBe("luot_hoi");
    fireEvent.click(add);
    expect(cards(container)).toHaveLength(MAX_RULES);
    expect(add.disabled).toBe(true);
    const note = container.querySelector("[data-cr-full]");
    expect(note?.textContent).toBe("Đã đủ 4 luật. Bỏ một luật để thêm luật khác.");
    expect(add.getAttribute("aria-describedby")).toBe(note?.id);
    fireEvent.click(add);
    expect(cards(container)).toHaveLength(MAX_RULES);
    expect(seen.rules).toHaveLength(MAX_RULES);
  });

  it("removes the right card and hands focus to Thêm luật", () => {
    const { container } = render(<Harness start={STARTER} />);
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
    expect(seen.rules).toEqual([STARTER[1]]);
    expect(cards(container)).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Thêm luật" }));
    fireEvent.click(screen.getByRole("button", { name: "Bỏ luật 1" }));
    expect(seen.rules).toEqual([]);
    expect(container.querySelector("[data-cr-no-rules]")).not.toBeNull();
  });

  it("moves the slider to the new metric's or kind's own scale", () => {
    const { container } = render(<Harness start={STARTER} />);
    const first = within(card(container, 0));
    fireEvent.change(first.getByLabelText("Metric"), { target: { value: "tu_choi" } });
    const slider = first.getByLabelText<HTMLInputElement>("Ngưỡng");
    const tu = THRESHOLD_DOMAINS.tu_choi.nguong;
    expect([slider.min, slider.max, slider.step]).toEqual([tu.min, tu.max, tu.step].map(String));
    expect(slider.value).toBe(String(tu.initial));
    expect(slider.getAttribute("aria-valuetext")).toBe(`${tu.initial} %`);
    fireEvent.change(first.getByLabelText("Kiểu"), { target: { value: "so_voi_nen" } });
    const ratio = first.getByLabelText<HTMLInputElement>("Hệ số so với nền");
    expect(ratio.value).toBe(String(RATIO_DOMAIN.initial));
    expect(ratio.getAttribute("aria-valuetext")).toBe("× 1,50");
    expect(first.getByText("Nền là trung vị cùng giờ của 7 ngày trước.")).toBeTruthy();
    fireEvent.change(ratio, { target: { value: "1.1" } });
    fireEvent.change(first.getByLabelText("Cửa sổ"), { target: { value: "60" } });
    fireEvent.change(first.getByLabelText("Thời gian giữ"), { target: { value: "60" } });
    expect(seen.rules[0]).toEqual({
      metric: "tu_choi",
      kind: "so_voi_nen",
      threshold: 1.1,
      window: 60,
      hold: 60,
    });
    expect(seen.rules[1]).toBe(STARTER[1]);
  });
});
