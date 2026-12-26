import { useEffect } from "react";

import { ZoneStatusText } from "~/features/zones/ui";

import { NPCS, siteFor, talkSpot, type Speaker, type Vec2 } from "../layout";
import type { SiteInfoMap } from "../sites";
import { hubStore, useHub } from "../store";
import { labelElements, labelSizes, type LabelId } from "./labels";

const ZONES = ["library", "watchtower", "market"] as const;
const BOX = "absolute top-0 left-0 will-change-transform";

/**
 * A click on a label walks to what it names, wherever the label sits over the scene (QA r4);
 * the badge's walk opens the dialog on arrival, like a click on the librarian. Mouse-down keeps
 * focus where it was, so the movement keys still reach the scene.
 */
const walk = (goal: Vec2, talk: Speaker | null = null) => ({
  tabIndex: -1,
  onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
  onClick: () => {
    const state = hubStore.getState();
    if (state.dialog) return;
    state.walkTo(goal);
    state.motion.talkOnArrival = talk;
  },
});

const register = (id: LabelId) => (element: HTMLElement | null) => {
  if (element) labelElements.set(id, element);
  else labelElements.delete(id);
};

const LABEL =
  "pointer-events-auto cursor-pointer rounded-md border-2 border-edge bg-surface px-2 py-1 text-xs font-semibold whitespace-nowrap text-fg";

const BADGE =
  "pointer-events-auto grid size-7 cursor-pointer place-items-center rounded-md border-2 border-edge bg-accent text-lg leading-none font-bold text-on-brand";

/**
 * Building labels and the people's "!" badges as plain DOM (no text in WebGL). The librarian's
 * shows until she is met; each NPC's shows once she is, until that NPC is met (npc-cast v0.4
 * §7.1). The frame loop
 * positions each element through its ref, only in frames that render, and reveals it there
 * (labels start `hidden` so none flashes at the corner before the first frame). Hidden from
 * assistive tech and out of the tab order: the "Các khu" list has the same names and actions.
 * The open watchtower's label adds `night`, the last night played there ("Đêm qua: ...", spec
 * §4.6): DOM only, no draw call. So is the operations room's, which stands over its operator.
 */
export function WorldLabels({ sites, night }: { sites: SiteInfoMap; night: string | null }) {
  // A string, so the selector's result compares by value: the speakers whose badge shows.
  const badges = useHub((state) =>
    state.dialog
      ? ""
      : !state.met.lan
        ? "lan"
        : NPCS.filter(({ id }) => !state.met[id])
            .map(({ id }) => id)
            .join(" "),
  ).split(" ");

  // Sizes for keeping labels on screen and out from under the buttons, measured on show and on
  // text change only, so the frame loop never reads layout. A hidden label measures 0.
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        for (const [id, element] of labelElements) {
          if (element !== target || element.offsetWidth === 0) continue;
          labelSizes.set(id, { width: element.offsetWidth, height: element.offsetHeight });
        }
      }
      hubStore.getState().wake();
    });
    for (const element of labelElements.values()) observer.observe(element);
    return () => {
      observer.disconnect();
      labelSizes.clear();
    };
  }, []);
  return (
    <div
      aria-hidden="true"
      data-world-labels=""
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {ZONES.map((id) => (
        <div key={id} ref={register(id)} hidden className={BOX}>
          <button type="button" {...walk(siteFor(id).door)} className={LABEL}>
            {sites[id].name} · <ZoneStatusText status={sites[id].status} />
            {id === "watchtower" && sites[id].status === "open" && night && (
              <span data-last-night="" className="block font-normal text-fg-muted">
                {night}
              </span>
            )}
          </button>
        </div>
      ))}
      {(["lan", ...NPCS.map(({ id }) => id)] as const).map((who) => (
        <div
          key={who}
          ref={register(who)}
          hidden
          className={who === "operator" ? `${BOX} flex flex-col items-center gap-1` : BOX}
        >
          {badges.includes(who) && (
            <button type="button" data-badge={who} {...walk(talkSpot(who), who)} className={BADGE}>
              !
            </button>
          )}
          {/* The operations room has no building (spec 2026-12-01 §4.4): its label stands over
              the operator, under her badge, and a click walks to her, as the badge does. */}
          {who === "operator" && (
            <button
              type="button"
              data-zone-label="operations"
              {...walk(talkSpot(who), who)}
              className={LABEL}
            >
              {sites.operations.name} · <ZoneStatusText status={sites.operations.status} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
