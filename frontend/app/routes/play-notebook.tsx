import { useRevalidator } from "react-router";

import { loadNotebookZones } from "~/features/progress/load";
import { NotebookPage } from "~/features/progress/NotebookPage";
import { PROJECTOR_PARAM } from "~/features/projector/projector";
import { readContent } from "~/lib/content.server";

import type { Route } from "./+types/play-notebook";

/** Runs at build time only: the page's HTML carries the level list, so a page opened by its
 * address has nothing left to load. */
export async function loader() {
  const list = await loadNotebookZones(readContent);
  if (!list.ok) throw new Error("/play/so-on has no page to write: the zones did not load.");
  return list;
}

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  // Projector mode shows no personal data, so it needs no level list either.
  if (new URL(request.url).searchParams.get(PROJECTOR_PARAM) === "1") {
    return { ok: true as const, zones: [] };
  }
  return loadNotebookZones();
}

export const meta: Route.MetaFunction = () => [{ title: "Sổ ôn · V-Game" }];

export default function PlayNotebook({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  return <NotebookPage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
