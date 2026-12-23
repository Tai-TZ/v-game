import type { ReactElement } from "react";

import { ANSWERS_VI, OUTCOME_VI } from "./copy";
import type { Answer, Outcome } from "./simulate";

const TONE: Readonly<Record<Outcome, string>> = {
  dung: "text-success",
  cu: "text-warning",
  quen: "text-danger",
};

/** The sample's questions that need memory, each with whether its fact was still in the box. */
export function Answers({
  answers,
  onTurn,
}: {
  answers: readonly Answer[];
  onTurn: (turn: number) => void;
}): ReactElement {
  return (
    <ol data-hc-answers="" className="mt-3 grid gap-3 md:grid-cols-2">
      {answers.map(({ turn, question, outcome }) => (
        <li key={turn} data-hc-answer={turn} data-outcome={outcome} className="vg-card p-3 text-sm">
          <p className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onTurn(turn)}
              className="min-h-11 font-semibold underline underline-offset-4"
            >
              {ANSWERS_VI.turn(turn)}
            </button>
            <span className={`font-semibold ${TONE[outcome]}`}>{OUTCOME_VI[outcome]}</span>
          </p>
          <p>{question.user}</p>
          <p className="mt-1 text-fg-muted">
            {outcome === "dung"
              ? question.right
              : outcome === "cu"
                ? question.old
                : question.needs === null
                  ? ANSWERS_VI.lostFile
                  : ANSWERS_VI.lostFact}
          </p>
        </li>
      ))}
    </ol>
  );
}
