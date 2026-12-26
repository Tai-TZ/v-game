import type { ReactNode } from "react";

import { Goals, LevelHead } from "~/components/LevelHead";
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
 * Page head (§8.2): title, brief, cô Lan, the first step and the warm-up on the left; from `lg`
 * the star goals and tonight's questions sit in the right column (over the aside), so the machine
 * is on the first screen at 1280×800.
 */
export function Brief({
  level,
  won = false,
  firstStep,
}: {
  level: PublicLevel;
  won?: boolean;
  /** What to press first, right under the story (`FirstStep`). */
  firstStep?: ReactNode;
}) {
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
    <LevelHead
      title={level.title}
      mark={level.kind === "incident" && <IncidentBadge />}
      brief={<TermParts parts={briefParts ?? [level.brief]} host={briefHost} />}
      goals={
        <Goals
          goals={level.stars_vi.map((goal, index) => (
            <TermParts key={goal} parts={goalParts[index] ?? [goal]} host={goalsHost} />
          ))}
        >
          {/* Under the list, not inside a goal: a card there would cut the goal in two. */}
          <div ref={setGoalsHost} />
          <p className="mt-4 text-sm text-fg-muted">
            Tối nay: {stars} câu tính sao ({visible}{" "}
            <Term id={TALLY_TERMS.sample} host={tallyHost} after=",">
              câu mẫu
            </Term>{" "}
            {hidden}{" "}
            <Term id={TALLY_TERMS.hidden} host={tallyHost} after=",">
              câu ẩn
            </Term>{" "}
            {trap}{" "}
            <Term id={TALLY_TERMS.trap} host={tallyHost} after={unscored > 0 ? ")," : ")."}>
              câu bẫy
            </Term>{" "}
            {unscored > 0 && `cộng ${unscored} câu không tính sao. `}
            Câu ẩn và câu bẫy không hiện câu hỏi.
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
        </Goals>
      }
    >
      <div ref={setBriefHost} />
      {copy && (
        <Scene scene={copy.scene} npc={npcOf(copy)} line={copy.intro} won={won} win={copy.win1} />
      )}
      {firstStep}
      {/* An optional micro lesson before the level (roadmap X18): never in the way. */}
      {warmupsBefore(level.zone, level.id).map((lesson) => (
        <ProjectorLink
          key={lesson.id}
          to={microHref(lesson)}
          data-warmup=""
          className="mt-3 inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
        >
          Khởi động 2 phút: {lesson.title}
        </ProjectorLink>
      ))}
    </LevelHead>
  );
}
