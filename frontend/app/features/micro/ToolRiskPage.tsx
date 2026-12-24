import { useId, useState } from "react";

import { CHIP } from "~/components/ui/chip";
import { TermText } from "~/features/glossary/Term";

import {
  CheckRow,
  GradeBox,
  MicroFrame,
  MissingLine,
  useLessonControls,
  VerdictLine,
} from "./MicroFrame";
import {
  CARDS,
  gradeLadder,
  LANES,
  RULE_VI,
  TOOL_RISK,
  type LadderGrade,
  type LaneId,
  type Verdict,
} from "./toolRisk";

/**
 * On top of the shared chip: a full-width cell with the step (number and marks) over its label,
 * so the four steps line up whatever their labels' length, and the picked lane kept at full
 * strength once the ladder is checked (the fieldset locks; a dimmed pick read as unselected next
 * to its verdict).
 */
const LANE_CHIP =
  "h-auto min-h-11 w-full flex-col items-start justify-start gap-1 py-2 text-left text-balance peer-checked:peer-disabled:opacity-100";

const laneLabel = (id: LaneId) => LANES.find((l) => l.id === id)?.label ?? id;

const VERDICT_VI: Readonly<Record<Verdict, string>> = {
  right: "Đúng",
  under: "Để lọt",
  over: "Hỏi thừa",
};

/**
 * `/play/watchtower/vi-mo/thang-rui-ro-tool`: a 1–3 minute warm-up before W1 (roadmap X18: an
 * optional card, never in the way of the level). No AI call and no star: the grade is a rule
 * over each job's facts (toolRisk.ts), and it counts a lane too loose apart from one too strict.
 */
export function ToolRiskPage() {
  const id = useId();
  const [picks, setPicks] = useState<Partial<Record<string, LaneId>>>({});
  const [grade, setGrade] = useState<LadderGrade | null>(null);
  const { controls, asked, goTo, startOver } = useLessonControls<HTMLOListElement>();

  const left = CARDS.filter((card) => picks[card.id] === undefined);
  const verdictOf = (cardId: string) => grade?.cards.find((c) => c.id === cardId)?.verdict;

  return (
    <MicroFrame
      lesson={TOOL_RISK}
      lead={<TermText text={TOOL_RISK.lead} ids={["agent"]} />}
      how="Chọn một mức cho mỗi việc, rồi kiểm tra."
    >
      <ol ref={controls} className="mt-8 space-y-4">
        {CARDS.map((card, index) => {
          const verdict = verdictOf(card.id);
          const missing = asked && left.includes(card);
          return (
            <li key={card.id} data-card={card.id} data-verdict={verdict} className="vg-card p-4">
              <fieldset
                disabled={grade !== null}
                aria-describedby={missing ? `${id}-${card.id}-missing` : undefined}
              >
                <legend className="font-semibold">
                  <span className="text-fg-muted tabular-nums">{index + 1}.</span> {card.text}
                </legend>
                {/* A scale, not four equal buttons: numbered loosest to strictest, each with as
                    many marks as its step (order without relying on colour), 2x2 on a phone. */}
                <div className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-4">
                  {LANES.map((lane, index) => (
                    // A grid of one, so the chip fills the row's height: equal cells.
                    <label key={lane.id} className="grid cursor-pointer">
                      <input
                        type="radio"
                        name={`${id}-${card.id}`}
                        checked={picks[card.id] === lane.id}
                        onChange={() => setPicks({ ...picks, [card.id]: lane.id })}
                        className="peer sr-only"
                      />
                      <span data-step={index + 1} className={`${CHIP} ${LANE_CHIP}`}>
                        <span aria-hidden="true" className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">{index + 1}</span>
                          <span className="flex gap-0.5">
                            {LANES.map((_, mark) =>
                              mark <= index ? (
                                <span key={mark} data-mark-on="" className="size-1.5 bg-current" />
                              ) : (
                                <span key={mark} className="size-1.5 bg-current opacity-30" />
                              ),
                            )}
                          </span>
                        </span>
                        {lane.label}
                      </span>
                    </label>
                  ))}
                </div>
                {missing && (
                  <MissingLine id={`${id}-${card.id}-missing`}>
                    Chưa chọn mức cho việc này.
                  </MissingLine>
                )}
              </fieldset>
              {verdict && (
                <VerdictLine right={verdict === "right"}>
                  <span className="font-semibold">{VERDICT_VI[verdict]}</span>
                  {verdict !== "right" && ` · nên là: ${laneLabel(card.lane)}`}. {card.why}
                </VerdictLine>
              )}
            </li>
          );
        })}
      </ol>

      {grade ? (
        <GradeBox
          lesson={TOOL_RISK}
          right={grade.right}
          total={grade.total}
          onStartOver={() => {
            setGrade(null);
            setPicks({});
            startOver();
          }}
        >
          <p className="text-lg font-bold tabular-nums">
            Đúng {grade.right}/{grade.total} việc
          </p>
          <p className="mt-1 text-sm tabular-nums">
            {grade.under} việc để lọt · {grade.over} việc hỏi thừa
          </p>
          <h2 id={`${id}-rule`} className="mt-4 font-semibold">
            Luật của quầy
          </h2>
          <ol
            aria-labelledby={`${id}-rule`}
            className="mt-2 list-inside list-decimal space-y-1 text-sm"
          >
            {RULE_VI.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <p className="mt-3 max-w-prose text-sm text-fg-muted">
            Rủi ro nằm ở tác dụng phụ và việc làm lại được hay không, không nằm ở chữ trong câu. Hỏi
            duyệt việc chỉ đọc cũng là một lỗi: người duyệt sẽ quen bấm đồng ý.
          </p>
        </GradeBox>
      ) : (
        <CheckRow
          lesson={TOOL_RISK}
          left={left.length > 0 ? `Còn ${left.length} việc chưa chọn mức.` : null}
          onCheck={() => setGrade(gradeLadder(picks))}
          onEarly={() => goTo(`[data-card="${left[0]?.id}"] input`)}
        />
      )}
    </MicroFrame>
  );
}
