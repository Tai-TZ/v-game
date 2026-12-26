import { useEffect } from "react";
import { useRevalidator } from "react-router";

import { loadZonePage, type ZonePageData } from "~/features/zones/page";
import { ZoneSchema } from "~/features/zones/schema";
import { ZonePage } from "~/features/zones/ZonePage";
import { readContent } from "~/lib/content.server";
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

export default function PlayZone({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  // A page opened by its address has its data in the HTML and never runs clientLoader.
  useEffect(() => {
    void wakeApi();
  }, []);
  return <ZonePage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
