import { useState, type ReactNode } from "react";

import type { ZoneLocation, ZoneStatus } from "./schema";

/**
 * Colour bar per zone; matches each building's roof colour in the installed themes (art §8.4).
 * The operations zone has no building. A location this build does not know (null) gets a line.
 */
export const ZONE_BAR: Readonly<Record<ZoneLocation, string>> = {
  library: "bg-brand",
  watchtower: "bg-ink",
  market: "bg-accent",
  operations: "bg-ink-soft",
};

export const zoneBar = (location: ZoneLocation | null) =>
  location ? ZONE_BAR[location] : "bg-line-strong";

export function ZoneStatusText({
  status,
  className = "",
}: {
  status: ZoneStatus;
  className?: string;
}) {
  return status === "open" ? (
    <span className={`font-semibold text-success ${className}`}>Đang mở</span>
  ) : (
    <span className={`font-medium text-fg-muted ${className}`}>Sắp mở</span>
  );
}

/**
 * Concept tags: bordered rectangles, not pastel pills. `renderConcept` lets a page draw a tag's
 * text as something else (the zone page makes it a glossary Term, whose card then opens under
 * the row, in the element handed to it); the hub's cards leave it out and pay for nothing.
 */
export function ConceptChips({
  concepts,
  className = "",
  renderConcept,
}: {
  concepts: readonly string[];
  className?: string;
  renderConcept?: (concept: string, cardHost: HTMLElement | null) => ReactNode;
}) {
  const [cardHost, setCardHost] = useState<HTMLElement | null>(null);
  if (concepts.length === 0) return null;
  return (
    <>
      <ul className={`flex flex-wrap gap-2 ${className}`}>
        {concepts.map((concept) => (
          <li
            key={concept}
            className="rounded-sm border border-line px-2 py-1 text-xs font-medium text-fg"
          >
            {renderConcept ? renderConcept(concept, cardHost) : concept}
          </li>
        ))}
      </ul>
      {renderConcept && <div ref={setCardHost} />}
    </>
  );
}

/** "Incident" level badge: ink text on the accent tint (≥ 4.5:1 in every theme), icon in accent. */
export function IncidentBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-accent-tint px-2 py-0.5 text-xs font-semibold text-ink">
      <svg
        aria-hidden="true"
        viewBox="0 0 12 12"
        className="size-3 text-accent"
        fill="currentColor"
      >
        <path d="M6 .8 11.6 11H.4Zm-.6 3.7v3h1.2v-3Zm0 4.1v1.2h1.2V8.6Z" />
      </svg>
      Sự cố
    </span>
  );
}
