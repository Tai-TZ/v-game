// Test-only helper (vitest): lays a pipeline out on the page's conveyor the way a learner would,
// with the Lên buttons, the switches, the knobs and the Công tắc ghi. Never imported by app code.
import { fireEvent, screen } from "@testing-library/react";

import { FIELDS, type Pipeline } from "./config";
import { STATION_VI, UPSERT_VI } from "./copy";

const order = () =>
  [...document.querySelectorAll("[data-intake-station]")].map((n) =>
    n.getAttribute("data-intake-station"),
  );

const inStation = (kind: string, selector: string): HTMLInputElement => {
  const node = document.querySelector<HTMLInputElement>(
    `[data-intake-station="${kind}"] ${selector}`,
  );
  if (!node) throw new Error(`no ${selector} on ${kind}`);
  return node;
};

export function arrange(target: Pipeline): void {
  target.order.forEach((s, i) => {
    let at = order().indexOf(s.kind);
    while (at > i) {
      fireEvent.click(screen.getByRole("button", { name: `Đưa ${STATION_VI[s.kind].name} lên` }));
      at -= 1;
    }
  });
  for (const s of target.order) {
    const on = screen.getByRole<HTMLInputElement>("checkbox", {
      name: `Bật ${STATION_VI[s.kind].name}`,
    });
    if (on.checked !== s.on) fireEvent.click(on);
    if (s.kind === "required_fields") {
      for (const field of FIELDS) {
        const box = inStation(s.kind, `[data-intake-field="${field}"]`);
        if (box.checked !== (s.fields ?? []).includes(field)) fireEvent.click(box);
      }
    }
    if (s.kind === "min_words") {
      fireEvent.change(inStation(s.kind, '[data-intake-field="min"]'), {
        target: { value: String(s.min ?? 0) },
      });
    }
    if (s.kind === "pii") {
      fireEvent.change(inStation(s.kind, '[data-intake-field="mode"]'), {
        target: { value: s.mode ?? "che" },
      });
    }
  }
  const radio = screen.getByRole<HTMLInputElement>("radio", { name: UPSERT_VI[target.upsert] });
  if (!radio.checked) fireEvent.click(radio);
  const shown = order();
  if (shown.join() !== target.order.map((s) => s.kind).join()) {
    throw new Error(`arranged ${shown.join()}`);
  }
}
