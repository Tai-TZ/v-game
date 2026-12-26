import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import * as v from "valibot";

import { RestoreScroll } from "~/components/RestoreScroll";
import { useProjector } from "~/features/projector/projector";
import { NightBoundary } from "~/features/redblue/NightBoundary";
import { hasNights } from "~/features/redblue/nights";
import { focusAtTop } from "~/lib/focus";
import { useHydrated } from "~/lib/useHydrated";

import { cancelRun, newKey, postRun, type PostScope } from "./api";
import { benchFromGraph, graphFromBench, sameJson, type Bench, type Env } from "./bench";
import { BenchSection } from "./BenchView";
import { Brief } from "./Brief";
import { caseTally } from "./caseCounts";
import { FIRST_TOUCH_VI, liveMessage, RECORDED_VI } from "./copy";
import { FirstStep, FirstStepPlace, type FaultState } from "./FirstStep";
import { EMPTY_SLIP, isEmptySlip, type Slip } from "./guess";
import { HintLadder, useHints } from "./HintLadder";
import { firstTouches, firstTouchTypes, type Pointer } from "./hints";
import { JumpToOpen } from "./JumpToOpen";
import { hasIndex, previewableCase, shouldPreview } from "./preview";
import { RECORDED_RUN_ID } from "./recorded";
import { Results } from "./Results";
import { revealable, RevealGate } from "./RevealGate";
import { isActive, runReducer, sampleVerdict, type BenchRun } from "./run";
import { lastPassing } from "./runHistory";
import { RunPanel, type RequestState, type StopState, type Summary } from "./RunPanel";
import { SampleResult } from "./SampleResult";
import { GraphSchema, type BlockType, type Graph, type Issue } from "./schema";
import { slotTargets } from "./slot/focus";
import {
  loadHistory,
  loadSaved,
  loadSlip,
  recordExtras,
  save,
  saveSlip,
  type RunMark,
} from "./storage";
import { useClassCode } from "./useClassCode";
import { usePreview, useStaticViz } from "./usePreview";
import { useQuota } from "./useQuota";
import { useRecordedRun } from "./useRecordedRun";
import {
  useCancelOnLeave,
  useLastAttempt,
  useLastSample,
  useRunStream,
  useStarRunAfterSample,
} from "./useRun";
import { resultHeading, useFocusLater, useRunFocus } from "./useRunFocus";
import { useBestStars, useRecordHistory, useRecordStars } from "./useRunRecords";
import { errorsOf, validateGraph } from "./validate";
import { VariantResult } from "./VariantResult";
import { loadSeen, markSeen, pickVariant } from "./variants";

/** Đêm Đỏ–Xanh: its own chunk, fetched only on a level that has nights. */
const NightBlock = lazy(() => import("~/features/redblue/NightBlock"));

interface WorkbenchProps {
  env: Env;
  starter: Bench;
  back: string;
}

/**
 * A level's head, the place of its machine, and its bench. The bench starts from what this
 * browser keeps, which the build cannot know, so a level's HTML has still blocks there. The rest
 * stays as it was opened: a reader may have unfolded the story by the time the bench is here.
 */
export function WorkbenchPage(props: WorkbenchProps) {
  const hydrated = useHydrated();
  const [won, setWon] = useState(false);
  // States, not refs: the bench re-renders into each place once it exists.
  const [stepHost, setStepHost] = useState<HTMLDivElement | null>(null);
  const [machineHost, setMachineHost] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <Brief
        level={props.env.level}
        won={won}
        firstStep={<FirstStepPlace hostRef={setStepHost} opening={!hydrated} />}
      />
      {/* The machine spans both columns: the bench draws it here through a portal (owner's call,
          2026-11-02, level-identity §2.7). Mở ca no longer reaches the first screen at 1280×800;
          the aside is sticky, so it is one scroll away and then stays in view. */}
      <div ref={setMachineHost} className="mt-8" />
      {hydrated ? (
        <>
          <Workbench {...props} stepHost={stepHost} machineHost={machineHost} onWon={setWon} />
          <RestoreScroll />
        </>
      ) : (
        <BenchOpening />
      )}
    </>
  );
}

/** Still blocks (no shimmer, art §9.4) where the bench goes. */
function BenchOpening() {
  const block = "rounded-md bg-subtle";
  return (
    <>
      <div aria-hidden="true" className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className={`h-28 ${block}`} />
          ))}
        </div>
        <div className={`h-64 ${block}`} />
      </div>
      <p role="status" className="sr-only">
        Đang tải màn
      </p>
    </>
  );
}

