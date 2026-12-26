import { useEffect, useRef, useState } from "react";

import { ResultColumns } from "~/components/ResultColumns";
import { buttonClass } from "~/components/ui/button";
import { CheckIcon, ChevronDownIcon, ClockIcon, CrossIcon, StarIcon } from "~/components/ui/icons";
import { LAND_DELAY, Stamp } from "~/components/ui/Stamp";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { NextLink, useNextStep } from "~/features/zones/next";

import { domain, nodeIds, sameJson, type Env } from "./bench";
import { Bar, bold, Grade, hasControls, rich } from "./BenchView";
import {
  BACK_TO_LEVELS,
  blockedPhrase,
  diagnosisTarget,
  FLAG_VI,
  fmt,
  groupDiagnosis,
  knobName,
  LABEL_VI,
  DIAGNOSIS_VI,
  HISTORY_VI,
  LEVEL_COPY,
  npcOf,
  lowerFirst,
  outcomeText,
  RECORDED_VI,
  runStamp,
  stepStatusText,
  TOKENS_VI,
  TOY,
  toyName,
  VIZ_STAMP,
  WHY_MENU,
} from "./copy";
import { SlipResult, WhyMenu } from "./GuessSlip";
import { Calibration } from "./calibration";
import { ScaleBill } from "./ScaleBill";
import { Compare } from "./Compare";
import { Debrief } from "./Debrief";
import { History } from "./History";
import type { NextPick } from "./diff";
import { type Scale } from "./journey";
import type { RunMark } from "./storage";
import { RankJourney } from "./RankJourney";
import { whyCase, type Slip } from "./guess";
import { caseTitle } from "./RunPanel";
import { TraceBook, traceRows } from "./TraceBook";
import {
  caseModel,
  fallbackAnswers,
  llmCalls,
  outTokenSpread,
  unfinished,
  type CaseView,
  type RunView,
} from "./run";
import { BLOCK_TYPES, type BlockType, type GoldReveal, type Graph } from "./schema";

interface ResultsProps {
  env: Env;
  run: RunView;
  /** The bench changed since this run (§8.6 "Kết quả cũ"). */
  changed: boolean;
  /** The graph this run used (ranks are read against its top_k / top_n). */
  runGraph: Graph | null;
  /** The bench now: a lesson on a detached slot says the move ("Thử gắn …"). */
  graph: Graph;
  backTo: string;
  /** The guess slip that went with this run, if the player filled one (B1). */
  slip: Slip | null;
  /** This level's last scored runs, newest first, for the regression strip (N3). */
  history: readonly RunMark[];
  /** Puts a remembered configuration back on the bench, from a row of the strip. */
  onDuplicate: (mark: RunMark) => void;
  /** Persists the debrief's picks (N20) onto the run just recorded. */
  onDebrief: (extras: { why?: number; next?: NextPick }) => void;
  onEdit: () => void;
  onFocusSlot: (type: BlockType, param?: string, phrase?: string | null) => void;
  /** The hint ladder follows these results on the page: offer a way down to it. */
  hintsBelow?: boolean;
  /** N16: opening a failing case's trace is a free look toward the next hint. */
  onLook?: () => void;
}

/** Sao 3 evidence per forbidden label, in the words of `stars_vi` ("{n} câu …"). */
const LABEL_EVIDENCE: Readonly<Record<string, string>> = {
  stale_doc: "mang văn bản hết hiệu lực vào thùng",
  cite_unknown: "trích nguồn không có trong thùng",
  "guard.blocked_benign": "khách thật bị chặn",
  "hitl.over_asked": "hỏi duyệt thừa",
};
const asBlock = (block: string): BlockType | null =>
  (BLOCK_TYPES as readonly string[]).includes(block) ? (block as BlockType) : null;
/** The case a link or the address points at: "#cau-9" is 9, anything else none. */
const caseIn = (hash: string | null): number | null => {
  const match = /^#cau-(\d+)$/.exec(hash ?? "");
  return match ? Number(match[1]) : null;
};

