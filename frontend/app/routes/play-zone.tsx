import { useEffect } from "react";
import { useRevalidator } from "react-router";

import { PageFrame } from "~/components/PageFrame";
import { RestoreScroll } from "~/components/RestoreScroll";
import { TermText, termChip } from "~/features/glossary/Term";
import { loadZonePage, type ZonePageData } from "~/features/zones/page";
import { ZoneSchema, type Zone } from "~/features/zones/schema";
import { ConceptChips, zoneBar, ZoneStatusText } from "~/features/zones/ui";
import { ZonePage } from "~/features/zones/ZonePage";
import { readContent } from "~/lib/content.server";
import { useHydrated } from "~/lib/useHydrated";
import { wakeApi } from "~/lib/wake";

import type { Route } from "./+types/play-zone";

/** Runs at build time only: the page's HTML carries its data, so a page opened by its address
 * has nothing left to load. */
export async function loader({ params }: Route.LoaderArgs) {
  const zone = await readContent(`/zones/${params.zoneId}`, ZoneSchema);
  return { kind: zone.status === "open" ? "open" : "locked", zone } satisfies ZonePageData;
}

export function clientLoader({ params }: Route.ClientLoaderArgs) {
  void wakeApi();
  return loadZonePage(params.zoneId);
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  {
    title:
      loaderData.kind === "open" || loaderData.kind === "locked"
        ? `${loaderData.zone.name} · V-Game`
        : "Khu học · V-Game",
  },
];

/**
 * What the build writes into a zone's HTML: ZonePage's head, and still blocks (no shimmer, art
 * §9.4) where its levels go. The levels show what this browser keeps, which the build cannot
 * know. A screen tall at least, so the footer is not seen moving when the levels arrive.
 */
function ZoneOpening({ zone }: { zone: Zone }) {
  return (
    <PageFrame
      back={zone.location ? `/play?at=${zone.location}` : "/play"}
      backLabel="Về khuôn viên"
    >
      <div aria-hidden="true" className={`h-[5px] w-12 ${zoneBar(zone.location)}`} />
      <div className="mt-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
          {zone.name}
        </h1>
        <ZoneStatusText status={zone.status} className="text-sm" />
      </div>
      <p className="mt-3 max-w-prose text-lg text-fg-muted">
        <TermText text={zone.summary} ids={["agent"]} />
      </p>
      <ConceptChips concepts={zone.concepts} className="mt-4" renderConcept={termChip} />
      <div aria-hidden="true" className="mt-10 min-h-dvh space-y-4">
        {zone.levels.map((level) => (
          <div key={level.id} className="h-28 rounded-md bg-subtle" />
        ))}
      </div>
      <p role="status" className="sr-only">
        Đang tải khu
      </p>
    </PageFrame>
  );
}

export default function PlayZone({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  const hydrated = useHydrated();
  // A page opened by its address has its data in the HTML and never runs clientLoader.
  useEffect(() => {
    void wakeApi();
  }, []);
  if (!hydrated && "zone" in loaderData) return <ZoneOpening zone={loaderData.zone} />;
  return (
    <>
      <ZonePage data={loaderData} onRetry={() => void revalidator.revalidate()} />
      <RestoreScroll />
    </>
  );
}
