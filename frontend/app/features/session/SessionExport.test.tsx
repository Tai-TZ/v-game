import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionExport } from "./SessionExport";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("SessionExport", () => {
  it("downloads a CSV named by the code, and shows the code to copy", () => {
    vi.useFakeTimers();
    const made: Blob[] = [];
    const revoked: string[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: (blob: Blob) => {
        made.push(blob);
        return "blob:x";
      },
      revokeObjectURL: (url: string) => {
        revoked.push(url);
      },
    });
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    render(<SessionExport />);
    expect(screen.queryByText(/Mã của bạn/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tải dữ liệu buổi học" }));
    const code = window.localStorage.getItem("vg.session.v1");
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(clicked).toEqual([`v-game-${code}.csv`]);
    expect(made[0]?.type).toBe("text/csv;charset=utf-8");
    expect(screen.getByText(code ?? "")).toBeDefined();
    // The URL outlives the click: Safari and some Firefox builds start the download after it.
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(1_000);
    expect(revoked).toEqual(["blob:x"]);
  });
});
