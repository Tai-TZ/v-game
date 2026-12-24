import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { LoadError } from "~/components/ui/LoadError";
import { CheckIcon } from "~/components/ui/icons";
import { TermText, termChip } from "~/features/glossary/Term";
import { glossaryHref } from "~/features/glossary/terms";
import { readMicro } from "~/features/micro/lastResult";
import { microHref, warmupsBefore } from "~/features/micro/registry";
import { levelStars, readProgress } from "~/features/progress/progress";
import { StarRow } from "~/features/progress/StarRow";
import { readVisit } from "~/features/progress/visit";
import { useProjector } from "~/features/projector/projector";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { SessionExport } from "~/features/session/SessionExport";

import type { ZonePageData } from "./page";
import type { Zone } from "./schema";
import { ConceptChips, IncidentBadge, zoneBar, ZoneStatusText } from "./ui";

const BACK_LABEL = "Về khuôn viên";
/** Quiet, except on a phone: there a link that wraps starts its text on the page's own edge. */
const EXIT_LINK = buttonClass("inline", "sm:ml-0 sm:px-5");

/** The hub URL that puts the player back at this zone's door (art §4.6). A location without a
 * building is ignored by the hub (`parseArrival`); one this build does not know is left off. */
const hubAt = (zone: Zone | null) => (zone?.location ? `/play?at=${zone.location}` : "/play");

function Frame({ back, children }: { back: string; children: ReactNode }) {
  return (
    <PageFrame back={back} backLabel={BACK_LABEL}>
      {children}
    </PageFrame>
  );
}

function ZoneHeader({ zone }: { zone: Zone }) {
  return (
    <>
      <div aria-hidden="true" className={`h-[5px] w-12 ${zoneBar(zone.location)}`} />
      <div className="mt-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-4">
        <h1 className="vg-page-title">{zone.name}</h1>
        <ZoneStatusText status={zone.status} className="text-sm" />
      </div>
      <p className="mt-3 max-w-prose text-lg text-fg-muted">
        <TermText text={zone.summary} ids={["agent"]} />
      </p>
      <ConceptChips concepts={zone.concepts} className="mt-4" renderConcept={termChip} />
    </>
  );
}

/** A warm-up already checked: its last score in words beside an icon, not in colour alone. */
function WarmupDone({ lessonId }: { lessonId: string }) {
  const [last] = useState(() => readMicro(lessonId));
  // The projected page is the room's: what this browser kept is the teacher's own result.
  const projector = useProjector().on;
  if (!last || projector) return null;
  return (
    <span data-warmup-done="" className="flex items-center gap-1 text-sm font-semibold">
      <CheckIcon className="size-4 shrink-0 text-success" />
      Đã làm · {last.score}/{last.total}
    </span>
  );
}

/**
 * What this browser kept of the player's own progress: stars and the level last opened. The
 * projected page is the room's, so projector mode reads nothing (R1).
 */
function useMyRecord() {
  const [record] = useState(() => ({ progress: readProgress(), visit: readVisit() }));
  return useProjector().on ? null : record;
}

const byOrder = (zone: Zone) => [...zone.levels].sort((a, b) => a.order - b.order);

