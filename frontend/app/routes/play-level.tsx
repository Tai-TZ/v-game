import { lazy, Suspense, useDeferredValue, useEffect } from "react";
import { useRevalidator } from "react-router";

import { RestoreScroll } from "~/components/RestoreScroll";
import { OpsBoundary, OpsLevelPlaceholder } from "~/features/ops/OpsLevelPlaceholder";
import { isSimRoute, loadSimLevel } from "~/features/ops/sim-routes";
import { useRecordVisit } from "~/features/progress/useRecordVisit";
import { loadLevelPage, type LevelPageData } from "~/features/workbench/api";
import { LevelPage } from "~/features/workbench/WorkbenchPage";
import { readContent } from "~/lib/content.server";
import { useHydrated } from "~/lib/useHydrated";
import { wakeApi } from "~/lib/wake";

import type { Route } from "./+types/play-level";

/** Each simulation level's page: its own lazy chunk, fetched only for that level. */
const SIM_CHUNKS = {
  "library-intake": () => import("~/features/library-intake/IntakePage"),
  "history-compaction": () => import("~/features/history-compaction/HistoryPage"),
  "context-packing": () => import("~/features/context-packing/PackingPage"),
  "model-routing": () => import("~/features/model-routing/RoutingPage"),
  "ops-rush-hour": () => import("~/features/ops/OpsLevelPage"),
  "ops-control-room": () => import("~/features/ops/control/ControlRoomPage"),
} as const;
const OpsLevelPage = lazy(SIM_CHUNKS["ops-rush-hour"]);
const SIM_PAGES: Readonly<Record<string, typeof OpsLevelPage>> = {
  "library-intake": lazy(SIM_CHUNKS["library-intake"]),
  "history-compaction": lazy(SIM_CHUNKS["history-compaction"]),
  "context-packing": lazy(SIM_CHUNKS["context-packing"]),
  "model-routing": lazy(SIM_CHUNKS["model-routing"]),
  "ops-rush-hour": OpsLevelPage,
  "ops-control-room": lazy(SIM_CHUNKS["ops-control-room"]),
};

/** Runs at build time only: the page's HTML carries its data, so a page opened by its address
 * has nothing left to load. */
export async function loader({ params }: Route.LoaderArgs): Promise<LevelPageData> {
  const page = await loadLevelPage(params.zoneId, params.levelId, readContent);
  if (page.kind === "not-found" || page.kind === "error") {
    throw new Error(`/play/${params.zoneId}/${params.levelId} has no page to write: ${page.kind}`);
  }
  return page;
}

export async function clientLoader({ params }: Route.ClientLoaderArgs): Promise<LevelPageData> {
  // A known simulation opens before any fetch: it runs in the browser and never needs the API
  // (Task 4 ruling 1). Every other level has a run ahead of it, so the API is woken now.
  if (isSimRoute(params.zoneId, params.levelId)) {
    // Start on the page's chunk while the level's words load; a failure shows when it renders.
    const chunk = SIM_CHUNKS[params.levelId as keyof typeof SIM_CHUNKS];
    void chunk().catch(() => undefined);
    const level = await loadSimLevel(params.zoneId, params.levelId);
    if (level) return { kind: "simulation", level };
  }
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

export default function PlayLevel({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  // Deferred: until the station's chunk is here, React leaves the head of the page's HTML as it is.
  // At once, it would hide that head and draw the same one again beside it.
  const hydrated = useDeferredValue(useHydrated());
  // The place to come back to (Tiếp tục), once the level is playable; a simulation is at once.
  const sim = loaderData.kind === "simulation" ? loaderData.level : null;
  const ready = loaderData.kind === "ready" ? loaderData : null;
  useRecordVisit(sim?.zoneId ?? ready?.zoneId ?? null, sim?.id ?? ready?.env.level.id ?? null);
  // A page opened by its address has its data in the HTML and never runs clientLoader.
  useEffect(() => {
    if (ready) void wakeApi();
  }, [ready]);
  // A simulation runs in the browser and has no bench: never the workbench. The placeholder
  // holds the title and brief while the station's chunk arrives, and stays with "Tải lại trang"
  // if it never does.
  // It is also what the build writes: a station reads this browser's storage as it opens.
  if (loaderData.kind === "simulation") {
    const SimPage = SIM_PAGES[loaderData.level.id] ?? OpsLevelPage;
    const opening = <OpsLevelPlaceholder level={loaderData.level} />;
    return (
      <OpsBoundary level={loaderData.level}>
        <Suspense fallback={opening}>
          {hydrated ? (
            <>
              <SimPage level={loaderData.level} />
              <RestoreScroll />
            </>
          ) : (
            opening
          )}
        </Suspense>
      </OpsBoundary>
    );
  }
  return <LevelPage data={loaderData} onRetry={() => void revalidator.revalidate()} />;
}
