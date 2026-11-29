import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { buttonClass } from "~/components/ui/button";
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashIcon,
  ClockIcon,
  PlayIcon,
} from "~/components/ui/icons";
import { ProjectorLink } from "~/features/projector/ProjectorLink";

import type { PostError } from "./api";
import type { Env } from "./bench";
import { rich } from "./BenchView";
import { caseTally } from "./caseCounts";
import {
  BACK_TO_LEVELS,
  failureTitle,
  fmt,
  LEVEL_COPY,
  outcomeText,
  PROJECTOR_VI,
  QUOTA_VI,
  RECORDED_VI,
  ROLE_VI,
  sameGraphNote,
  STEP_VI,
  toyName,
  VARIANT_VI,
  vaiVi,
} from "./copy";
import { askGrade, ASKS, type Slip } from "./guess";
import { Scrub } from "./Scrub";
import { BudgetMeter, runTokens } from "./BudgetMeter";
import { GuessSlip } from "./GuessSlip";
import { isActive, runningNodes, type CaseView, type RunView } from "./run";
import type { BlockType, Graph, Issue } from "./schema";
import type { QuotaView } from "./useQuota";
import { fixFor } from "./validate";

export type RequestState =
  | { state: "idle" }
  | { state: "sending"; key: string; body: string }
  | { state: "failed"; error: PostError; key: string; body: string };

/** Issues summary: the client's count, or a 422's title. */
export type Summary = { kind: "client" } | { kind: "server"; title: string };

/** The player's "Dừng lượt chạy" for the run on show: sent, or the cancel POST failed. */
export type StopState = "pending" | "failed" | null;

/** Failures only an administrator can fix: running the same graph again cannot help. */
const SERVER_SIDE = new Set(["llm_not_configured", "index_missing", "index_stale"]);

interface RunPanelProps {
  env: Env;
  graph: Graph;
  body: string;
  lastBody: string | null;
  issues: readonly Issue[];
  summary: Summary | null;
  request: RequestState;
  notes: readonly Issue[];
  run: RunView | null;
  stop: StopState;
  followedId: string | null;
  backTo: string;
  /** The guess slip draft for the next run (B1). */
  slip: Slip;
  onSlip: (next: Slip) => void;
  onOpen: () => void;
  onRetry: () => void;
  onRestore: () => void;
  /**
   * Puts the newest starred run's configuration back; null when no run has earned a star (N3),
   * and on the projector, where the history it reads is hidden (R3).
   */
  backToPassing: (() => void) | null;
  onFocusSlot: (type: BlockType, param?: string) => void;
  onStop: () => void;
  onReconnect: () => void;
  onRerun: () => void;
  /** A lost run: cancel it and go back to the bench without a new run. */
  onAbandon: () => void;
  onEdit: () => void;
  onFollow: (caseId: string) => void;
  /** N4: play the level's recorded run. Free, and it needs no awake API. */
  onRecorded: () => void;
  /** The recording could not be shown; the level still plays without it. */
  recordedFailed: boolean;
  /** The day's pool of fresh AI calls and what it lets Mở ca do (§5.1). */
  quota: QuotaView;
  /** This shift is the 3 samples alone: the pool did not cover the star run (§5.1). */
  samplesOnly: boolean;
  /** Projector mode (`?chieu=1`): the room's guess by show of hands, the projector's pool. */
  projector: boolean;
  /** Projector mode before "Mở kết quả": graded cases show as graded, not passed or failed (R4). */
  masked: boolean;
  /** Projector mode after "Mở kết quả", the bench unchanged: the run the room's questions mark. */
  answered: RunView | null;
}

/**
 * R4: the room guesses by show of hands. Nothing to type or click -- the letters are big enough
 * to read from the back row, and the teacher counts. Only a sample question, or a question of
 * the level's own slip, is ever shown (R8). A level whose slip has its own questions (W1,
 * watchtower.md §3.6) asks the room those: the library's three answers mean nothing at a desk.
 */