/** The graph of the run on show; ours, so it parses, but checked like any other JSON. */
function parseGraph(body: string | null): Graph | null {
  if (body === null) return null;
  const parsed = v.safeParse(GraphSchema, JSON.parse(body));
  return parsed.success ? parsed.output : null;
}

function Workbench({
  env,
  starter,
  back,
  stepHost,
  machineHost,
  onWon,
}: WorkbenchProps & {
  /** Where the head of the page keeps room for the first step, and for the machine. */
  stepHost: HTMLElement | null;
  machineHost: HTMLElement | null;
  /** Told whether the level is won, for the scene in the page's head. */
  onWon: (won: boolean) => void;
}) {
  const { level } = env;
  const [initial] = useState(() => loadSaved(env));
  const [bench, setBench] = useState<Bench>(initial.bench ?? starter);
  const [saved, setSaved] = useState(initial.bench !== null);
  const graph = useMemo(() => graphFromBench(env, bench), [env, bench]);
  const body = useMemo(() => JSON.stringify(graph), [graph]);
  const clientIssues = useMemo(() => validateGraph(env, graph), [env, graph]);
  const [serverIssues, setServerIssues] = useState<Issue[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [request, setRequest] = useState<RequestState>({ state: "idle" });
  const [notes, setNotes] = useState<Issue[]>([]);
  const [ours, dispatch] = useReducer(runReducer, null);
  const [lastBody, setLastBody] = useState<string | null>(null);
  const [followed, setFollowed] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<BlockType | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [stopping, setStopping] = useState<{ runId: string; state: "pending" | "failed" } | null>(
    null,
  );
  const [slip, setSlip] = useState(() => loadSlip(level.id));
  // What the page holds NOW, for the one handler that answers after an await (`showRecorded`):
  // its own closure is from the click, and the player may have done something since.
  const latestSlip = useRef(slip);
  /** How many runs of their own the player has started, so a late answer can tell. */
  const ownRuns = useRef(0);
  /** The slip that went with a run, graded once that run finishes. */
  const [ranSlip, setRanSlip] = useState<{ runId: string; slip: Slip } | null>(null);
  const focusLater = useFocusLater();

  // Everything that talks to the server keys off `live`, the run the reducer is driving. The
  // recorded run has no run id on any server: streaming, cancelling or reconnecting it would
  // call `/api/runs/da-ghi/...`.
  useRunStream(ours?.runId ?? null, attempt, dispatch);
  const left = useCancelOnLeave(ours);
  const recorded = useRecordedRun(level);
  const viz = useStaticViz(level);
  // Everything the player looks at reads `run`: the recorded log stands in until they run
  // something of their own, and `scope` keeps the two apart wherever that matters.
  const run = ours ?? recorded.run;
  useEffect(() => {
    latestSlip.current = slip;
  }, [slip]);
  // Projector mode (lesson plan R4): every run's outcome stays covered until the teacher opens
  // it, so the room guesses first. Keyed by run, so the next run is covered again.
  const projector = useProjector().on;
  // With the bench it was opened over: the room's questions show their answers until it changes.
  const [revealed, setRevealed] = useState<{ runId: string; body: string } | null>(null);
  const masked = projector && run !== null && run.runId !== revealed?.runId;
  const awaitingReveal = masked && revealable(run) ? run.runId : null;
  // The run whose answers the room's questions mark (R4): opened, and the bench not touched since,
  // so the room guesses the next run afresh.
  const answered = projector && run !== null && !masked && revealed?.body === body ? run : null;
  // N16: the ladder follows the player's own last run; N17: the first-touch lines of the page.
  const [tips, setTips] = useState<Partial<Record<BlockType, string>>>({});
  const sample = useLastSample(ours);
  useRecordStars(level, run);
  // R4: a star the room has not been shown yet must not stamp the scene before "Mở kết quả",
  // nor one this browser saved before the lesson.
  const stars = useBestStars(level, masked ? null : run, !projector);
  const won = stars > 0;
  useLayoutEffect(() => onWon(won), [onWon, won]);
  const [history, setHistory] = useState<RunMark[]>(() => loadHistory(level.id));
  const passing = lastPassing(history);
  useRecordHistory(
    level.id,
    run,
    lastBody,
    setHistory,
    run && ranSlip?.runId === run.runId ? ranSlip.slip : null,
  );
  // Set by Mở ca from the pool (§5.1): when it only covers the samples, they run alone. State,
  // not a ref, because the hook below reads it during render.
  const [samplesOnly, setSamplesOnly] = useState(false);
  // A fresh arrow each render re-runs the effect; the hook's own guard, not a trimmed dep
  // list, is what keeps it to one star run per sample run (same rule as useRecordHistory).
  useStarRunAfterSample(
    ours,
    lastBody,
    (starBody) => {
      void send(starBody, newKey());
    },
    samplesOnly,
  );
  const slipOf = useCallback(
    (runId: string) => (ranSlip?.runId === runId ? ranSlip.slip : null),
    [ranSlip],
  );
  const quota = useQuota({
    levelId: level.id,
    cases: caseTally(level).calls,
    ours,
    samplesCached: sample !== null && lastBody === body,
    slipOf,
    projector,
  });
  // The recorded run is free, so the button that only offers it asks for no code.
  const classCode = useClassCode(quota.codeRequired && quota.mode !== "recorded");
  // A variant run is the self-fix after hint 3: the ladder stays on the attempt it came from.
  const [variantId, setVariantId] = useState<string | null>(null);
  const [variantRefused, setVariantRefused] = useState(false);
  const lastAttempt = useLastAttempt(ours, variantId);
  const hints = useHints({
    levelId: level.id,
    zoneId: level.zone,
    run: lastAttempt,
    ranBody: lastBody,
    gate: {
      left: quota.left,
      starPrice: caseTally(level).calls,
    },
  });

  const issues = serverIssues ?? clientIssues;
  const active = isActive(run);
  const locked = active || request.state === "sending";
  // The graph that ran. The recorded run was not posted from this page, so `lastBody` knows
  // nothing of it: it is the level's starter, which is what B0 recorded. One body for the bench
  // (`changed`) and the results (`runGraph`), so the two cannot disagree about what ran.
  const starterBody = useMemo(() => JSON.stringify(graphFromBench(env, starter)), [env, starter]);
  const ranBody = run?.scope === "da_ghi" ? starterBody : lastBody;
  const changed = ranBody !== null && body !== ranBody;
  const runGraph = useMemo(() => parseGraph(ranBody), [ranBody]);
  const benchRun: BenchRun = !run ? "none" : changed ? "stale" : isActive(run) ? "active" : "done";

  // The dome previews the sample case the player follows, or the level's first sample before a
  // run exists to follow one. A followed hidden or trap case falls back: see previewableCase.
  const previewCase = previewableCase(followed, run?.cases ?? [], level);
  const previewNodes = usePreview(
    level.id,
    previewCase,
    body,
    shouldPreview(benchRun) && hasIndex(level),
  );

  const firstVisible = run?.cases.find((c) => c.role === "visible") ?? run?.cases[0];
  const followedCase = run?.cases.find((c) => c.id === followed) ?? firstVisible ?? null;
  const reveal = run?.report?.gold[followedCase?.id ?? ""];
  const benchView =
    run && followedCase && !changed && !masked
      ? {
          run,
          followed: followedCase,
          // The whole reveal, not just the chunk ids: the dome needs ranks[node]. The server
          // now sends gold for samples only (runs.py), so `visible` is the second lock: a
          // stale deploy or a replayed log must not turn the dome into a hidden-case readout.
          gold: reveal
            ? {
                chunks: reveal.gold_chunks,
                ranks: reveal.ranks,
                flags: reveal.flags,
                visible: followedCase.role === "visible",
              }
            : null,
        }
      : null;

  useRunFocus({ run, ours, sample, awaitingReveal, revealed });
  const stop: StopState = stopping && stopping.runId === run?.runId ? stopping.state : null;

  function edit(next: Bench) {
    const fresh = firstTouches(firstTouchTypes(graph, graphFromBench(env, next)));
    if (fresh.length > 0) {
      setTips((shown) => ({
        ...shown,
        ...Object.fromEntries(
          fresh.flatMap((t) => (FIRST_TOUCH_VI[t] ? [[t, FIRST_TOUCH_VI[t]]] : [])),
        ),
      }));
    }
    hints.markLook(); // turning a toy is a free look (L1 §11)
    setBench(next);
    setSaved(save(level.id, level.version, graphFromBench(env, next)));
    setServerIssues(null);
    setSummary(null);
    setRequest({ state: "idle" });
    setNotes([]);
    setHighlight(null);
  }

  /**
   * "Áp dụng" on a night's way to stop it (Đêm Đỏ–Xanh): the change made through `edit`, as a
   * hand edit is, so it is saved and the night's result shows as the earlier setup's. Not while
   * the bench is locked for a run, and not a change the bench cannot hold (`apply` gives null).
   * A change the bench already has is taken as made, with nothing to save.
   */
  function applyToBench(apply: (env: Env, bench: Bench) => Bench | null): boolean {
    if (locked) return false;
    const next = apply(env, bench);
    if (next === null) return false;
    if (!sameJson(next, bench)) edit(next);
    return true;
  }

  /**
   * Puts a remembered configuration back on the bench (N3). A body the bench can no longer draw
   * -- an older level version, a value outside today's domain -- leaves the bench alone and
   * says one line, the same discipline as a discarded saved config (W8).
   */
  function benchFrom(mark: RunMark) {
    const graph = parseGraph(mark.body);
    const remembered = graph === null ? null : benchFromGraph(env, graph);
    if (remembered === null) {
      setNotes([
        {
          code: "W_HISTORY_STALE",
          severity: "info",
          node: null,
          port: null,
          message_vi: "Cấu hình của lượt đó không còn vẽ được trên bàn thợ của màn này.",
        },
      ]);
      return;
    }
    edit(remembered);
  }

  function editSlip(next: Slip) {
    setSlip(next);
    saveSlip(level.id, next);
  }

  /** `before`: the cancel of a lost run, so the server's single run slot is free first. */
  async function send(sendBody: string, key: string, before?: Promise<unknown>, scope?: PostScope) {
    // A function, not `left.current`: TS would narrow it to false across the awaits.
    const gone = () => left.current;
    setRequest({ state: "sending", key, body: sendBody });
    await before;
    if (gone()) return;
    const result = await postRun(level.id, sendBody, key, scope, classCode.code);
    if (result.ok) classCode.accepted();
    if (gone()) {
      // The player left while the request was out: nobody will watch this run (§2.2).
      if (result.ok) void cancelRun(result.runId, { keepalive: true });
      return;
    }
    if (!result.ok) {
      if (result.error.issues) {
        setServerIssues(result.error.issues);
        setSummary({ kind: "server", title: result.error.title });
        setRequest({ state: "idle" });
        focusLater("#wb-issues");
      } else if (result.error.classCode) {
        classCode.refuse(result.error.title);
        setVariantRefused(typeof scope === "object");
        setRequest({ state: "idle" });
        focusLater("#wb-class-code");
      } else {
        setRequest({ state: "failed", error: result.error, key, body: sendBody, scope });
        focusLater("#wb-request-error");
      }
      return;
    }
    setNotes(result.issues.filter((issue) => issue.severity === "info"));
    // The slip goes with this run; the next run starts from a blank one. Not on the projector
    // (R3, R8): the room guessed by hand, and a draft left on this machine -- a pair's own, when
    // theirs is the one put up -- neither rides the class's run nor leaves with it.
    setRanSlip(projector || isEmptySlip(slip) ? null : { runId: result.runId, slip });
    if (!projector) editSlip(EMPTY_SLIP);
    setLastBody(sendBody);
    // Met now that it runs, so the next variant of the same lesson is another case.
    if (typeof scope === "object") markSeen(level.id, scope.variant);
    setVariantId(typeof scope === "object" ? result.runId : null);
    setFollowed(null);
    setAttempt(0);
    dispatch({ kind: "reset", runId: result.runId });
    ownRuns.current += 1;
    setRequest({ state: "idle" });
    focusLater("#wb-running");
  }

  /** Whether a run can be sent; if not, what is missing is said and focused. */
  function canOpen(): boolean {
    if (errorsOf(issues).length > 0) {
      if (!serverIssues) setSummary({ kind: "client" });
      focusLater("#wb-issues");
      return false;
    }
    return hasCode();
  }

  function hasCode(): boolean {
    if (classCode.ready()) return true;
    focusLater("#wb-class-code");
    return false;
  }

  function openShift(before?: Promise<unknown>) {
    if (!canOpen()) return;
    // The sample step first (N2). `useStarRunAfterSample` starts the star run behind it, unless
    // the day's pool only covers the samples (§5.1).
    setSamplesOnly(quota.mode === "sample");
    void send(body, newKey(), before, "mau");
  }

  /** The head's button: to the result on the page; the recorded run is the one to see first. */
  function showFault() {
    const result = resultHeading();
    if (result) focusAtTop(result);
    else showRecorded();
  }

  /** The pool is spent: the recorded run stands in for the player's own on the panel. */
  function showRecorded() {
    if (ours !== null && !isActive(ours)) dispatch({ kind: "clear" });
    const startedBefore = ownRuns.current;
    void recorded.show().then((shown) => {
      // The slip is graded against what is on screen, so a learner who only ever sees the
      // recorded run (4 AI calls a day) still hears how their guess compared. Same hand-off as
      // `send`: it goes with this run and the next starts blank, and not on the projector.
      // Only once the log is in -- a log that never came must not eat the draft. It is graded
      // for the learner to read and nothing else: `useRecordStars`, `useRecordHistory` and the
      // hints all skip a run with a scope, so no star, history row or hint comes of it.
      // The log may land after the player opened a shift of their own: that run is on screen,
      // it took the slip with it, and the recorded handler must not take either back.
      const latest = latestSlip.current;
      if (shown === null || projector || ownRuns.current !== startedBefore || isEmptySlip(latest))
        return;
      setRanSlip({ runId: RECORDED_RUN_ID, slip: latest });
      editSlip(EMPTY_SLIP);
    });
  }

  /**
   * N16: the variant after hint 3 -- the least-met review case of the lesson, run alone on the
   * bench as it stands, paid from the class reserve R.
   */
  function runVariant() {
    if (!hints.target) return;
    if (!canOpen()) return;
    const caseId = pickVariant(level.id, hints.target.key, loadSeen(level.id));
    if (caseId === null) return;
    setSamplesOnly(false);
    void send(body, newKey(), undefined, { variant: caseId });
  }

  /** Following a case puts it under the lamp: a free look toward the next hint (L1 §11). */
  function follow(caseId: string) {
    setFollowed(caseId);
    hints.markLook();
  }

  /** A hint's "Xem …": the case onto the bench, or the toy's slot into view. */
  function point(pointer: Pointer) {
    if (pointer.kind === "case") {
      const target = run?.cases.find((c) => c.n === pointer.n);
      if (target) follow(target.id);
      focusLater("#wb-bench-title");
    } else {
      hints.markLook();
      focusSlot(pointer.slot, pointer.param);
    }
  }

  function focusSlot(type: BlockType, param?: string, phrase?: string | null) {
    setHighlight(type);
    focusLater(slotTargets(env, type, param, phrase));
  }

  const fault: FaultState = locked
    ? "running"
    : run?.score || (sample && sampleVerdict(sample) !== null)
      ? "shown"
      : recorded.loading
        ? "opening"
        : recorded.failed
          ? "failed"
          : "ready";
  const live = masked
    ? ""
    : recorded.failed && run === null
      ? RECORDED_VI.failed
      : liveMessage(run, followedCase?.id ?? null);

  return (
    <>
      {/* Not on the projector: the room guesses before it sees any run. */}
      {stepHost &&
        !projector &&
        createPortal(
          <FirstStep level={level} stars={stars} state={fault} onFault={showFault} />,
          stepHost,
        )}
      {/* An explicit track below lg too: an implicit `auto` one grows to the JSON's longest line. */}
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6 chieu:lg:grid-cols-[minmax(0,1fr)]">
        <BenchSection
          env={env}
          bench={bench}
          graph={graph}
          onChange={edit}
          locked={locked}
          issues={issues}
          highlight={highlight}
          view={benchView}
          benchRun={benchRun}
          preview={previewNodes}
          viz={viz}
          vizCase={previewCase}
          saved={saved}
          tips={tips}
          machineHost={machineHost}
          // Gone once an edit is saved: the two notices would contradict each other.
          discarded={initial.discarded && !saved}
        />
        <aside
          id="wb-aside"
          aria-label="Mở ca và lượt chạy"
          // p-1 inside the scroll box keeps focus outlines (2 px + 2 px offset) unclipped; -m-1
          // keeps the content on the column edges.
          // The scroll margin is RunPanel's open dock at its tallest (four quota lines, and the
          // class code's field) and one chip, so no chip takes focus behind it. Not a padding of
          // the column: the dock's own field answered to that, and each letter typed into it
          // scrolled the column.
          className={`self-start lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] ${classCode.field ? "lg:not-chieu:[&_:not([data-open-dock]_*)]:scroll-mb-88" : "lg:not-chieu:[&_:not([data-open-dock]_*)]:scroll-mb-56"} lg:overflow-y-auto lg:p-1 chieu:lg:static chieu:lg:m-0 chieu:lg:max-h-none chieu:lg:overflow-visible chieu:lg:p-0`}
        >
          <RunPanel
            env={env}
            graph={graph}
            body={body}
            lastBody={lastBody}
            issues={issues}
            summary={summary}
            request={request}
            notes={notes}
            run={run}
            stop={stop}
            followedId={followedCase?.id ?? null}
            backTo={back}
            slip={slip}
            onSlip={editSlip}
            onOpen={openShift}
            onRecorded={showRecorded}
            recordedFailed={recorded.failed}
            quota={quota}
            classCode={classCode.field}
            refusedVariant={variantRefused && hints.target ? runVariant : null}
            samplesOnly={samplesOnly}
            projector={projector}
            masked={masked}
            answered={answered}
            onRetry={() => {
              if (request.state === "failed" && hasCode())
                void send(request.body, request.key, undefined, request.scope);
            }}
            onRestore={() => edit(starter)}
            // Not on the projector: the way back reads the history, which is the pairs' (R3),
            // and it appears the moment a covered run earns a star, before "Mở kết quả" (R4).
            backToPassing={passing === null || projector ? null : () => benchFrom(passing)}
            onFocusSlot={focusSlot}
            onStop={() => {
              if (!run) return;
              const { runId } = run;
              setStopping({ runId, state: "pending" });
              void cancelRun(runId).then((ok) => {
                // Focus is still on "Dừng ca" (the confirm gave it back): press it again.
                if (!ok) setStopping({ runId, state: "failed" });
              });
            }}
            onReconnect={() => {
              dispatch({ kind: "stream", state: "connecting" });
              setAttempt((n) => n + 1);
              focusLater("#wb-running");
            }}
            onRerun={() => {
              if (run && isActive(run)) {
                // A lost stream: drop the run we cannot follow (the editing panel, and any error
                // of the new POST, show again), and free the server's single slot before posting.
                dispatch({ kind: "clear" });
                openShift(cancelRun(run.runId));
              } else {
                openShift();
              }
            }}
            onAbandon={() => {
              if (run) void cancelRun(run.runId);
              dispatch({ kind: "clear" });
              focusLater("#wb-bench-title");
            }}
            onEdit={() => focusLater("#wb-bench-title")}
            onFollow={follow}
          />
        </aside>
        {!projector && !active && <JumpToOpen results={run?.score && !masked ? run.runId : null} />}
      </div>
      {hasNights(level.id) && (
        // A host drawn now, so the link to Mở ca can watch it before the chunk arrives.
        <div data-night-host="">
          <NightBoundary>
            <Suspense fallback={null}>
              <NightBlock
                levelId={level.id}
                levelTitle={level.title}
                graph={graph}
                tray={level.phrase_tray}
                onApplyBench={projector ? undefined : applyToBench}
              />
            </Suspense>
          </NightBoundary>
        </div>
      )}
      {awaitingReveal && (
        <RevealGate onReveal={() => setRevealed({ runId: awaitingReveal, body })} />
      )}
      {sample && !masked && <SampleResult run={sample} samplesOnly={samplesOnly} />}
      {ours && !masked && <VariantResult run={ours} />}
      {run?.score && !masked && (
        <Results
          key={run.runId}
          env={env}
          run={run}
          changed={changed}
          runGraph={runGraph}
          graph={graph}
          backTo={back}
          slip={ranSlip?.runId === run.runId ? ranSlip.slip : null}
          history={history}
          onDebrief={(extras) => {
            // The picks patch the latest history row, which is the player's own last run. A
            // recorded run wrote none, so its debrief must not edit that one.
            if (run.scope === "da_ghi") return;
            recordExtras(level.id, extras);
            setHistory(loadHistory(level.id));
          }}
          onDuplicate={benchFrom}
          onEdit={() => focusLater("#wb-bench-title")}
          onFocusSlot={focusSlot}
          onLook={hints.markLook}
          // The ladder is the pairs' and hidden on the projector (R3): no way down to it there.
          hintsBelow={hints.target !== null && !projector}
        />
      )}
      {hints.target && !masked && (
        <HintLadder
          levelId={level.id}
          target={hints.target}
          book={hints.book}
          gate3={hints.gate3}
          variant={pickVariant(level.id, hints.target.key, loadSeen(level.id))}
          busy={locked}
          onOpen={hints.openNext}
          onPointer={point}
          onVariant={runVariant}
          onPick={hints.pick}
        />
      )}
      <p aria-live="polite" className="sr-only">
        {live}
      </p>
    </>
  );
}
