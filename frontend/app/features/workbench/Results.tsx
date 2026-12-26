import { useEffect, useState } from "react";

import { ResultColumns } from "~/components/ResultColumns";
import { buttonClass } from "~/components/ui/button";
import { StarIcon } from "~/components/ui/icons";
import { LAND_DELAY, Stamp } from "~/components/ui/Stamp";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { NextLink, useNextStep } from "~/features/zones/next";

import { Bar } from "./Bar";
import { sameJson, type Env } from "./bench";
import { Calibration } from "./calibration";
import { CaseCard } from "./CaseCard";
import { Compare } from "./Compare";
import {
  BACK_TO_LEVELS,
  DIAGNOSIS_VI,
  fmt,
  HISTORY_VI,
  LABEL_VI,
  LEVEL_COPY,
  lowerFirst,
  npcOf,
  RECORDED_VI,
  runStamp,
  TOKENS_VI,
  VIZ_STAMP,
  WHY_MENU,
} from "./copy";
import { Debrief } from "./Debrief";
import { Diagnosis } from "./Diagnosis";
import type { NextPick } from "./diff";
import { whyCase, type Slip } from "./guess";
import { SlipResult, WhyMenu } from "./GuessSlip";
import { History } from "./History";
import { fallbackAnswers, llmCalls, outTokenSpread, unfinished, type RunView } from "./run";
import { ScaleBill } from "./ScaleBill";
import type { BlockType, Graph } from "./schema";
import type { RunMark } from "./storage";
import { TraceBook, traceRows } from "./TraceBook";
import { useOpenCases } from "./useOpenCases";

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
  const { opened, reveal, toggle } = useOpenCases();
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
      <h2 id="wb-results" tabIndex={-1} className="font-display text-2xl font-bold tracking-tight">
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
            <Diagnosis
              env={env}
              run={run}
              report={run.report}
              gold={revealed}
              runGraph={runGraph}
              graph={graph}
              onFocusSlot={onFocusSlot}
            />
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