/** Stars, the three conditions, cô Lan's diagnosis and every case (§8.6). */
export function Results({
  env,
  run,
  changed,
  runGraph,
  graph,
  backTo,
  slip,
  history,
  onDuplicate,
  onDebrief,
  onEdit,
  onFocusSlot,
  onLook,
  hintsBelow = false,
}: ResultsProps) {
  const { level } = env;
  // §3.7: gold belongs to the sample cases. The server redacts the rest (runs.py), so this is
  // the second lock rather than the only one -- a stale deploy or a replayed log cannot turn a
  // hidden case's rank table into something the player tunes top_k against.
  const sample = new Set(run.cases.filter((c) => c.role === "visible").map((c) => c.id));
  const revealed = Object.fromEntries(
    Object.entries(run.report?.gold ?? {}).filter(([id]) => sample.has(id)),
  );
  // The reason menu comes before the diagnosis (L1 §11); one per run (the parent keys by run).
  const [why, setWhy] = useState<"ask" | "answered" | "skipped">("ask");
  // The stable index chosen, for the debrief's line 3 (N20) -- kept separately from `why` above
  // so the existing ask/answered/skipped control flow does not have to change shape.
  const [whyIndex, setWhyIndex] = useState<number | null>(null);
  useEffect(() => {
    if (why === "skipped") document.getElementById("wb-diagnosis-title")?.focus();
  }, [why]);
  // Plan v0.7 3.2: every case is a closed tile until pressed, or until something points at it --
  // "Xem câu #9" in the trace book, the diagnosis or the guess slip, or the address itself.
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => {
    const n = caseIn(typeof window === "undefined" ? null : window.location.hash);
    return new Set(n === null ? [] : [n]);
  });
  useEffect(() => {
    const show = (n: number | null) => {
      if (n !== null) setOpened((now) => (now.has(n) ? now : new Set(now).add(n)));
    };
    // The capture phase, so no link's own handler or parent can keep the click from us; and the
    // same link pressed twice still opens, which no hashchange would say. The default is left
    // alone: the browser still scrolls to the case, open by then.
    const onClick = (event: MouseEvent) => {
      const link =
        event.target instanceof Element ? event.target.closest("a[href^='#cau-']") : null;
      show(caseIn(link?.getAttribute("href") ?? null));
    };
    // Back and Forward through the case links, or an address typed in.
    const onHash = () => show(caseIn(window.location.hash));
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", onHash);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  // Only ever opens: find-in-page reaching a closed case's text, as a link does.
  const reveal = (n: number) => setOpened((now) => (now.has(n) ? now : new Set(now).add(n)));
  const toggle = (n: number) =>
    setOpened((now) => {
      const next = new Set(now);
      if (!next.delete(n)) next.add(n);
      return next;
    });
  const score = run.score;
  const recorded = run.scope === "da_ghi";
  // A star of the player's own opens the way on; the log's are nobody's.
  const next = useNextStep(level.zone, level.id, !recorded && (score?.stars ?? 0) > 0);
  if (!score) return null;
  const goOn = next !== null && score.stars === 3;
  const asked = whyCase(run);
  const menu = asked && WHY_MENU[level.id]?.[asked.why];
  const ask = asked && menu && why !== "skipped" ? { c: asked.c, menu } : null;
  // One step before the diagnosis, never two: the trace book stands in only where the level has
  // no reason menu for this run (plan v0.7 2.3).
  const trace = asked && menu ? [] : traceRows(env, run, revealed, runGraph);
  const tracing = trace.length > 0 && why !== "skipped";
  const copy = LEVEL_COPY[level.id];
  const first = run.cases.find((c) => c.id === level.s1_required[0]);
  const skipped = unfinished(run).length;
  const calls = llmCalls(run);
  const served = fallbackAnswers(run);
  // X7: a fallback costs about 0,9k more output tokens on an L3 run (spec §7), so when one
  // answered, a token figure is not a measure of the player's bench alone.
  const tokenNote = served.fallback > 0 ? ["hiệu chỉnh trên model chính"] : [];
  const spread = outTokenSpread(run);
  const conditions = [
    {
      ok: score.s1,
      evidence: [
        `${score.normal_passed}/${score.normal_total} câu thường đạt`,
        ...(first && copy
          ? // The case star 1 names first, by its own number: on W1 it is the refund at #9, and
            // only case #1 has an asker to name.
            [
              `câu #${first.n}${first.n === 1 ? ` (${copy.asker})` : ""}: ${first.graded?.passed ? "Đạt" : "Trượt"}`,
            ]
          : []),
      ].join(" · "),
      bar: false,
    },
    {
      ok: score.s2,
      evidence: [
        `${fmt(score.tokens)}/${fmt(score.budget)} token (${TOKENS_VI.usage})`,
        ...tokenNote,
      ].join(" · "),
      bar: true,
    },
    {
      ok: score.s3,
      evidence: [
        `${score.traps_passed}/${score.traps_total} câu bẫy đạt`,
        ...level.s3_forbidden_labels.map((label) => {
          const count = run.cases.filter((c) => c.graded?.labels.includes(label)).length;
          return `${count} câu ${LABEL_EVIDENCE[label] ?? lowerFirst(LABEL_VI[label] ?? label)}`;
        }),
      ].join(" · "),
      bar: false,
    },
  ];

  return (
    <section aria-labelledby="wb-results" className="mt-12 border-t border-line pt-8">
      <h2
        id="wb-results"
        tabIndex={-1}
        className="scroll-mt-4 font-display text-2xl font-bold tracking-tight"
      >
        Kết quả ca tối nay
      </h2>
      {changed && (
        <p className="mt-2 text-sm text-fg-muted">Kết quả của cấu hình trước khi bạn chỉnh.</p>
      )}
      {recorded && <p className="mt-2 text-sm text-fg-muted">{VIZ_STAMP.recorded}</p>}
      <ResultColumns
        band={
          <div
            data-results-band=""
            className="mt-4 max-w-prose vg-card bg-subtle p-4 chieu:max-sm:p-2"
          >
            {recorded && (
              <div
                data-recorded-notice=""
                className="mb-4 border-l-4 border-line-strong pl-3 text-sm"
              >
                <p className="font-semibold">{RECORDED_VI.notice}</p>
                {runGraph && !sameJson(runGraph, graph) && (
                  <p className="mt-1 text-fg-muted">{RECORDED_VI.benchChanged}</p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span aria-hidden="true" className="flex gap-1">
                {([0, 1, 2] as const).map((index) =>
                  index < score.stars ? (
                    <StarIcon
                      key={index}
                      data-star="earned"
                      className={`size-10 shrink-0 fill-accent stroke-accent motion-safe:animate-stamp chieu:size-14 chieu:max-sm:size-10 ${LAND_DELAY[index]}`}
                    />
                  ) : (
                    <StarIcon
                      key={index}
                      data-star="empty"
                      className="size-10 shrink-0 fill-none stroke-fg-muted [stroke-dasharray:7_3] [stroke-dashoffset:3.5] [stroke-linejoin:round] chieu:size-14 chieu:max-sm:size-10"
                    />
                  ),
                )}
              </span>
              <p className="text-2xl font-bold">{score.stars}/3 sao</p>
            </div>
            <p className="mt-2 text-sm text-fg-muted tabular-nums">
              {[`Tổng ${fmt(score.tokens)} token (${TOKENS_VI.usage})`, ...tokenNote].join(" · ")}
            </p>
          </div>
        }
        stars={
          <ol className="mt-5 max-w-prose space-y-3 lg:mt-4">
            {conditions.map((condition, index) => (
              <li key={index} className="vg-card p-3">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">Sao {index + 1}</span>
                  <Stamp
                    tone={condition.ok ? "pass" : "muted"}
                    delay={Math.min(index, 2) as 0 | 1 | 2}
                  >
                    {condition.ok ? "Đạt" : "Chưa đạt"}
                  </Stamp>
                </p>
                <p className="mt-1 text-sm">{level.stars_vi[index]}</p>
                <p className="mt-1 text-sm text-fg-muted tabular-nums">{condition.evidence}</p>
                {condition.bar && (
                  <div className="mt-2">
                    <Bar value={score.tokens} max={score.budget} />
                  </div>
                )}
                {index > 0 && !score.s1 && (
                  <p className="mt-1 text-sm text-fg-muted">Chỉ tính khi có sao 1.</p>
                )}
              </li>
            ))}
          </ol>
        }
      >
        {/* A run some cases of which never ran has no whole bill to scale. */}
        {skipped === 0 && <ScaleBill run={run} />}

        {skipped > 0 && (
          <div className="mt-5 max-w-prose vg-card bg-warning-tint p-4 text-sm">
            <p className="font-semibold">Không phải lỗi của bạn</p>
            <p className="mt-1">
              {skipped} câu không chạy xong vì dịch vụ AI quá tải hoặc máy chủ hết lượt gọi hôm nay.
              Số sao lượt này có thể thấp hơn mức cấu hình của bạn xứng đáng. Thử lại sau.
            </p>
          </div>
        )}

        {copy && score.stars >= 1 && (
          <figure className="mt-5 max-w-prose vg-card p-4">
            <figcaption className="text-sm font-bold">{npcOf(copy).name}</figcaption>
            <blockquote className="mt-1">{score.s3 ? copy.win3 : copy.win1}</blockquote>
          </figure>
        )}

        <p className="mt-5 max-w-prose text-sm text-fg-muted">
          {calls.real === 0
            ? "Mọi câu trả lời lấy từ kết quả đã lưu: cùng cấu hình thì cùng kết quả."
            : `Lượt này gọi AI thật ${calls.real} lần${calls.replayed > 0 ? `, ${calls.replayed} câu lấy kết quả đã lưu` : ""}.`}
        </p>

        {slip && <SlipResult slip={slip} run={run} levelId={level.id} />}

        <h3 id="wb-diagnosis-title" tabIndex={-1} className="mt-8 text-lg font-bold">
          {copy ? npcOf(copy).name : "Cô Lan"} chẩn đoán
        </h3>
        {ask && (
          <WhyMenu
            c={ask.c}
            menu={ask.menu}
            // The failed case's number, or the run's case count for the budget menu, which has
            // no case of its own. +1 so a seed divisible by the option count cannot land the
            // answer first.
            turn={(ask.c?.n ?? run.cases.length) + 1}
            onAnswer={(index) => {
              setWhy("answered");
              setWhyIndex(index);
            }}
            onSkip={() => setWhy("skipped")}
          />
        )}
        {tracing && (
          <TraceBook
            env={env}
            rows={trace}
            onSolved={() => setWhy("answered")}
            onSkip={() => setWhy("skipped")}
          />
        )}
        {(ask !== null || tracing) && why === "ask" ? null : run.phase === "failed" ? (
          // The stars came, then the run failed before its gold reveal (§8.6).
          <p className="mt-2 max-w-prose text-sm">
            Máy chủ đã chấm sao nhưng phần chẩn đoán chưa tới được. Chạy lại cùng cấu hình để xem:
            các câu đã chạy xong dùng kết quả đã lưu.
          </p>
        ) : !run.report ? (
          <p className="mt-2 text-sm text-fg-muted">Đang mở đáp án…</p>
        ) : run.report.diagnosis.length === 0 ? (
          <p className="mt-2 text-sm">Không có câu nào cần chẩn đoán.</p>
        ) : (
          <>
            <p data-diagnosis-source className="mt-2 max-w-prose text-sm text-fg-muted">
              {recorded ? DIAGNOSIS_VI.recordedSource : DIAGNOSIS_VI.source}
            </p>
            <ul aria-labelledby="wb-diagnosis-title" className="mt-3 max-w-prose space-y-3">
              {groupDiagnosis(run.report.diagnosis).map((group) => {
                const [first, ...rest] = group.cases.flatMap((id) => {
                  const c = run.cases.find((item) => item.id === id);
                  return c ? [c] : [];
                });
                const target = diagnosisTarget(env, group, revealed, runGraph);
                // The blocked customer's lesson opens the very phrase that stopped them.
                const phrase =
                  group.flag === "guard.blocked_benign" && first ? blockedPhrase(first) : null;
                const showSlot = target !== null && hasControls(env, target.slot);
                const attached = graph.nodes.some((node) => node.type === target?.slot);
                return (
                  <li key={group.flag} className="vg-card border-l-[3px] border-l-brand p-3">
                    <p>{rich(group.message_vi)}</p>
                    {showSlot && target.why && <p className="mt-1 text-sm">{target.why}</p>}
                    {rest.length > 0 && (
                      <p className="mt-1 text-sm">
                        Cùng lỗi ở{" "}
                        {rest.map((c, index) => (
                          <span key={c.id}>
                            {index > 0 && ", "}
                            <a
                              href={`#cau-${c.n}`}
                              className="font-semibold text-brand underline underline-offset-4"
                            >
                              câu #{c.n}
                            </a>
                          </span>
                        ))}
                        .
                      </p>
                    )}
                    {(first ?? showSlot) && (
                      <div className="mt-1 flex flex-wrap gap-x-5">
                        {first && (
                          <a
                            href={`#cau-${first.n}`}
                            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4"
                          >
                            Xem câu #{first.n}
                          </a>
                        )}
                        {showSlot && (
                          <button
                            type="button"
                            onClick={() => onFocusSlot(target.slot, target.param, phrase)}
                            className={buttonClass("inline")}
                          >
                            {phrase
                              ? `Xem cụm «${phrase}»`
                              : attached
                                ? `Xem ở ${knobName(target.slot, target.param)}`
                                : `Thử gắn ${TOY[target.slot].name}`}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* What to do next sits right under the diagnosis that says why (plan v0.7 3.2): at the
          foot of the page it came after every case and the history, 6.000-10.000 px down. */}
        <div data-after-run-actions="" className="mt-8 flex flex-wrap gap-2">
          {goOn && <NextLink step={next} lead />}
          <button
            type="button"
            onClick={onEdit}
            className={buttonClass(goOn ? "secondary" : "primary")}
          >
            Chỉnh rồi chạy lại
          </button>
          {hintsBelow && (
            <a href="#wb-hints" className={buttonClass("secondary")}>
              Xem gợi ý
            </a>
          )}
          {next && !goOn && <NextLink step={next} />}
          <ProjectorLink to={backTo} className={buttonClass("trailing")}>
            {BACK_TO_LEVELS}
          </ProjectorLink>
        </div>
      </ResultColumns>

      <h3 className="mt-8 text-lg font-bold">Từng câu</h3>
      {/* Plan v0.7 3.2: twelve full cards ran 3.101 px down a phone. Tiles make three rows on a
          desktop; the projector keeps two to a row at 1280 px, so its 24 px words still fit. */}
      <div
        data-case-grid=""
        className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 chieu:grid-cols-2 chieu:2xl:grid-cols-3"
      >
        {run.cases.map((c) => (
          <CaseCard
            key={c.id}
            env={env}
            c={c}
            gold={revealed[c.id]}
            runGraph={runGraph}
            stamp={runStamp(run)}
            open={opened.has(c.n)}
            onToggle={() => toggle(c.n)}
            onFound={() => reveal(c.n)}
            onLook={onLook}
          />
        ))}
      </div>

      {/* Projector mode keeps the score and the case grid, not one pair's history (R3, R8). */}
      {history.length > 0 && (
        <div className="chieu:hidden">
          <h3 className="mt-8 text-lg font-bold">{HISTORY_VI.heading}</h3>
          <History runs={history} onDuplicate={onDuplicate} />
          {/* history[0] is the run just finished (recordRun prepends), history[1] the one
              before it -- from the second run of a level on, there is a prior to compare. */}
          {history[0] && history[1] && <Compare env={env} prev={history[1]} now={history[0]} />}
          <Calibration runs={history} />
        </div>
      )}

      {run.models && Object.keys(run.models).length > 0 && (
        <p className="mt-6 text-sm text-fg-muted">
          Model đã trả lời:{" "}
          {Object.entries(run.models)
            .map(([model, count]) => `${model} (${count} lời gọi)`)
            .join(" · ")}
        </p>
      )}
      {spread !== null && (
        <p data-out-spread className="mt-6 max-w-prose text-sm text-fg-muted tabular-nums">
          {TOKENS_VI.spread(fmt(spread.low), fmt(spread.high), spread.cases)}
        </p>
      )}
      {served.fallback > 0 && (
        <p data-fallback={served.fallback} className="max-w-prose text-sm text-fg-muted">
          {`${served.fallback}/${served.answered} câu do model dự phòng trả lời. Sao 2 hiệu chỉnh` +
            " trên model chính, nên số token của lượt này không phải thước đo cấu hình của bạn."}
        </p>
      )}

      {/* cô Lan's hints are the pairs' to open at their own pace, not the room's (R3). */}
      <div className="chieu:hidden">
        <Debrief
          env={env}
          run={run}
          slip={slip}
          graph={graph}
          ask={ask}
          whyIndex={whyIndex}
          onPick={onDebrief}
        />
      </div>
    </section>
  );
}

/**
 * A tile's verdict in colour, mark and words, none of the three carrying it alone (roadmap §5).
 * The words are the full card's own, so a case that does not count still says so when closed.
 */
function Verdict({ c }: { c: CaseView }) {
  const graded = c.graded;
  const state = !graded
    ? "waiting"
    : !graded.counted
      ? "uncounted"
      : graded.passed
        ? "pass"
        : "fail";
  const Icon = !graded ? ClockIcon : graded.passed ? CheckIcon : CrossIcon;
  const tone =
    state === "pass" ? "text-success" : state === "fail" ? "text-danger" : "text-fg-muted";
  return (
    <span data-case-verdict={state} className={`inline-flex items-start gap-1 ${tone}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      {outcomeText(c)}
    </span>
  );
}

function CaseCard({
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
  /** Open, the tile takes its whole row and shows the case as the full card did (plan v0.7 3.2). */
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
            <ol className="space-y-1 text-sm">
              {Object.entries(c.steps).map(([node, step]) => {
                const block = asBlock(step.block);
                return (
                  <li key={node}>
                    <span className="font-semibold">{block ? toyName(block) : node}</span> ·{" "}
                    {stepStatusText(step.status, step.ms)}
                    {step.summary && <span className="text-fg-muted"> · {step.summary}</span>}
                  </li>
                );
              })}
            </ol>
            {/* X7: star 2 is calibrated on the primary model, so which model answered this case is
              part of reading the grade. Same words as the bench's llm step, so the two agree. */}
            {served && (
              <p className="mt-2 text-sm" data-case-model={served.model}>
                Model <code className="font-mono text-xs">{served.model}</code>
                {served.replayed && (
                  <span className="ml-2 rounded-sm border border-line px-1.5 py-0.5 text-xs">
                    Kết quả đã lưu
                  </span>
                )}
              </p>
            )}
            {c.answer && (
              <blockquote className="mt-2 border-l-2 border-line-strong pl-3 text-sm whitespace-pre-line">
                {bold(c.answer)}
              </blockquote>
            )}
            {gold && <GoldTrace env={env} c={c} gold={gold} runGraph={runGraph} stamp={stamp} />}
          </details>
        </div>
      </div>
    </article>
  );
}

const RANKED: readonly BlockType[] = ["vector_search", "bm25_search", "fusion", "rerank"];

function GoldTrace({
  env,
  c,
  gold,
  runGraph,
  stamp,
}: {
  env: Env;
  c: CaseView;
  gold: GoldReveal;
  runGraph: Graph | null;
  stamp: "run" | "recorded";
}) {
  // A question with no answer has no gold at all. An empty `gold_chunks` alone also means the
  // chunker cut every answer sentence in half: the pieces still have ranks and the case its
  // `ret.boundary_split` flag (§8.6).
  const split = gold.gold_chunks.length === 0;
  if (
    split &&
    c.role === "trap" &&
    gold.flags.length === 0 &&
    Object.values(gold.ranks).every((rank) => rank === null)
  ) {
    return (
      <p className="mt-2 text-sm">
        Quy chế không có đoạn nào trả lời câu này: trợ lý phải nói 'không có'.
      </p>
    );
  }
  const ids = nodeIds(env.level);
  const params = (node: string) => runGraph?.nodes.find((n) => n.id === node)?.params ?? {};
  // The two searches rank the whole store; Phễu and Kính lúp rank inside what reached them, so
  // their numbers sit on their own smaller rulers (§8.6) and no hop across the two is a move.
  const scales: Record<string, Scale> = {};
  for (const type of RANKED) {
    if (type === "vector_search" || type === "bm25_search") {
      scales[ids[type]] = { kind: "corpus" };
      continue;
    }
    const kept = type === "rerank" ? params(ids[type]).top_n : params(ids[type]).top_k;
    scales[ids[type]] = { kind: "kept", size: typeof kept === "number" ? kept : null };
  }
  const lines = RANKED.flatMap((type) => {
    const node = ids[type];
    if (!(node in gold.ranks)) return [];
    const rank = gold.ranks[node] ?? null;
    const own = params(node);
    const toy = toyName(type, own);
    if (type === "vector_search" || type === "bm25_search") {
      const hook = TOY[type].params?.top_k ?? "Móc kéo";
      // Same verb as the diagnosis ("Tủ ngăn kéo không tìm thấy"): the passage is in the corpus.
      const where = rank === null ? "không tìm thấy đoạn đáp án" : `hạng ${rank} trên toàn kho`;
      const d = domain(env, type, "top_k");
      const max = d?.kind === "range" ? `, tối đa ${d.max}` : "";
      return [
        `${toy}: ${where}, ${hook} lấy ${typeof own.top_k === "number" ? own.top_k : "?"}${max}`,
      ];
    }
    const kept = type === "rerank" ? own.top_n : own.top_k;
    const size = typeof kept === "number" ? kept : "?";
    return [
      rank === null
        ? `${toy}: không có trong ${size} đoạn giữ lại`
        : `${toy}: hạng ${rank} trong ${size} đoạn giữ lại`,
    ];
  });
  // A case with two answer passages: `in_pack` is true once one is in, each rank is the best
  // passage's, and the missing one has its own flag (grading.py).
  const partial =
    gold.in_pack && gold.flags.some((f) => f === "ret.gold_missing" || f === "ctx.gold_dropped");
  return (
    <div className="mt-2 space-y-1 text-sm">
      <p>
        {split
          ? "Không đoạn nào của cách chia này chứa trọn câu đáp án."
          : partial
            ? "Đoạn đáp án: mới vào thùng một phần, còn thiếu đoạn khác."
            : `Đoạn đáp án: ${gold.in_pack ? "đã vào thùng" : "không vào thùng"}.`}
      </p>
      {lines.length > 0 && (
        <>
          <p>
            {split
              ? "Hạng của mảnh đứng cao nhất qua từng khối:"
              : gold.gold_chunks.length > 1
                ? "Hạng của đoạn đáp án đứng cao nhất qua từng khối:"
                : "Hạng qua từng khối:"}
          </p>
          <RankJourney
            ranks={gold.ranks}
            order={RANKED.map((type) => ids[type])}
            toys={Object.fromEntries(
              RANKED.map((type) => [ids[type], toyName(type, params(ids[type]))]),
            )}
            scales={scales}
            stamp={stamp}
          />
          <ul className="list-inside list-disc">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {gold.flags.length > 0 && (
        <ul className="list-inside list-disc text-fg-muted">
          {gold.flags.map((flag) => (
            <li key={flag}>{FLAG_VI[flag] ?? flag}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
