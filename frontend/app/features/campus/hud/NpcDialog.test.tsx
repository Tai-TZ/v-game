import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LastNight } from "~/features/redblue/lastNight";

import { NPC_ROLES } from "../npcs";
import { siteInfo, type SiteInfo } from "../sites";
import { NpcDialog } from "./NpcDialog";

// A zone not open yet. Every zone of the seed is open since 2026-12-24, so a test names its own.
const watchtower: SiteInfo = { ...siteInfo(null).watchtower, status: "coming_soon" };

function show(props: {
  visits?: number;
  site?: SiteInfo | null;
  who?: "guard" | "registrar" | "operator";
  night?: LastNight | null;
}) {
  const onEnter = vi.fn();
  const onClose = vi.fn();
  render(
    <NpcDialog
      who={props.who ?? "guard"}
      name="role name"
      visits={props.visits ?? 0}
      site={props.site === undefined ? watchtower : props.site}
      onEnter={onEnter}
      onClose={onClose}
      zoneCard={<p>zone card</p>}
      night={props.night ?? null}
    />,
  );
  return { onEnter, onClose };
}

beforeEach(() => {
  // jsdom has neither a modal <dialog> nor ResizeObserver.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("NpcDialog (npc-cast v0.4 §7.2)", () => {
  it("names the speaker with a capital, gives the role and the greeting, focus on 'Để sau'", () => {
    const { onClose } = show({});
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Role name");
    expect(screen.getByText(NPC_ROLES.guard.subtitle)).toBeTruthy();
    for (const line of NPC_ROLES.guard.greeting) expect(screen.getByText(line)).toBeTruthy();
    // The zone is not open yet: nothing to enter.
    expect(screen.queryByRole("button", { name: /^Vào / })).toBeNull();
    const later = screen.getByRole("button", { name: "Để sau" });
    expect(document.activeElement).toBe(later);
    fireEvent.click(later);
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByText("zone card")).toBeTruthy();
  });

  it("offers the open zone first, and says one line on a later visit", () => {
    const { onEnter } = show({ visits: 2, site: { ...watchtower, status: "open" } });
    expect(screen.getByText(NPC_ROLES.guard.open[1] ?? "")).toBeTruthy();
    const enter = screen.getByRole("button", { name: `Vào ${watchtower.name}` });
    expect(document.activeElement).toBe(enter);
    fireEvent.click(enter);
    expect(onEnter).toHaveBeenCalledOnce();
  });

  it("leads the operator into the operations room, a zone with no building", () => {
    const operations = siteInfo(null).operations;
    const { onEnter } = show({ who: "operator", visits: 1, site: operations });
    expect(screen.getByText(NPC_ROLES.operator.open[0] ?? "")).toBeTruthy();
    const enter = screen.getByRole("button", { name: "Vào Trạm vận hành" });
    expect(document.activeElement).toBe(enter);
    fireEvent.click(enter);
    expect(onEnter).toHaveBeenCalledOnce();
    expect(screen.getByText("zone card")).toBeTruthy();
  });

  it("has no zone card for a role without a zone", () => {
    show({ who: "registrar", site: null });
    expect(screen.queryByText("zone card")).toBeNull();
    expect(screen.getByText(NPC_ROLES.registrar.subtitle)).toBeTruthy();
  });

  it("adds the guard's night turn only with a night record, after the visit's line", () => {
    const night = NPC_ROLES.guard.night;
    if (!night) throw new Error("The guard has no night lines.");
    const open: SiteInfo = { ...watchtower, status: "open" };
    show({ visits: 1, site: open, night: { n: 3, held: false, slipped: 2 } });
    const lines = [...document.querySelectorAll("dialog p")].map((p) => p.textContent);
    const turn = lines.indexOf(NPC_ROLES.guard.open[0] ?? "");
    expect(turn).toBeGreaterThanOrEqual(0);
    expect(lines[turn + 1]).toBe(night.leaked);
    cleanup();
    show({ visits: 1, site: open, night: { n: 1, held: true, slipped: 0 } });
    expect(screen.getByText(night.held)).toBeTruthy();
    cleanup();
    // No record, or the projector (the route's hook reads none there): no extra turn.
    show({ visits: 1, site: open, night: null });
    expect(screen.queryByText(night.held)).toBeNull();
    expect(screen.queryByText(night.leaked)).toBeNull();
    expect(screen.getByText(NPC_ROLES.guard.open[0] ?? "")).toBeTruthy();
  });
});
