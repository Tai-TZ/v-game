import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { REFERENCE, STARTER, STATION_KINDS, type Pipeline } from "./config";
import { Conveyor } from "./Conveyor";

afterEach(cleanup);

const checked = (node: HTMLElement) => (node as HTMLInputElement).checked;
const disabled = (node: HTMLElement) => (node as HTMLButtonElement).disabled;

/** The conveyor with its own state, as the page holds it; `seen` records every pipeline. */
function Harness({ start, seen }: { start: Pipeline; seen: Pipeline[] }): ReactElement {
  const [p, setP] = useState(start);
  return (
    <Conveyor
      pipeline={p}
      dropped={null}
      onChange={(next) => {
        seen.push(next);
        setP(next);
      }}
    />
  );
}

const show = (start: Pipeline = STARTER) => {
  const seen: Pipeline[] = [];
  const view = render(<Harness start={start} seen={seen} />);
  const order = () =>
    [...view.container.querySelectorAll("[data-intake-station]")].map((li) =>
      li.getAttribute("data-intake-station"),
    );
  const station = (kind: string) => {
    const node = view.container.querySelector<HTMLElement>(`[data-intake-station="${kind}"]`);
    if (!node) throw new Error(`no station ${kind}`);
    return within(node);
  };
  return { ...view, seen, order, station, last: () => seen.at(-1) };
};

describe("the conveyor", () => {
  it("lists the seven stations in the pipeline's order, numbered, each with its switch", () => {
    const { order, container } = show();
    expect(order()).toEqual([...STATION_KINDS]);
    const legends = [...container.querySelectorAll("li > fieldset > legend")].map(
      (l) => l.textContent,
    );
    expect(legends[0]).toBe("Trạm 1 · Máy là chữ");
    expect(legends[6]).toBe("Trạm 7 · Kính PII");
    for (const kind of STATION_KINDS) {
      const toggle = container.querySelector(`input[type="checkbox"][data-intake-on="${kind}"]`);
      expect(toggle, kind).not.toBeNull();
    }
    expect(checked(screen.getByRole("checkbox", { name: "Bật Máy là chữ" }))).toBe(false);
  });

  it("names what each move button moves, and disables the ends", () => {
    const { station } = show();
    const top = station("normalize");
    expect(disabled(top.getByRole("button", { name: "Đưa Máy là chữ lên" }))).toBe(true);
    expect(disabled(top.getByRole("button", { name: "Đưa Máy là chữ xuống" }))).toBe(false);
    expect(top.getByRole("button", { name: "Đưa Máy là chữ lên" }).textContent).toBe("Lên");
    const bottom = station("pii");
    expect(disabled(bottom.getByRole("button", { name: "Đưa Kính PII xuống" }))).toBe(true);
    expect(disabled(bottom.getByRole("button", { name: "Đưa Kính PII lên" }))).toBe(false);
  });

  it("moves a station by keyboard and keeps focus on the moved station's button", () => {
    const { order, last, container } = show(REFERENCE);
    const up = screen.getByRole("button", { name: "Đưa Máy soi trùng lên" });
    up.focus();
    // Enter on a focused button is a click.
    fireEvent.click(up);
    expect(order()).toEqual([
      "normalize",
      "validity",
      "required_fields",
      "min_words",
      "dedupe",
      "drop_expired",
      "pii",
    ]);
    expect(last()?.order.map((s) => s.kind)).toEqual(order());
    // The knobs travel with the station.
    expect(last()?.order[3]).toEqual({ kind: "min_words", on: true, min: 5 });
    expect(document.activeElement).toBe(
      container.querySelector('[data-intake-station="dedupe"] [data-intake-up="dedupe"]'),
    );
    expect(container.querySelector("[data-intake-moved]")?.textContent).toBe(
      "Máy soi trùng giờ ở trạm 5.",
    );

    // To the top: the Lên button is disabled there, so focus goes to its Xuống.
    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Đưa Máy soi trùng lên" }));
    }
    expect(order()[0]).toBe("dedupe");
    expect(disabled(screen.getByRole("button", { name: "Đưa Máy soi trùng lên" }))).toBe(true);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Đưa Máy soi trùng xuống" }),
    );

    // Down from the top keeps focus on Xuống.
    fireEvent.click(screen.getByRole("button", { name: "Đưa Máy soi trùng xuống" }));
    expect(order()[1]).toBe("dedupe");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Đưa Máy soi trùng xuống" }),
    );
  });

  it("turns a station on, sets the fields, Cân and Kính PII, and the upsert switch", () => {
    const { last, station } = show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Tem hạn" }));
    expect(last()?.order.find((s) => s.kind === "drop_expired")?.on).toBe(true);

    const fields = station("required_fields");
    fireEvent.click(fields.getByRole("checkbox", { name: /ngay_ban_hanh/u }));
    fireEvent.click(fields.getByRole("checkbox", { name: /noi_dung/u }));
    // Kept in the menu's order, whatever order they were ticked in.
    expect(last()?.order.find((s) => s.kind === "required_fields")?.fields).toEqual([
      "noi_dung",
      "ngay_ban_hanh",
    ]);
    fireEvent.click(fields.getByRole("checkbox", { name: /noi_dung/u }));
    expect(last()?.order.find((s) => s.kind === "required_fields")?.fields).toEqual([
      "ngay_ban_hanh",
    ]);

    const scale = station("min_words").getByRole("slider", { name: "Mức tối thiểu" });
    expect(scale.getAttribute("min")).toBe("0");
    expect(scale.getAttribute("max")).toBe("40");
    expect(scale.getAttribute("step")).toBe("5");
    fireEvent.change(scale, { target: { value: "25" } });
    expect(last()?.order.find((s) => s.kind === "min_words")?.min).toBe(25);
    expect(scale.getAttribute("aria-valuetext")).toBe("25 chữ");
    expect(station("min_words").getByText("25 chữ").textContent).toBe("25 chữ");

    const mode = station("pii").getByRole("combobox", { name: "Khi gặp dữ liệu cá nhân" });
    fireEvent.change(mode, { target: { value: "chan" } });
    expect(last()?.order.find((s) => s.kind === "pii")?.mode).toBe("chan");

    const group = screen.getByRole("group", { name: "Công tắc ghi" });
    expect(checked(within(group).getByRole("radio", { name: "Nối thêm" }))).toBe(true);
    fireEvent.click(within(group).getByRole("radio", { name: "Ghi đè theo mã" }));
    expect(last()?.upsert).toBe("ghi_de_theo_ma");
  });

  it("never changes the catalogue's own pipelines", () => {
    const before = JSON.stringify(REFERENCE);
    show(REFERENCE);
    fireEvent.click(screen.getByRole("checkbox", { name: "Bật Máy là chữ" }));
    fireEvent.click(screen.getByRole("button", { name: "Đưa Kính PII lên" }));
    expect(JSON.stringify(REFERENCE)).toBe(before);
  });
});
