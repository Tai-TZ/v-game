import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REFERENCE, STARTER } from "./config";
import { configOf, knobsOf, type KnobState } from "./knobState";
import { Knobs } from "./Knobs";

afterEach(cleanup);

function show(value: KnobState) {
  const onChange = vi.fn<(next: KnobState) => void>();
  const rendered = render(<Knobs value={value} onChange={onChange} />);
  return { ...rendered, onChange };
}

describe("the knob panel", () => {
  it("offers every toy of §5 as a labelled native control", () => {
    const { container } = show(knobsOf(STARTER));
    expect(container.querySelectorAll("fieldset legend")).toHaveLength(6);
    for (const name of [
      "Số câu mỗi phút cho mỗi người",
      "Số lần thử lại tối đa",
      "Giãn cách lần đầu, nhân đôi mỗi lần",
      "Mở sau số lỗi 503 liên tiếp",
      "Thời gian mở",
      "Chỉ chuyển khi câu còn ít nhất",
      "Chờ tối đa trong hàng",
    ]) {
      expect(screen.getByLabelText(name).getAttribute("type"), name).toBe("range");
    }
    for (const name of [
      "Đánh thức API trước 19:00",
      "Giới hạn số câu của mỗi người",
      "Thêm jitter: rải ngẫu nhiên lúc thử lại",
      "Chờ đúng thời gian hẹn của 429",
      "Bật cầu dao",
      "Chuyển sang model dự phòng khi model chính từ chối",
    ]) {
      expect(screen.getByLabelText(name).getAttribute("type"), name).toBe("checkbox");
    }
  });

  it("round-trips the starter and the reference through the panel's state", () => {
    expect(configOf(knobsOf(STARTER))).toEqual(STARTER);
    expect(configOf(knobsOf(REFERENCE))).toEqual(REFERENCE);
  });

  it("sends each slider move at once, the backoff as 0, 1, 2 or 4 s", () => {
    const { onChange } = show(knobsOf(STARTER));
    fireEvent.change(screen.getByLabelText("Số lần thử lại tối đa"), { target: { value: "1" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ retryMax: 1 }));
    const backoff = screen.getByLabelText("Giãn cách lần đầu, nhân đôi mỗi lần");
    fireEvent.change(backoff, { target: { value: "3" } });
    const sent = onChange.mock.lastCall?.[0];
    if (!sent) throw new Error("no change sent");
    expect(configOf(sent).retry.backoff_s).toBe(4);
  });

  it("brings Ray dự phòng back at 15 s every time it is switched on", () => {
    const { onChange } = show({ ...knobsOf(STARTER), minTimeLeftS: 3 });
    fireEvent.click(screen.getByLabelText("Chuyển sang model dự phòng khi model chính từ chối"));
    const sent = onChange.mock.lastCall?.[0];
    expect(sent?.fallbackOn).toBe(true);
    expect(sent?.minTimeLeftS).toBe(15);
  });

  it("disables Quầy chờ with its reason while retry-after is off, and frees it when on", () => {
    const off = show(knobsOf(STARTER));
    const queue = screen.getByLabelText("Chờ tối đa trong hàng");
    expect(queue).toHaveProperty("disabled", true);
    const note = off.container.querySelector('[data-ops-inert="queue"]');
    expect(note?.textContent).toContain("Chưa có tác dụng");
    expect(queue.getAttribute("aria-describedby")).toBe(note?.id);
    cleanup();
    show(knobsOf(REFERENCE));
    expect(screen.getByLabelText("Chờ tối đa trong hàng")).toHaveProperty("disabled", false);
    expect(document.querySelector('[data-ops-inert="queue"]')).toBeNull();
  });

  it("never claims that switching at 0 s costs a star", () => {
    const { container } = show(knobsOf(REFERENCE));
    expect(container.textContent).not.toMatch(/sao/i);
  });
});
