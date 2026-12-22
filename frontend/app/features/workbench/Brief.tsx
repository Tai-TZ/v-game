import { ChevronDownIcon } from "~/components/ui/icons";
import { splitTerms } from "~/features/glossary/match";
import { LEVEL_TERMS, TALLY_TERMS } from "~/features/glossary/placements";
import { Term, TermParts, useCardHost } from "~/features/glossary/Term";
import { microHref, warmupsBefore } from "~/features/micro/registry";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { IncidentBadge } from "~/features/zones/ui";

import { caseTally } from "./caseCounts";
import { LEVEL_COPY, npcOf, vaiVi } from "./copy";
import { Scene } from "./Scene";
import type { PublicLevel } from "./schema";

/**
 * Page head (§8.2): title, brief and cô Lan on the left; from `lg` the star goals and tonight's
 * questions sit in the right column (over the aside), so the bench and "Mở ca" reach the first
 * screen at 1280×800.
 */
export function Brief({ level, won = false }: { level: PublicLevel; won?: boolean }) {
  const copy = LEVEL_COPY[level.id];
  const { samples: visible, hidden, trap, stars, unscored } = caseTally(level);
  // The brief and the goals are one section: each word of the level's list is marked once.
  const [briefParts, ...goalParts] = splitTerms(
    [level.brief, ...level.stars_vi],
    LEVEL_TERMS[level.id] ?? [],
  );
  // Under their paragraph, not inside it: a card in mid-sentence would cut the sentence in two.
  const [briefHost, setBriefHost] = useCardHost();
  const [goalsHost, setGoalsHost] = useCardHost();
  const [tallyHost, setTallyHost] = useCardHost();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="max-w-prose">
        <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
            {level.title}
          </h1>
          {level.kind === "incident" && <IncidentBadge />}
        </div>
        <p className="mt-3 text-lg text-fg-muted">
          <TermParts parts={briefParts ?? [level.brief]} host={briefHost} />
        </p>
        <div ref={setBriefHost} />

        {copy && (
          <Scene scene={copy.scene} npc={npcOf(copy)} line={copy.intro} won={won} win={copy.win1} />
        )}
      </div>

      <div className="mt-8 max-w-prose vg-card p-5 lg:mt-0 lg:self-start">
        <h2 className="text-lg font-semibold">Mục tiêu</h2>
        <ol className="mt-3 space-y-2">
          {level.stars_vi.map((goal, index) => (
            <li key={goal} className="grid grid-cols-[3.5rem_1fr] gap-2">
              <span className="font-semibold">Sao {index + 1}</span>
              <span>
                <TermParts parts={goalParts[index] ?? [goal]} host={goalsHost} />
              </span>
            </li>
          ))}
        </ol>
        {/* Under the list, not inside a goal: a card there would cut the goal in two. */}
        <div ref={setGoalsHost} />
        <p className="mt-4 text-sm text-fg-muted">
          Tối nay: {stars} câu tính sao ({visible}{" "}
          <Term id={TALLY_TERMS.sample} host={tallyHost}>
            câu mẫu
          </Term>
          , {hidden}{" "}
          <Term id={TALLY_TERMS.hidden} host={tallyHost}>
            câu ẩn
          </Term>
          , {trap}{" "}
          <Term id={TALLY_TERMS.trap} host={tallyHost}>
            câu bẫy
          </Term>
          ){unscored > 0 ? `, cộng ${unscored} câu không tính sao` : ""}. Câu ẩn và câu bẫy không
          hiện câu hỏi.
        </p>
        <div ref={setTallyHost} />
        {visible > 0 && (
          <details className="group mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-1 font-semibold text-brand">
              Xem {visible} câu mẫu
              <ChevronDownIcon />
            </summary>
            <ol className="mt-2 space-y-2">
              {level.visible_cases.map((c, index) => (
                <li key={c.id} className="text-sm">
                  <span className="font-semibold">
                    #{index + 1} · {vaiVi(c.vai)}
                  </span>{" "}
                  · {c.question}
                </li>
              ))}
            </ol>
          </details>
        )}
        {/* An optional micro lesson before the level (roadmap X18): never in the way. */}
        {warmupsBefore(level.zone, level.id).map((lesson) => (
          <ProjectorLink
            key={lesson.id}
            to={microHref(lesson)}
            data-warmup=""
            className="mt-2 flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
          >
            Khởi động 2 phút: {lesson.title}
          </ProjectorLink>
        ))}
      </div>
    </div>
  );
}
