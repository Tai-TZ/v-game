import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Confirm } from "./Confirm";

const onYes = vi.fn();
const ask = (more: Partial<Parameters<typeof Confirm>[0]> = {}) => (
  <Confirm
    label="Dừng ca"
    question="Các câu đã chạy xong vẫn tốn lời gọi."
    yes="Dừng lượt chạy"
    no="Chạy tiếp"
    onYes={onYes}
    {...more}
  />
);
const button = (name: string) => screen.getByRole("button", { name });

afterEach(() => {
  cleanup();
  onYes.mockReset();
});

describe("Confirm", () => {
  it("asks first, with the question focused so it is read out", () => {
    render(ask());
    fireEvent.click(button("Dừng ca"));
    expect(onYes).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe("Các câu đã chạy xong vẫn tốn lời gọi.");
    fireEvent.click(button("Dừng lượt chạy"));
    expect(onYes).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the button that says no", () => fireEvent.click(button("Chạy tiếp"))],
    ["Escape", () => fireEvent.keyDown(button("Dừng lượt chạy"), { key: "Escape" })],
  ])("closes on %s and gives focus back to the button that asked", (_way, close) => {
    render(ask());
    fireEvent.click(button("Dừng ca"));
    close();
    expect(onYes).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Dừng ca"));
  });

  it("stays open on any other key", () => {
    render(ask());
    fireEvent.click(button("Dừng ca"));
    fireEvent.keyDown(button("Chạy tiếp"), { key: "a" });
    expect(button("Dừng lượt chạy")).toBeTruthy();
  });

  it("does not take focus when the page draws it", () => {
    render(ask());
    expect(document.activeElement).toBe(document.body);
  });

  it("keeps a question already asked when its button is taken away, and not the button", () => {
    const { rerender } = render(ask());
    fireEvent.click(button("Dừng ca"));
    rerender(ask({ offered: false }));
    expect(button("Dừng lượt chạy")).toBeTruthy();
    fireEvent.click(button("Chạy tiếp"));
    expect(screen.queryByRole("button")).toBeNull();
  });
});
