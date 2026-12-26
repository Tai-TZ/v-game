import { useEffect, useRef } from "react";

import { CheckIcon, ChevronDownIcon, ClockIcon, CrossIcon } from "~/components/ui/icons";

import { Quote, ServedBy } from "./Answer";
import type { Env } from "./bench";
import { caseTitle, fmt, outcomeText, stepStatusText, TOKENS_VI, toyName } from "./copy";
import { GoldTrace } from "./GoldTrace";
import { Grade } from "./Grade";
import { caseModel, type CaseView } from "./run";
import type { BlockType, GoldReveal, Graph } from "./schema";

const TONE = {
  waiting: "text-fg-muted",
  uncounted: "text-fg-muted",
  pass: "text-success",
  fail: "text-danger",
};

/**
 * A tile's verdict in colour, mark and words, none of the three carrying it alone (roadmap §5).
 * The words are the full card's own, so a case that does not count still says so when closed.
 */
function Verdict({ c }: { c: CaseView }) {
  const { graded } = c;
  const state = !graded
    ? "waiting"
    : !graded.counted
      ? "uncounted"
      : graded.passed
        ? "pass"
        : "fail";
  const Icon = !graded ? ClockIcon : graded.passed ? CheckIcon : CrossIcon;
  return (
    <span data-case-verdict={state} className={`inline-flex items-start gap-1 ${TONE[state]}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      {outcomeText(c)}
    </span>
  );
}

/** One case of a finished run: a tile, or the whole of it across the row (plan v0.7 3.2). */
export function CaseCard({
  env,
  c,
  gold,
  runGraph,
  stamp,
  open,
  onToggle,
  onFound,
  onLook,
}: {
  env: Env;
  c: CaseView;
  gold: GoldReveal | undefined;
  runGraph: Graph | null;
  stamp: "run" | "recorded";
  open: boolean;
  onToggle: () => void;
  /** The browser's find-in-page matched text in the closed body (`beforematch`). */
  onFound: () => void;
  onLook: (() => void) | undefined;
}) {
  // Closed, the body is `hidden="until-found"`: find-in-page still searches it and, on a match,
  // fires `beforematch` and shows it, so the tile opens with it and aria-expanded follows.
  // React 19 only writes `hidden` as a boolean, so the value is set here, after React's own
  // `hidden=""`. A browser without until-found reads any `hidden` as plain hidden: no search.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    if (!open) el.setAttribute("hidden", "until-found");
    el.addEventListener("beforematch", onFound);
    return () => el.removeEventListener("beforematch", onFound);
  }, [open, onFound]);
  const failed = c.graded?.counted === true && !c.graded.passed;
  const titleId = `cau-${c.n}-title`;
  const bodyId = `cau-${c.n}-body`;
  const served = caseModel(c);
  return (
    <article
      id={`cau-${c.n}`}
      aria-labelledby={titleId}
      data-case-open={open ? "" : undefined}
      className={`flex min-w-0 scroll-mt-4 flex-col vg-card ${open ? "col-span-full" : ""}`}
    >
      {/* The disclosure pattern: the heading holds the button, and the button fills the tile,
          as tall as the tallest in its row, the verdicts on one line at its foot. The spaces
          between its parts are for the name it reads out, not for the layout. */}
      <h4 className="flex grow">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className={`flex min-h-11 w-full flex-col items-start gap-2 p-3 text-left text-sm font-semibold hover:bg-subtle ${open ? "rounded-t-md" : "rounded-md"}`}
        >
          <span className={open ? undefined : "line-clamp-2"}>
            <span id={titleId}>{caseTitle(c, env.level.id)}</span>
            {/* A pause in the name between the title and the verdict ("…hợp lệ, Trượt"), where
                the visible words alone ran on. Punctuation only, so the name still holds the
                visible words in their order (WCAG 2.5.3). Inline and of no size, not sr-only:
                Chromium reads an absolutely placed span as a block, and a block gets a space
                of its own before it ("…hợp lệ , Trượt"). Outside the id, so the article's
                name, its title, has no comma. */}
            <span data-name-pause="" className="text-[0px] [clip-path:inset(50%)]">
              ,
            </span>
          </span>{" "}
          <span className="mt-auto flex w-full items-start justify-between gap-2">
            <Verdict c={c} />
            <ChevronDownIcon
              className={`mt-0.5 size-4 shrink-0 text-fg-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            />
          </span>
        </button>
      </h4>
      {/* Hidden, not unmounted: a trace opened inside stays open when the tile closes and opens.
          The padding is on an inner box: until-found hides the content, not the box's own
          padding. pt-1 keeps the button's focus ring, drawn 2 px outside it, off the first line. */}
      <div id={bodyId} ref={body} hidden={!open}>
        <div className="max-w-prose px-3 pt-1 pb-3">
          {c.question && <p className="text-sm text-fg-muted">{c.question}</p>}
          <Grade c={c} outcome={false} />
          <p data-case-tokens className="mt-2 text-sm text-fg-muted tabular-nums">
            {fmt(c.tokens.in + c.tokens.out)} token ({TOKENS_VI.usage})
          </p>
          <details
            className="group mt-1 chieu:hidden"
            onToggle={(event) => {
              // L1 §11: the look that counts is the trace of a case that failed.
              if (failed && event.currentTarget.open) onLook?.();
            }}
          >
            <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-brand">
              Xem vết chạy<span className="sr-only"> câu #{c.n}</span>
              <ChevronDownIcon />
            </summary>
            <div className="space-y-2 text-sm">
              <ol className="space-y-1">
                {Object.entries(c.steps).map(([node, step]) => (
                  <li key={node}>
                    <span className="font-semibold">
                      {step.block in env.blocks ? toyName(step.block as BlockType) : node}
                    </span>{" "}
                    · {stepStatusText(step.status, step.ms)}
                    {step.summary && <span className="text-fg-muted"> · {step.summary}</span>}
                  </li>
                ))}
              </ol>
              {/* X7: star 2 is calibrated on the primary model, so which model answered this case
                  is part of reading the grade. The bench's llm step says it in the same words. */}
              {served && <ServedBy {...served} />}
              {c.answer && <Quote answer={c.answer} />}
              {gold && <GoldTrace env={env} c={c} gold={gold} runGraph={runGraph} stamp={stamp} />}
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}