/** `/play/:zoneId`: an open zone with its levels, or the locked / not found / error state. */
export function ZonePage({ data, onRetry }: { data: ZonePageData; onRetry: () => void }) {
  const mine = useMyRecord();
  switch (data.kind) {
    case "open": {
      // The level last opened in this zone is the one to go back to; with none, the first. A
      // level that has gone back to "coming soon" since is not a place to go back to.
      const levels = byOrder(data.zone);
      const visited = levels.find(
        (level) =>
          level.status === "open" &&
          mine?.visit?.zone === data.zone.id &&
          mine.visit.level === level.id,
      );
      return (
        <Frame back={hubAt(data.zone)}>
          <ZoneHeader zone={data.zone} />
          <ol className="mt-10 space-y-4">
            {levels.flatMap((level, index) => [
              // A warm-up micro lesson sits just before the level it prepares: optional, never a
              // step in the way (roadmap X18).
              ...warmupsBefore(data.zone.id, level.id).map((lesson) => (
                <li
                  key={`vi-mo-${lesson.id}`}
                  data-warmup-row=""
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 vg-card px-5 py-3"
                >
                  <p className="text-sm">
                    <span className="font-semibold">Khởi động 2 phút</span>
                    <span className="text-fg-muted"> · {lesson.title} · không tính sao</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <WarmupDone lessonId={lesson.id} />
                    {/* On a line of its own (a phone) its text starts where the row's text does;
                        at the end of a wide row `mr-2` ends it where "Vào màn" ends its own. */}
                    <ProjectorLink
                      to={microHref(lesson)}
                      prefetch="intent"
                      aria-label={`Làm bài khởi động ${lesson.title}`}
                      className={buttonClass("inline", "mr-2")}
                    >
                      Làm bài khởi động
                    </ProjectorLink>
                  </div>
                </li>
              )),
              <li
                key={level.id}
                data-level={level.id}
                data-level-status={level.status}
                data-look={level.status === "open" ? "open" : "coming"}
                className={`grid grid-cols-[2rem_1fr] gap-x-4 p-5 sm:grid-cols-[2rem_1fr_auto] ${
                  level.status === "open"
                    ? "vg-card"
                    : "rounded-md border border-dashed border-fg-muted bg-subtle text-fg-muted"
                }`}
              >
                <span aria-hidden="true" className="text-2xl font-bold text-fg-muted tabular-nums">
                  {level.order}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-lg font-semibold">{level.title}</h2>
                    {level.kind === "incident" && <IncidentBadge />}
                    {level.status === "open" && mine && (
                      <StarRow stars={levelStars(mine.progress, data.zone.id, level.id)} />
                    )}
                    {visited?.id === level.id && mine && (
                      <span
                        data-last-visited=""
                        className="rounded-sm bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand"
                      >
                        {/* A level with all three stars is done, not in the making. */}
                        {levelStars(mine.progress, data.zone.id, level.id) >= 3
                          ? "Lần trước"
                          : "Đang làm"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-fg-muted">{level.brief}</p>
                  <ConceptChips
                    concepts={level.concepts}
                    className="mt-3"
                    renderConcept={termChip}
                  />
                </div>
                <div className="col-span-2 mt-4 sm:col-span-1 sm:mt-0">
                  {level.status !== "open" ? (
                    <ZoneStatusText status={level.status} className="text-sm" />
                  ) : (
                    <ProjectorLink
                      to={`/play/${data.zone.id}/${level.id}`}
                      prefetch="intent"
                      aria-label={`Vào màn ${level.title}`}
                      className={buttonClass(
                        (visited ? visited.id === level.id : index === 0) ? "primary" : "secondary",
                        "w-full sm:w-auto",
                      )}
                    >
                      Vào màn
                    </ProjectorLink>
                  )}
                </div>
              </li>,
            ])}
          </ol>
          <SessionExport />
          <div data-zone-exits="" className="mt-10 flex flex-wrap gap-3">
            <ProjectorLink to={hubAt(data.zone)} className={buttonClass("secondary")}>
              {BACK_LABEL}
            </ProjectorLink>
            <ProjectorLink to={glossaryHref()} prefetch="intent" className={EXIT_LINK}>
              Mở từ điển
            </ProjectorLink>
            {mine && (
              <Link to="/play/so-on" prefetch="intent" className={EXIT_LINK}>
                Mở sổ ôn
              </Link>
            )}
          </div>
        </Frame>
      );
    }

    case "locked":
      return (
        <Frame back={hubAt(data.zone)}>
          <ZoneHeader zone={data.zone} />
          <section className="mt-10 vg-card bg-subtle p-5">
            <h2 className="text-lg font-semibold">Khu này sắp mở</h2>
            <ol className="mt-3 list-inside list-decimal space-y-1 text-fg-muted">
              {byOrder(data.zone).map((level) => (
                <li key={level.id}>{level.title}</li>
              ))}
            </ol>
            <ProjectorLink to={hubAt(data.zone)} className={buttonClass("primary", "mt-5")}>
              {BACK_LABEL}
            </ProjectorLink>
          </section>
        </Frame>
      );

    case "not-found":
      return (
        <Frame back={hubAt(null)}>
          <h1 className="vg-page-title">Không tìm thấy khu này</h1>
          <p className="mt-3 text-fg-muted">Đường dẫn không khớp khu nào trong khuôn viên.</p>
          <ProjectorLink to={hubAt(null)} className={buttonClass("primary", "mt-8")}>
            {BACK_LABEL}
          </ProjectorLink>
        </Frame>
      );

    case "error":
      return (
        <Frame back={hubAt(null)}>
          <LoadError
            title="Chưa tải được thông tin khu này."
            onRetry={onRetry}
            back={
              <ProjectorLink to={hubAt(null)} className={buttonClass("quiet")}>
                {BACK_LABEL}
              </ProjectorLink>
            }
          />
        </Frame>
      );
  }
}

/** Static loading frame (no shimmer), shaped like the open zone page (art §9.4). */
export function ZonePageSkeleton() {
  const block = "bg-subtle rounded-sm";
  return (
    <Frame back={hubAt(null)}>
      <div aria-hidden="true">
        <div className={`h-[5px] w-12 ${block}`} />
        <div className={`mt-4 h-9 w-56 ${block}`} />
        <div className={`mt-4 h-4 w-full ${block}`} />
        <div className={`mt-2 h-4 w-2/3 ${block}`} />
        <div className="mt-10 space-y-4">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-28 rounded-md bg-subtle" />
          ))}
        </div>
      </div>
      <p role="status" className="sr-only">
        Đang tải khu
      </p>
    </Frame>
  );
}
