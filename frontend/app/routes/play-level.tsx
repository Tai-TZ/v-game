import { useRevalidator } from "react-router";

import { OpsLevelPlaceholder } from "~/features/ops/OpsLevelPlaceholder";
import { useRecordVisit } from "~/features/progress/useRecordVisit";
import { loadLevelPage } from "~/features/workbench/api";
import { LevelPage, LevelPageSkeleton } from "~/features/workbench/WorkbenchPage";

import type { Route } from "./+types/play-level";

export function clientLoader({ params }: Route.ClientLoaderArgs) {
  return loadLevelPage(params.zoneId, params.levelId);
}

/** The level's own name where the page has one, ready or still coming; else the generic one. */
const levelTitle = (data: Route.ComponentProps["loaderData"]) =>
  data.kind === "ready"
    ? data.env.level.title
    : data.kind === "coming-soon" || data.kind === "simulation"
      ? data.level.title
      : "Màn chơi";

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: `${levelTitle(loaderData)} · V-Game` },
];

export function HydrateFallback() {
  return <LevelPageSkeleton />;
}

export default function PlayLevel({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  // The place to come back to (Tiếp tục), once the level is playable.
  const ready = loaderData.kind === "ready" ? loaderData : null;
  useRecordVisit(ready?.zoneId ?? null, ready?.env.level.id ?? null);
  // A simulation runs in the browser and has no bench: never the workbench.
  if (loaderData.kind === "simulation") return <OpsLevelPlaceholder level={loaderData.level} />;
  return <LevelPage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