function HandRaise({ env, answered }: { env: Env; answered: RunView | null }) {
  const question = env.level.visible_cases[0]?.question;
  const asks = ASKS[env.level.id];
  return (
    <section aria-labelledby="wb-hands" className="rounded-md border border-line bg-subtle p-4">
      <h3 id="wb-hands" className="text-lg font-bold">
        {PROJECTOR_VI.guessHeading}
      </h3>
      {asks ? (
        <>
          <p className="mt-2 text-sm text-fg-muted">{PROJECTOR_VI.asksLead}</p>
          {asks.map((ask) => (
            <div key={ask.id} data-hand-ask={ask.id} className="mt-4">
              <p>{ask.legend}</p>
              <Hands
                options={ask.options.map(
                  (text, at) => [String.fromCharCode(65 + at), text] as const,
                )}
                answer={answered ? askGrade(env.level.id, ask.id, answered) : null}
              />
            </div>
          ))}
        </>
      ) : (
        <>
          {question && <p className="mt-2">{question}</p>}
          <p className="mt-2 text-sm text-fg-muted">{PROJECTOR_VI.guessLead}</p>
          <Hands options={PROJECTOR_VI.options} />
        </>
      )}
    </section>
  );
}

/**
 * One answer per line under its big letter, as the room raises its hands. Once the teacher opens
 * the run, `answer` (an index into `options`) is the true one: its letter takes a heavy frame and
 * the line says "Đáp án" in words, with a tick, so it reads without colour from the back row.
 */
