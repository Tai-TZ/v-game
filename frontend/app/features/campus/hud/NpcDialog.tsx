import { useRef, type ReactNode } from "react";

import { buttonClass } from "~/components/ui/button";
import type { LastNight } from "~/features/redblue/lastNight";

import type { NpcId } from "../layout";
import { linesFor, NPC_ROLES } from "../npcs";
import type { SiteInfo } from "../sites";
import { HubDialog } from "./HubDialog";

interface NpcDialogProps {
  who: NpcId;
  /** Display name from the theme, honorific first in lower case. */
  name: string;
  /** Dialogs with them closed so far in this session. */
  visits: number;
  /** The zone the role leads to (the guard's watchtower, the operator's operations room, which
   * has no building); null for a role without one. */
  site: SiteInfo | null;
  onEnter: () => void;
  onClose: () => void;
  /** The zone's card or its loading frame, under the buttons when the role has a zone. */
  zoneCard: ReactNode;
  /** The watchtower's last night (`useLastNight`, null on the projector): the guard's extra turn. */
  night?: LastNight | null;
}

/**
 * Conversation with one of the four hub NPCs (HubDialog shell): the written lines for this
 * visit, "Vào {zone}" while their zone is open, then "Để sau". Focus starts on the first button.
 */
export function NpcDialog({
  who,
  name,
  visits,
  site,
  onEnter,
  onClose,
  zoneCard,
  night = null,
}: NpcDialogProps) {
  const firstRef = useRef<HTMLButtonElement>(null);
  const role = NPC_ROLES[who];
  const open = site?.status === "open";

  return (
    <HubDialog
      titleId="npc-dialog-title"
      title={name.charAt(0).toLocaleUpperCase("vi") + name.slice(1)}
      subtitle={role.subtitle}
      initialFocus={firstRef}
      onClose={onClose}
    >
      <div className="mt-3 space-y-3 text-base leading-relaxed text-fg">
        {linesFor(who, visits, site?.status ?? "coming_soon", night).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {open && (
          <button ref={firstRef} type="button" onClick={onEnter} className={buttonClass("primary")}>
            Vào {site.name}
          </button>
        )}
        <button
          ref={open ? undefined : firstRef}
          type="button"
          onClick={onClose}
          className={buttonClass("quiet")}
        >
          Để sau
        </button>
      </div>
      {/* No card yet (zones loading or failed): no empty divider either. */}
      {site && zoneCard && <div className="mt-5 border-t border-line pt-5">{zoneCard}</div>}
    </HubDialog>
  );
}
