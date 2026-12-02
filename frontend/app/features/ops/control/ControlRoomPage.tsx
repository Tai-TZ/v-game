import { PageFrame } from "~/components/PageFrame";
import type { SimulationLevel } from "~/features/workbench/api";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";

/**
 * Phòng điều khiển's page: its own lazy chunk of the level route, as OpsLevelPage is for Giờ cao
 * điểm. Task 1 ships the way in only (the route, the zone entry, the scenario); this page names
 * the level and says the screens are still being fitted, and Task 3 replaces it with the rule
 * builder and the strips. The frame is the final page's width (6xl), so nothing jumps then.
 */
export default function ControlRoomPage({ level }: { level: SimulationLevel }) {
  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-ops-control-page="" className="max-w-prose">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
        <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
        <p role="status" className="mt-8 text-base font-semibold text-fg">
          Phòng điều khiển đang lắp màn hình…
        </p>
      </div>
    </PageFrame>
  );
}
