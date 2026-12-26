import { useEffect, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import { ProjectorLink } from "~/features/projector/ProjectorLink";

import { fetchZone, fetchZones } from "./api";
import type { Zone, ZoneSummary } from "./schema";

/** Where a learner goes on to from a level. */
export interface NextStep {
  kind: "level" | "zone";
  name: string;
  to: string;
}

export function nextLevel(zone: Pick<Zone, "id" | "levels">, levelId: string): NextStep | null {
  const here = zone.levels.find((level) => level.id === levelId);
  if (!here) return null;
  const [next] = zone.levels
    .filter((level) => level.status === "open" && level.order > here.order)
    .sort((a, b) => a.order - b.order);
  return next ? { kind: "level", name: next.title, to: `/play/${zone.id}/${next.id}` } : null;
}

export function nextZone(zones: readonly ZoneSummary[], zoneId: string): NextStep | null {
  const here = zones.findIndex((zone) => zone.id === zoneId);
  if (here === -1) return null;
  const next = zones.slice(here + 1).find((zone) => zone.status === "open");
  return next ? { kind: "zone", name: next.name, to: `/play/${next.id}` } : null;
}

/** The next open level of the zone, or after its last one the next open zone. Never rejects:
 * without the site's files the way back to the list is still there. */
export async function findNextStep(zoneId: string, levelId: string): Promise<NextStep | null> {
  try {
    return nextLevel(await fetchZone(zoneId), levelId) ?? nextZone(await fetchZones(), zoneId);
  } catch {
    return null;
  }
}

/** `wanted`: the level has a star. Null until then, until it is known, and when there is none. */
export function useNextStep(zoneId: string, levelId: string, wanted: boolean): NextStep | null {
  const [step, setStep] = useState<NextStep | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    void findNextStep(zoneId, levelId).then((found) => {
      if (here) setStep(found);
    });
    return () => {
      here = false;
    };
  }, [zoneId, levelId, wanted]);
  return step;
}

const LABEL_VI = {
  level: (name: string) => `Sang màn kế: ${name}`,
  zone: (name: string) => `Sang khu kế: ${name}`,
} as const;

/** `lead`: every star is won, so going on is the main thing left to do. */
export function NextLink({ step, lead = false }: { step: NextStep; lead?: boolean }): ReactElement {
  return (
    <ProjectorLink
      to={step.to}
      prefetch="intent"
      data-next-step={step.kind}
      className={buttonClass(lead ? "primary" : "secondary")}
    >
      {LABEL_VI[step.kind](step.name)}
    </ProjectorLink>
  );
}
