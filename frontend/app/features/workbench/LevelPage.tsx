import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { LoadError } from "~/components/ui/LoadError";
import { ProjectorLink } from "~/features/projector/ProjectorLink";

import type { BenchPageData } from "./api";
import { ComingSoon } from "./ComingSoon";
import { BACK_TO_LEVELS } from "./copy";
import { WorkbenchPage } from "./WorkbenchPage";

const levelsUrl = (zoneId: string | null) => (zoneId ? `/play/${zoneId}` : "/play");

/** `/play/:zoneId/:levelId`: the workbench, or the not-found / error state (§8.7). */
export function LevelPage({ data, onRetry }: { data: BenchPageData; onRetry: () => void }) {
  const back = levelsUrl(data.zoneId);
  switch (data.kind) {
    case "ready":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS} width="6xl">
          <WorkbenchPage
            key={data.env.level.id}
            env={data.env}
            starter={data.starter}
            back={back}
          />
        </PageFrame>
      );
    case "coming-soon":
      return <ComingSoon back={back} level={data.level} />;
    case "not-found":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS}>
          <h1 className="vg-page-title">Không tìm thấy màn này</h1>
          <p className="mt-3 text-fg-muted">Đường dẫn không khớp màn nào của khu.</p>
          <ProjectorLink to={back} className={buttonClass("primary", "mt-8")}>
            {BACK_TO_LEVELS}
          </ProjectorLink>
        </PageFrame>
      );
    case "error":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS}>
          <LoadError
            title="Chưa tải được màn này."
            onRetry={onRetry}
            back={
              <ProjectorLink to={back} className={buttonClass("trailing")}>
                {BACK_TO_LEVELS}
              </ProjectorLink>
            }
          />
        </PageFrame>
      );
  }
}