function Hands({
  options,
  answer = null,
}: {
  options: readonly (readonly [string, string])[];
  answer?: number | null;
}) {
  return (
    <ol className="mt-3 space-y-2">
      {options.map(([letter, text], at) => {
        const right = at === answer;
        return (
          <li
            key={letter}
            data-hand-answer={right ? "" : undefined}
            className="flex flex-wrap items-center gap-x-3 gap-y-1"
          >
            <span
              aria-hidden="true"
              data-hand-letter={letter}
              className={`flex size-12 shrink-0 items-center justify-center rounded-md bg-surface text-2xl font-bold ${
                right ? "border-4 border-fg" : "border border-line"
              }`}
            >
              {letter}
            </span>
            <span>
              <span className="sr-only">{letter}. </span>
              {text}
            </span>
            {right && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-line-strong bg-surface px-2 text-sm font-semibold">
                <CheckIcon />
                {PROJECTOR_VI.answer}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The pool beside Mở ca (roadmap-v0.4 §5.1): what is left and when it refills, then what this
 * shift costs or why the button now offers less. "ước tính" stays until T1, since every server
 * counter lives in RAM and a Render restart zeroes it.
 */
function QuotaLines({ quota }: { quota: QuotaView }) {
  const { left, refill, cost, mode, note } = quota;
  return (
    <div id="wb-quota" className="space-y-1 text-sm">
      {left === null ? (
        <p className="text-fg-muted">{QUOTA_VI.unknown}</p>
      ) : (
        <>
          <p className="font-semibold">
            {quota.pool === "projector" ? PROJECTOR_VI.left(left) : QUOTA_VI.left(left)}
            {refill && ` · ${QUOTA_VI.refill(refill)}`}
          </p>
          <p className="text-fg-muted">
            {mode === "shift"
              ? QUOTA_VI.cost(cost)
              : mode === "sample"
                ? QUOTA_VI.sampleOnly
                : QUOTA_VI.empty}
          </p>
        </>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}

export function RunPanel(props: RunPanelProps) {
  const { run } = props;
  return (
    <div className="space-y-6">
      {isActive(run) && run ? <Running {...props} run={run} /> : <Editing {...props} />}
      {run && run.cases.length > 0 && (
        <>
          {/* Outside the case table's own region, not in it: that region's first button is
              the first case's row, and two specs read it that way. A control slipped in
              above it silently becomes "the first button" instead.

              Only once the run is over, too: while it is live the follow moves on its own,
              and a control fighting the run for it would keep snatching the view back (N4). */}
          {!isActive(run) && !props.masked && (
            <Scrub cases={run.cases} followedId={props.followedId} onFollow={props.onFollow} />
          )}
          <CaseTable
            run={run}
            masked={props.masked}
            env={props.env}
            followedId={props.followedId}
            onFollow={props.onFollow}
          />
        </>
      )}
    </div>
  );
}

/**
 * An inline confirm (§8.4, §8.5): opening it focuses its question, so a screen reader reads it;
 * closing it (a button, or Escape anywhere in it) gives focus back to the button that opened it.
 */
function useConfirm() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) question.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") setOpen(false);
  };
  return { open, setOpen, opener, question, onKeyDown };
}

function Editing({
  env,
  graph,
  body,
  lastBody,
  issues,
  summary,
  request,
  notes,
  run,
  stop,
  backTo,
  slip,
  onSlip,
  onOpen,
  onRetry,
  onRestore,
  backToPassing,
  onFocusSlot,
  onRerun,
  onEdit,
  onRecorded,
  recordedFailed,
  quota,
  projector,
  answered,
}: RunPanelProps) {
  const {
    open: restoring,
    setOpen: setRestoring,
    opener,
    question,
    onKeyDown: onRestoreKey,
  } = useConfirm();
  // Its own instance: two confirms that shared one state would both open at once.
  const {
    open: reverting,
    setOpen: setReverting,
    opener: revertOpener,
    question: revertQuestion,
    onKeyDown: onRevertKey,
  } = useConfirm();
  const { level } = env;
  const tally = caseTally(level);
  // An unscored question still calls the AI: say so rather than let "13" contradict the brief's 12.
  const callsNote =
    tally.unscored > 0
      ? `${tally.calls} lời gọi: ${tally.stars} câu tính sao và ${tally.unscored} câu không tính sao`
      : `${tally.calls} lời gọi`;
  const errors = issues.filter((issue) => issue.severity === "error");
  const typeOf = (node: string | null) => graph.nodes.find((n) => n.id === node);
  const sending = request.state === "sending";
  const failure = run?.phase === "failed" ? run.failure : undefined;
  // The player's own stop is not an error: a neutral box, in the player's words.
  const stopped = failure?.code === "cancelled" && stop !== null;

  return (
    <section aria-labelledby="wb-open-title" className="space-y-4">
      {failure && (
        <div
          id="wb-run-failed"
          role={stopped ? "status" : "alert"}
          tabIndex={-1}
          className={`rounded-md border border-line p-4 ${stopped ? "bg-subtle" : "bg-danger-tint"}`}
        >
          <p className="font-semibold">{failureTitle(failure.code)}</p>
          <p className="mt-1 text-sm">
            {stopped
              ? "Bạn đã dừng lượt chạy. Các câu đã chấm vẫn ở bảng câu."
              : failure.message_vi}{" "}
            Cấu hình của bạn vẫn còn nguyên.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!SERVER_SIDE.has(failure.code) && (
              <button type="button" onClick={onRerun} className={buttonClass("secondary")}>
                Chạy lại
              </button>
            )}
            <button type="button" onClick={onEdit} className={buttonClass("quiet")}>
              Chỉnh cấu hình
            </button>
          </div>
        </div>
      )}

      <h2 id="wb-open-title" className="text-2xl font-bold tracking-tight">
        Mở ca
      </h2>
      <p className="text-sm">Ngân sách sao 2: {fmt(level.token_budget)} token cho cả lượt.</p>
      <p className="text-sm text-fg-muted">
        Mỗi lần mở ca, trợ lý gọi AI thật một lần cho mỗi câu ({callsNote}). Cấu hình đã chạy rồi
        thì dùng kết quả đã lưu, không gọi lại.
      </p>
      {/* Only after a finished run: after a failed one, running the same graph again is the fix. */}
      {body === lastBody && run?.phase === "finished" && (
        <p className="text-sm text-fg-muted">{sameGraphNote(run)}</p>
      )}

      {summary && errors.length > 0 && (
        <div
          id="wb-issues"
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-line bg-danger-tint p-4"
        >
          <p className="font-semibold">
            {summary.kind === "server"
              ? summary.title
              : `Còn ${errors.length} lỗi cần sửa trước khi mở ca.`}
          </p>
          <ul className="mt-2 space-y-1">
            {errors.map((issue, index) => {
              const node = typeOf(issue.node);
              const text = rich(issue.message_vi);
              const fix = fixFor(env, graph, issue);
              return (
                // By position, like the slot's rows: the same line can come twice.
                <li key={index} className="text-sm">
                  {node ? (
                    <button
                      type="button"
                      onClick={() => onFocusSlot(fix?.slot ?? node.type, fix?.param)}
                      className="min-h-11 text-left underline underline-offset-4"
                    >
                      {toyName(node.type, node.params)}: {text} {fix?.hint}
                    </button>
                  ) : (
                    text
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {request.state === "failed" && (
        <div
          id="wb-request-error"
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-line bg-warning-tint p-4"
        >
          <p className="font-semibold">{request.error.title}</p>
          {request.error.lines.map((line) => (
            <p key={line} className="mt-1 text-sm">
              {line}
            </p>
          ))}
          {(request.error.retry || request.error.backLink) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {request.error.retry && (
                <button type="button" onClick={onRetry} className={buttonClass("secondary")}>
                  Thử lại
                </button>
              )}
              {request.error.backLink && (
                <ProjectorLink to={backTo} className={buttonClass("quiet")}>
                  {BACK_TO_LEVELS}
                </ProjectorLink>
              )}
            </div>
          )}
        </div>
      )}

      {/* Open by default (plan v0.7 Q2): predicting before a run is the step the evidence backs
          (Mayer & Johnson 2010; Crouch 2004), still optional and one tap to fold away. It was
          collapsed to keep Mở ca on the first screen at 1280x800 (§2.1), which the full-width
          machine already gave up (level-identity §2.7); once the aside sticks, Mở ca is still in
          view at 1280x800 with the slip open, W1's included. Locked while the graph is out:
          the slip leaves with this run. On the projector the room guesses by show of hands
          instead (R4): HandRaise. */}
      <details open className="min-w-0 chieu:hidden">
        <summary className="min-h-11 cursor-pointer list-none text-sm font-semibold underline underline-offset-4">
          Đoán trước khi mở ca
        </summary>
        <fieldset disabled={sending} className="min-w-0">
          <GuessSlip env={env} slip={slip} onChange={onSlip} />
        </fieldset>
      </details>

      {projector && <HandRaise env={env} answered={answered} />}
      {projector && !quota.awake && (
        <div
          id="wb-waking"
          role="status"
          className="rounded-md border border-line bg-warning-tint p-4"
        >
          <p className="font-semibold">{PROJECTOR_VI.waking}</p>
          <p className="mt-1 text-sm">{PROJECTOR_VI.wakingNote}</p>
        </div>
      )}
      <QuotaLines quota={quota} />

      <button
        id="wb-open-button"
        type="button"
        onClick={quota.mode === "recorded" ? onRecorded : onOpen}
        disabled={sending}
        aria-busy={sending}
        className={buttonClass("primary", "w-full")}
      >
        {sending
          ? "Đang gửi cấu hình…"
          : quota.mode === "shift"
            ? "Mở ca"
            : quota.mode === "sample"
              ? QUOTA_VI.sampleButton
              : RECORDED_VI.open}
      </button>

      {/* Only before the player's own first run: after that the bench has something truer to
          show than the starter's log, and a second "watch a run" button competes with it. With
          the pool spent, the main button already is that button. */}
      {/* R6: on the projector a sleeping API also brings it back, whatever ran before. */}
      {(run === null || (projector && !quota.awake)) && quota.mode !== "recorded" && (
        <div className="space-y-1">
          <button
            type="button"
            onClick={onRecorded}
            disabled={sending}
            className={buttonClass("inline", "w-full")}
          >
            {RECORDED_VI.open}
          </button>
          <p className="text-sm text-fg-muted">
            {recordedFailed ? RECORDED_VI.failed : RECORDED_VI.note}
          </p>
        </div>
      )}

      {notes.length > 0 && (
        <ul className="space-y-1 text-sm text-fg-muted">
          {notes.map((note, index) => (
            <li key={index}>{rich(note.message_vi)}</li>
          ))}
        </ul>
      )}

      <details className="group chieu:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-brand">
          Xem cấu hình JSON
          <ChevronDownIcon />
        </summary>
        <pre
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must take focus for keyboard users
          tabIndex={0}
          className="max-h-96 overflow-auto rounded-sm bg-subtle p-3 font-mono text-xs"
        >
          {JSON.stringify(graph, null, 2)}
        </pre>
      </details>

      {restoring ? (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any of its controls closes the confirm
        <div onKeyDown={onRestoreKey} className="rounded-md border border-line p-4">
          <p ref={question} tabIndex={-1} className="text-sm">
            Cấu hình hiện tại sẽ được thay bằng cấu hình khởi đầu của màn.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setRestoring(false);
                onRestore();
              }}
              // Restoring mid-POST would reset the request and let a second POST out.
              disabled={sending}
              className={buttonClass("primary")}
            >
              Khôi phục
            </button>
            <button
              type="button"
              onClick={() => setRestoring(false)}
              disabled={sending}
              className={buttonClass("secondary")}
            >
              Giữ cấu hình
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={opener}
          type="button"
          onClick={() => setRestoring(true)}
          disabled={sending}
          className={buttonClass("inline")}
        >
          Khôi phục cấu hình khởi đầu
        </button>
      )}

      {/* N3: back to the newest configuration that earned a star. Absent until one has. */}
      {backToPassing !== null &&
        (reverting ? (
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any of its controls closes the confirm
          <div onKeyDown={onRevertKey} className="rounded-md border border-line p-4">
            <p ref={revertQuestion} tabIndex={-1} className="text-sm">
              Cấu hình hiện tại sẽ được thay bằng cấu hình của lượt đạt gần nhất.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setReverting(false);
                  backToPassing();
                }}
                // Same reason as the starter restore: replacing mid-POST would reset the
                // request and let a second POST out.
                disabled={sending}
                className={buttonClass("primary")}
              >
                Quay về
              </button>
              <button
                type="button"
                onClick={() => setReverting(false)}
                disabled={sending}
                className={buttonClass("secondary")}
              >
                Giữ cấu hình
              </button>
            </div>
          </div>
        ) : (
          <button
            ref={revertOpener}
            type="button"
            onClick={() => setReverting(true)}
            disabled={sending}
            className={buttonClass("inline")}
          >
            Quay về bản đạt gần nhất
          </button>
        ))}
    </section>
  );
}

function Running({
  env,
  run,
  samplesOnly,
  masked,
  stop,
  onStop,
  onReconnect,
  onRerun,
  onAbandon,
}: RunPanelProps & { run: RunView }) {
  const {
    open: stopping,
    setOpen: setStopping,
    opener,
    question,
    onKeyDown: onStopKey,
  } = useConfirm();
  const graded = run.cases.filter((c) => c.state === "graded").length;
  return (
    <section aria-labelledby="wb-running" className="space-y-4">
      <h2 id="wb-running" tabIndex={-1} className="scroll-mt-4 text-2xl font-bold tracking-tight">
        Đang chạy ca
      </h2>
      {run.scope === "mau" && (
        <div className="rounded-md border border-line p-3 text-sm">
          <p className="font-semibold">{STEP_VI.sample}</p>
          <p className="mt-1 text-fg-muted">
            {samplesOnly ? STEP_VI.sampleAloneNote : STEP_VI.sampleNote}
          </p>
        </div>
      )}
      {run.scope === "bien_the" && (
        <p className="rounded-md border border-line p-3 text-sm">{VARIANT_VI.step}</p>
      )}
      <p className="text-sm font-semibold tabular-nums">
        {graded}/{run.cases.length} câu đã chấm
      </p>
      {/* Only a star run is judged on tokens: samples and a variant earn no star (G4). Not on
          the projector before "Mở kết quả" either: the meter calls star 2 as it fills (R4). */}
      {run.scope === undefined && !masked && (
        <BudgetMeter used={runTokens(run)} budget={env.level.token_budget} />
      )}
      <p role="status" className="text-sm empty:hidden">
        {run.stream === "connecting" && (
          <span className="block text-fg-muted">Đang nối tới lượt chạy…</span>
        )}
        {run.stream === "reconnecting" && (
          <span className="block font-semibold text-warning">Mất kết nối, đang nối lại…</span>
        )}
        {stop === "pending" && <span className="block text-fg-muted">Đang dừng lượt chạy…</span>}
        {stop === "failed" && (
          <span className="block font-semibold text-danger">
            Chưa dừng được lượt chạy. Bấm Dừng ca lần nữa.
          </span>
        )}
      </p>
      {run.stream === "lost" && (
        <div
          id="wb-lost"
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-line bg-warning-tint p-4"
        >
          <p className="font-semibold">Không theo dõi được lượt chạy nữa.</p>
          <p className="mt-1 text-sm">
            Mất kết nối tới máy chủ. Thử nối lại để xem tiếp lượt này. Chạy lại sẽ hủy lượt này và
            mở ca mới, tốn lời gọi AI như một lần mở ca.
          </p>
          {/* The free action first: Chạy lại spends a new run's AI calls. Three never fit one
              row of the aside, so the quiet way out gets its own, on the text edge. */}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onReconnect} className={buttonClass("primary")}>
              Thử nối lại
            </button>
            <button type="button" onClick={onRerun} className={buttonClass("secondary")}>
              Chạy lại
            </button>
          </div>
          <button type="button" onClick={onAbandon} className={buttonClass("inline", "mt-1")}>
            Chỉnh cấu hình
          </button>
        </div>
      )}
      {stopping ? (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any of its controls closes the confirm
        <div onKeyDown={onStopKey} className="rounded-md border border-line p-4">
          <p ref={question} tabIndex={-1} className="text-sm">
            Dừng lượt chạy này? Các câu đã gọi AI vẫn bị tính.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setStopping(false);
                onStop();
              }}
              className={buttonClass("secondary")}
            >
              Dừng lượt chạy
            </button>
            <button
              type="button"
              onClick={() => setStopping(false)}
              className={buttonClass("quiet")}
            >
              Chạy tiếp
            </button>
          </div>
        </div>
      ) : (
        run.stream !== "lost" && (
          <button
            ref={opener}
            type="button"
            onClick={() => setStopping(true)}
            className={buttonClass("secondary", "w-full")}
          >
            Dừng ca
          </button>
        )
      )}
    </section>
  );
}

/** "#3 · Câu mẫu · Hỏi một dữ kiện", plus "· Câu của Minh" on case #1 (§8.5). */
export function caseTitle(c: CaseView, levelId: string): string {
  // The asker belongs to the level's case #1; a variant run's only case is #1 too.
  const asker = c.n === 1 && c.role === "visible" ? LEVEL_COPY[levelId]?.asker : undefined;
  return `#${c.n} · ${ROLE_VI[c.role] ?? c.role} · ${vaiVi(c.vai)}${asker ? ` · Câu của ${asker}` : ""}`;
}

function caseState(c: CaseView, env: Env): string {
  if (c.state === "graded") return outcomeText(c);
  const running = runningNodes(c);
  if (running.length === 0) return "Chờ";
  const toys = running.map((node) => {
    const block = c.steps[node]?.block;
    return block && block in env.blocks ? toyName(block as BlockType) : node;
  });
  return `Đang chạy: ${toys.join(", ")}`;
}

function CaseTable({
  run,
  masked,
  env,
  followedId,
  onFollow,
}: {
  run: RunView;
  masked: boolean;
  env: Env;
  followedId: string | null;
  onFollow: (caseId: string) => void;
}) {
  return (
    <section aria-labelledby="wb-cases-title">
      <h3 id="wb-cases-title" tabIndex={-1} className="scroll-mt-4 text-base font-bold">
        Bảng câu
      </h3>
      <ul className="mt-2 space-y-1">
        {run.cases.map((c) => {
          const running = !c.graded && runningNodes(c).length > 0;
          // R4: on the projector a graded case says only that it was graded until the reveal.
          const hide = masked && c.graded !== undefined;
          const Icon = hide
            ? CircleDashIcon
            : !c.graded
              ? running
                ? PlayIcon
                : ClockIcon
              : c.graded.passed
                ? CheckIcon
                : AlertIcon;
          const tone =
            hide || !c.graded
              ? "bg-surface"
              : !c.graded.counted
                ? "bg-subtle"
                : c.graded.passed
                  ? "bg-success-tint"
                  : "bg-danger-tint";
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={c.id === followedId}
                onClick={() => onFollow(c.id)}
                // N18: the row turns over as its case.graded arrives; instant with reduced motion.
                className={`flex min-h-12 w-full flex-col items-start gap-0.5 rounded-sm border px-3 py-2 text-left text-sm ${tone} ${c.graded ? "motion-safe:animate-flip" : ""} ${c.id === followedId ? "border-brand ring-1 ring-brand" : "border-line"}`}
              >
                <span className="font-semibold">{caseTitle(c, env.level.id)}</span>
                {c.question && <span className="line-clamp-2 text-fg-muted">{c.question}</span>}
                <span className="inline-flex items-center gap-1">
                  <Icon className="size-3.5 shrink-0" />
                  {hide ? PROJECTOR_VI.graded : caseState(c, env)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
