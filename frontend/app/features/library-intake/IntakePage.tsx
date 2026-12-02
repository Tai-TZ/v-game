import type { ReactElement } from "react";

import { PageFrame } from "~/components/PageFrame";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";
import type { SimulationLevel } from "~/features/workbench/api";

import cosines from "./data/cosines.json";

/** The cases the precomputed table grades (scenario §6): 10 when the table is whole. */
const CASES = Object.keys(cosines.cases).length;

/**
 * Cổng nạp liệu's page, the level route's lazy chunk for `library-intake` (library-intake
 * design §3). A placeholder until the conveyor lands (plan Task 3): it holds the level's name and
 * already carries the cosine table, so check-bundle.mjs measures the chunk with its data.
 */
export default function IntakePage({ level }: { level: SimulationLevel }): ReactElement {
  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-intake-page="" className="max-w-prose">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{level.title}</h1>
        <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
        <p role="status" className="mt-8 text-base font-semibold text-fg">
          Băng chuyền đang được lắp. Bảng chấm đã tính sẵn cho {CASES} câu.
        </p>
      </div>
    </PageFrame>
  );
}
