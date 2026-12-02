import { PageFrame } from "~/components/PageFrame";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";
import type { SimulationLevel } from "~/features/workbench/api";

/**
 * A simulation level's page while its lazy chunk (OpsLevelPage) loads: the Suspense fallback of
 * the level route. It names the level and says the station is opening; never the workbench.
 */
export function OpsLevelPlaceholder({ level }: { level: SimulationLevel }) {
  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS}>
      <div data-ops-placeholder="">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
        <p className="mt-3 max-w-prose text-lg text-fg-muted">{level.brief}</p>
        <p role="status" className="mt-8 text-base font-semibold text-fg">
          Đang mở trạm…
        </p>
      </div>
    </PageFrame>
  );
}
