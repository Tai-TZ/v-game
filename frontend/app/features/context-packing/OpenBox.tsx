import type { ReactElement, Ref } from "react";

import { TONE } from "./Boxes";
import { BOX_VI, OUTCOME_VI, ROLE_VI } from "./copy";
import type { Box, Role } from "./simulate";

const ROLE_TONE: Readonly<Record<Role, string>> = {
  can: "font-semibold text-brand",
  cu: "font-semibold text-danger",
  sao: "text-fg-muted",
  khac: "text-fg-muted",
};

/** One question's box, sheet by sheet in packing order, with what was cut and what was kept out. */
export function OpenBox({
  box,
  n,
  reserve,
  headingRef,
}: {
  box: Box;
  /** The question's number in the sample. */
  n: number;
  reserve: number;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { question, outcome, sheets, filtered } = box;
  return (
    <div data-cp-open={n}>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
        {BOX_VI.heading(n)}
      </h2>
      <blockquote className="mt-1">{question.user}</blockquote>
      <p data-cp-answer="" className="mt-3 max-w-prose text-sm">
        <span className={`font-semibold ${TONE[outcome]}`}>{OUTCOME_VI[outcome]}.</span>{" "}
        {outcome === "du"
          ? question.right
          : outcome === "lan"
            ? BOX_VI.mixed
            : outcome === "cu"
              ? question.old
              : BOX_VI.missing}
      </p>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">
        {BOX_VI.reserve(reserve, question.answerTokens)}
      </p>
      <h3 className="mt-4 text-sm font-semibold">{BOX_VI.sheets}</h3>
      <ol data-cp-sheets="" className="mt-2 grid gap-3 md:grid-cols-2">
        {sheets.map(({ sheet, sections }) => (
          <li key={sheet.id} data-cp-sheet={sheet.id} className="vg-card p-3 text-sm">
            <p className="font-semibold">{sheet.name}</p>
            <p className="text-xs text-fg-muted">{BOX_VI.issued(sheet)}</p>
            <ul className="mt-2 space-y-1">
              {sections.map(({ title, tokens, role, inside }) => (
                <li
                  key={title}
                  data-role={role}
                  data-inside={inside}
                  className="flex items-baseline justify-between gap-3"
                >
                  <span className={inside ? "" : "text-fg-muted line-through"}>{title}</span>
                  <span className="shrink-0 text-right text-xs tabular-nums">
                    <span className={ROLE_TONE[role]}>{ROLE_VI[role]}</span>
                    {", "}
                    {inside ? BOX_VI.tokens(tokens) : BOX_VI.cut}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {filtered.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold">{BOX_VI.outside}</h3>
          <ul data-cp-filtered="" className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {filtered.map(({ sheet, why }) => (
              <li key={sheet.id}>
                {sheet.name}: {BOX_VI.why[why]}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
