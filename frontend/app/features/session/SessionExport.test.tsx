import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionExport } from "./SessionExport";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const heading = () => screen.getByRole("heading", { level: 2, name: "Dữ liệu buổi học của bạn" });
const button = () => screen.getByRole("button", { name: "Tải dữ liệu buổi học", hidden: true });
function folded(): HTMLDetailsElement {
  const details = document.querySelector<HTMLDetailsElement>("[data-session-export] details");
  if (!details) throw new Error("The session data is not in a <details>.");
  return details;
}

describe("SessionExport", () => {
  it("is folded until it is asked for: its heading opens it", () => {
    render(<SessionExport />);
    expect(folded().open).toBe(false);
    // The heading is the summary, so the page's outline still names the section.
    expect(heading().closest("summary")?.parentElement).toBe(folded());
    // What few people need is what is folded away: the explanation and the button.
    expect(folded().contains(button())).toBe(true);
    expect(folded().contains(screen.getByText(/Chỉ khi giảng viên yêu cầu/))).toBe(true);
    fireEvent.click(heading());
    expect(folded().open).toBe(true);
  });

  it("keeps the code on screen once a file was made, folded again or not", () => {
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<SessionExport />);
    fireEvent.click(heading());
    fireEvent.click(button());
    const code = screen.getByText(window.localStorage.getItem("vg.session.v1") ?? "no code");
    // Outside the <details>, whose content goes when it is folded.
    expect(code.closest("details")).toBeNull();
    expect(code.closest("[data-session-export]")).not.toBeNull();
    fireEvent.click(heading());
    expect(folded().open).toBe(false);
    expect(code.isConnected).toBe(true);
  });

  it("answers axe's rules on headings and disclosures, folded and open", async () => {
    const { container } = render(
      <main>
        <h1>Thư viện</h1>
        <SessionExport />
      </main>,
    );
    const rules = ["heading-order", "empty-heading", "summary-name", "nested-interactive"];
    for (const open of [false, true]) {
      folded().open = open;
      const result = await axe.run(container, { runOnly: { type: "rule", values: rules } });
      // A rule that found nothing to look at would read as a pass.
      expect(result.passes.map((rule) => rule.id)).toEqual(
        expect.arrayContaining(["heading-order", "empty-heading", "summary-name"]),
      );
      expect(result.violations.map((rule) => rule.id)).toEqual([]);
    }
  });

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
    fireEvent.click(heading());
    fireEvent.click(button());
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
