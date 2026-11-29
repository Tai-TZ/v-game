import { useRevalidator } from "react-router";

import { loadNotebookZones } from "~/features/progress/load";
import { NotebookPage, NotebookSkeleton } from "~/features/progress/NotebookPage";
import { PROJECTOR_PARAM } from "~/features/projector/projector";

import type { Route } from "./+types/play-notebook";

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  // Projector mode shows no personal data, so it needs no level list either.
  if (new URL(request.url).searchParams.get(PROJECTOR_PARAM) === "1") {
    return { ok: true as const, zones: [] };
  }
  return loadNotebookZones();
}

export const meta: Route.MetaFunction = () => [{ title: "Sổ ôn · V-Game" }];

export function HydrateFallback() {
  return <NotebookSkeleton />;
}

export default function PlayNotebook({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  return <NotebookPage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
