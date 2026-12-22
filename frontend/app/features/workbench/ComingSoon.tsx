import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { ProjectorLink } from "~/features/projector/ProjectorLink";

import { BACK_TO_LEVELS } from "./copy";

/**
 * A level zones.json lists as coming (Watchtower: W2 and W3). Its address is one a learner can
 * reach from a shared link or a typed guess, so it gets what the zone page shows for it -- the
 * title and its line -- instead of the page for an address that matches nothing.
 */
export function ComingSoon({
  back,
  level,
}: {
  back: string;
  level: { title: string; brief: string };
}) {
  return (
    <PageFrame back={back} backLabel={BACK_TO_LEVELS}>
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
        {level.title}
      </h1>
      <p className="mt-2 text-sm font-medium text-fg-muted">Sắp mở</p>
      <p className="mt-3 max-w-prose text-lg text-fg-muted">{level.brief}</p>
      <ProjectorLink to={back} className={buttonClass("primary", "mt-8")}>
        {BACK_TO_LEVELS}
      </ProjectorLink>
    </PageFrame>
  );
}
