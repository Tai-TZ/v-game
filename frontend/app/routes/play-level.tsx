import { lazy, Suspense } from "react";
import { useRevalidator } from "react-router";

import { simLevel } from "~/features/ops/levels";
import { OpsBoundary, OpsLevelPlaceholder } from "~/features/ops/OpsLevelPlaceholder";
import { useRecordVisit } from "~/features/progress/useRecordVisit";
import { loadLevelPage, type LevelPageData } from "~/features/workbench/api";
import { LevelPage, LevelPageSkeleton } from "~/features/workbench/WorkbenchPage";
import { wakeApi } from "~/lib/wake";

import type { Route } from "./+types/play-level";

/** Trạm vận hành's page and its d3 board: its own chunk, fetched only for a simulation level. */
const OpsLevelPage = lazy(() => import("~/features/ops/OpsLevelPage"));
/** Phòng điều khiển, the zone's second level: its own chunk under the same lazy boundary. */
const ControlRoomPage = lazy(() => import("~/features/ops/control/ControlRoomPage"));
/** The Library's Cổng nạp liệu, with its cosine table: its own chunk, same boundary. */
const IntakePage = lazy(() => import("~/features/library-intake/IntakePage"));
/** The market's Lịch sử phình to: its own chunk, same boundary. */
const HistoryPage = lazy(() => import("~/features/history-compaction/HistoryPage"));

export async function clientLoader({ params }: Route.ClientLoaderArgs): Promise<LevelPageData> {
  // A known simulation opens before any fetch: it runs in the browser and never needs the API
  // (Task 4 ruling 1). Every other level has a run ahead of it, so the API is woken now.
  const level = simLevel(params.zoneId, params.levelId);
  if (level) return { kind: "simulation", level };
  void wakeApi();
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
  // The place to come back to (Tiếp tục), once the level is playable; a simulation is at once.
  const sim = loaderData.kind === "simulation" ? loaderData.level : null;
  const ready = loaderData.kind === "ready" ? loaderData : null;
  useRecordVisit(sim?.zoneId ?? ready?.zoneId ?? null, sim?.id ?? ready?.env.level.id ?? null);
  // A simulation runs in the browser and has no bench: never the workbench. The placeholder
  // holds the title and brief while the station's chunk arrives, and stays with "Tải lại trang"
  // if it never does.
  if (loaderData.kind === "simulation") {
    const { id } = loaderData.level;
    const SimPage =
      id === "ops-control-room"
        ? ControlRoomPage
        : id === "library-intake"
          ? IntakePage
          : id === "history-compaction"
            ? HistoryPage
            : OpsLevelPage;
    return (
      <OpsBoundary level={loaderData.level}>
        <Suspense fallback={<OpsLevelPlaceholder level={loaderData.level} />}>
          <SimPage level={loaderData.level} />
        </Suspense>
      </OpsBoundary>
    );
  }
  return <LevelPage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
