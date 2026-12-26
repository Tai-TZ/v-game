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
  type Dispatch,
} from "react";
import { createPortal } from "react-dom";
import * as v from "valibot";

import { PageFrame } from "~/components/PageFrame";
import { RestoreScroll } from "~/components/RestoreScroll";
import { buttonClass } from "~/components/ui/button";
import { LoadError } from "~/components/ui/LoadError";
import { useProjector } from "~/features/projector/projector";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { levelStars, readProgress, recordStars, type Stars } from "~/features/progress/progress";
import { NightBoundary } from "~/features/redblue/NightBoundary";
import { hasNights } from "~/features/redblue/nights";
import { focusAtTop, focusOn } from "~/lib/focus";
import { useHydrated } from "~/lib/useHydrated";

import { cancelRun, eventsUrl, newKey, postRun, previewRetrieval, type BenchPageData } from "./api";
import { benchFromGraph, graphFromBench, sameJson, type Bench, type Env } from "./bench";
import { BenchSection, slotTargets } from "./BenchView";
import { caseTally } from "./caseCounts";
import { Brief } from "./Brief";
import { ComingSoon } from "./ComingSoon";
import { BACK_TO_LEVELS, FIRST_TOUCH_VI, liveMessage, PROJECTOR_VI, RECORDED_VI } from "./copy";
import { FirstStep, FirstStepPlace, type FaultState } from "./FirstStep";
import { EMPTY_SLIP, isEmptySlip, predictionsOf, type Slip } from "./guess";
import { hasIndex, previewableCase, shouldPreview } from "./preview";
import { parseRecorded, recordedUrl, RECORDED_RUN_ID, replayRecorded } from "./recorded";
import { parseViz, vizUrl, type VizData } from "./vizData";
import { lastPassing } from "./runHistory";
import { Results } from "./Results";
import { SampleResult } from "./SampleResult";
import {
  cappedRun,
  frameAction,
  isActive,
  runReducer,
  sampleVerdict,
  type BenchRun,
  type RunAction,
  type RunView,
} from "./run";
import { RunPanel, type RequestState, type StopState, type Summary } from "./RunPanel";
import type { Fact } from "./schema";
import {
  EVENT_TYPES,
  GraphSchema,
  type BlockType,
  type Graph,
  type Issue,
  type PublicLevel,
} from "./schema";
import {
  loadHistory,
  recordExtras,
  loadSaved,
  loadSlip,
  recordRun,
  save,
  saveSlip,
  type RunMark,
} from "./storage";
import { HintLadder, useHints } from "./HintLadder";
import { firstTouches, firstTouchTypes, type Pointer } from "./hints";
import { useQuota } from "./useQuota";
import { VariantResult } from "./VariantResult";
import { loadSeen, markSeen, pickVariant } from "./variants";
import { errorsOf, validateGraph } from "./validate";

const levelsUrl = (zoneId: string | null) => (zoneId ? `/play/${zoneId}` : "/play");

/** Đêm Đỏ–Xanh: its own chunk, fetched only on a level that has nights. */
const NightBlock = lazy(() => import("~/features/redblue/NightBlock"));

/** `/play/:zoneId/:levelId`: the workbench, or the not-found / error state (§8.7). */
export function LevelPage({ data, onRetry }: { data: BenchPageData; onRetry: () => void }) {
  const back = levelsUrl(data.zoneId);
  switch (data.kind) {
    case "ready":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS} width="6xl">
          <WorkbenchPage
            key={data.env.level.id}
            env={data.env}
            starter={data.starter}
            back={back}
          />
        </PageFrame>
      );
    case "coming-soon":
      return <ComingSoon back={back} level={data.level} />;
    case "not-found":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS}>
          <h1 className="vg-page-title">Không tìm thấy màn này</h1>
          <p className="mt-3 text-fg-muted">Đường dẫn không khớp màn nào của khu.</p>
          <ProjectorLink to={back} className={buttonClass("primary", "mt-8")}>
            {BACK_TO_LEVELS}
          </ProjectorLink>
        </PageFrame>
      );
    case "error":
      return (
        <PageFrame back={back} backLabel={BACK_TO_LEVELS}>
          <LoadError
            title="Chưa tải được màn này."
            onRetry={onRetry}
            back={
              <ProjectorLink to={back} className={buttonClass("trailing")}>
                {BACK_TO_LEVELS}
              </ProjectorLink>
            }
          />
        </PageFrame>
      );
  }
}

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

/** Opens the run's event stream; the browser reconnects with Last-Event-ID on its own (§6.2). */
function useRunStream(runId: string | null, attempt: number, dispatch: Dispatch<RunAction>) {
  useEffect(() => {
    if (!runId) return;
    const source = new EventSource(eventsUrl(runId));
    let warned = false;
    for (const type of EVENT_TYPES) {
      source.addEventListener(type, (message: MessageEvent<string>) => {
        const action = frameAction(type, message.data, Number(message.lastEventId));
        if (action?.event.type !== type) {
          if (!warned) console.warn(`Sự kiện ${type} không đúng định dạng.`);
          warned = true;
        }
        if (!action) return;
        dispatch(action);
        const { type: kind } = action.event;
        if (kind === "run.finished" || kind === "run.failed") source.close();
      });
    }
    source.onopen = () => dispatch({ kind: "stream", state: "live" });
    source.onerror = () =>
      dispatch({
        kind: "stream",
        state: source.readyState === EventSource.CLOSED ? "lost" : "reconnecting",
      });
    return () => source.close();
  }, [runId, attempt, dispatch]);
}

/**
 * Leaving mid-run cancels it (§2.2): the server allows one run at a time, so an abandoned run
 * would burn AI calls nobody watches and answer 429 to everyone, the player included. Returns
 * `left`, true once the page is gone, so a POST that answers after that cancels its own run.
 */
function useCancelOnLeave(run: RunView | null) {
  const active = useRef<string | null>(null);
  const left = useRef(false);
  useEffect(() => {
    active.current = run && isActive(run) ? run.runId : null;
  }, [run]);
  useEffect(() => {
    left.current = false;
    const cancel = () => {
      const runId = active.current;
      if (!runId) return;
      active.current = null;
      void cancelRun(runId, { keepalive: true });
    };
    window.addEventListener("pagehide", cancel);
    return () => {
      left.current = true;
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, []);
  return left;
}

/** The heading of the result on the page: of the whole shift, or of the samples alone. */
const resultHeading = () =>
  document.getElementById("wb-results") ?? document.getElementById("wb-sample");

/** Moves focus once the target has rendered (headings use tabIndex -1); first match wins. */
function useFocusLater() {
  const [request, setRequest] = useState<{ selectors: readonly string[]; n: number } | null>(null);
  useEffect(() => {
    if (!request) return;
    for (const selector of request.selectors) {
      const target = document.querySelector<HTMLElement>(selector);
      if (target) {
        focusOn(target);
        return;
      }
    }
  }, [request]);
  return (selectors: string | readonly string[]) =>
    setRequest((last) => ({
      selectors: typeof selectors === "string" ? [selectors] : selectors,
      n: (last?.n ?? 0) + 1,
    }));
}

/**
 * The best stars of the level: what this browser had saved, or more once a scored run on screen
 * earns more. Any star puts the level's world flag up (cờ thế giới, scenario §3). A recorded or
 * sample run never raises it -- the same rule as `useRecordStars`, for the same reason.
 *
 * `remembered` false (projector mode): only this visit's runs count. A star this browser kept
 * from before -- the teacher's rehearsal, or a pair's laptop put up -- would stamp the scene
 * fixed before the room has guessed anything (R4), and it is that browser's progress (R8).
 */
export function useBestStars(level: PublicLevel, run: RunView | null, remembered = true): number {
  // Read once: the workbench renders on the client only, and a star earned now comes in below.
  const [saved] = useState(() => levelStars(readProgress(), level.zone, level.id));
  const earned = run?.score && run.scope === undefined && !cappedRun(run) ? run.score.stars : 0;
  // Kept past the run that earned them: the next one starts with none.
  const [best, setBest] = useState(earned);
  if (earned > best) setBest(earned);
  return Math.max(remembered ? saved : 0, best, earned);
}

/**
 * Saves each scored run's stars for the campus (N9, campus-scene v0.3 §13.5), once per run.
 * Best effort: a blocked storage or a bad id must never cost the player the results on screen.
 */
export function useRecordStars(level: PublicLevel, run: RunView | null) {
  // §3.3: a run the server's daily cap cut short "không tính là một lần thử sao … không ghi đè
  // kết quả sao". It is still graded and still on screen; it is just not a result.
  //
  // A scope at all means the run is not the player's attempt: a sample run earns no stars, and
  // a replayed log (N4) carries the real `run.scored` of whoever recorded it.
  const scoredRun = run?.score && run.scope === undefined && !cappedRun(run) ? run.runId : null;
  const stars = run?.score?.stars;
  useEffect(() => {
    if (!scoredRun || stars === undefined) return;
    try {
      recordStars(level.zone, level.id, stars as Stars); // validates; throws on a bad entry
    } catch (error) {
      console.warn("Không lưu được số sao của màn.", error);
    }
  }, [scoredRun, stars, level.zone, level.id]);
}

/**
 * Keeps a summary of each scored run of this level (N3), once per run.
 *
 * Scored runs only. A sample run earns no stars and grades three cases instead of ten, so
 * mixing the two would put rows of different widths in one regression strip and make "the last
 * passing configuration" mean two things.
 *
 * Only the verdicts go in -- never a fact or a gold reveal. Those reach the client per case
 * role, and a copy in localStorage would outlive the gate the server and the results screen
 * both apply.
 *
 * `ranBody` is the graph that was POSTED, not the bench as it stands. Only the run id decides
 * when to write, so a caller that hands over a changing body still gets one entry per run
 * instead of one per knob turn.
 */
/** The slip's confident calls, graded against this run, as the history keeps them. */
function betsOf(slip: Slip | null, run: RunView): { bets?: RunMark["bets"] } {
  const bets = (slip ? predictionsOf(slip, run) : []).flatMap((p) =>
    p.confidence ? [{ confidence: p.confidence, right: p.right }] : [],
  );
  return bets.length > 0 ? { bets } : {};
}

export function useRecordHistory(
  levelId: string,
  run: RunView | null,
  ranBody: string | null,
  onWritten?: (runs: RunMark[]) => void,
  /** The slip this run was guessed with, if any: its bets are kept for the calibration view. */
  slip: Slip | null = null,
) {
  // Same rule as the stars, and for the strip there is a second reason: a truncated run has
  // fewer rows than the others, so it would not be comparable with them.
  const scoredRun = run?.score && run.scope === undefined && !cappedRun(run) ? run.runId : null;
  // The run id of the entry already written. Stating the invariant this way keeps the dep list
  // complete -- a fresh `cases` object or an edited body re-runs the effect, and the guard, not
  // a hand-trimmed dep list, is what stops a second entry for one run.
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (scoredRun === null || scoredRun === written.current) return;
    // The score check narrows the type -- a non-null `scoredRun` already means there is one.
    // A missing body is the real condition: nobody knows which graph ran.
    if (!run?.score || ranBody === null) return;
    written.current = scoredRun;
    recordRun(levelId, {
      body: ranBody,
      at: Date.now(),
      stars: run.score.stars as Stars,
      tokens: run.score.tokens,
      budget: run.score.budget,
      // Graded cases only. An ungraded one has no verdict, and `?? false` would write it
      // into the strip as the player's failure -- a result the run never reached.
      cases: run.cases.flatMap((c) =>
        c.graded ? [{ n: c.n, role: c.role, passed: c.graded.passed }] : [],
      ),
      ...betsOf(slip, run),
    });
    // The store is write-only otherwise: the strip needs the list it just joined.
    onWritten?.(loadHistory(levelId));
    // `onWritten` is in the deps, which is honest: a fresh closure re-runs the effect, and the
    // guard above -- not a trimmed dep list -- is what keeps it to one entry per run.
  }, [scoredRun, run, ranBody, levelId, onWritten, slip]);
}

/**
 * N2: Mở ca is one two-step run. The cheap sample run goes first; clearing its gate starts the
 * star run, once, on `ranBody` -- the graph that actually cleared it, not the bench as it
 * stands. A knob turned while the samples were running must not ride into the star run, and the
 * server only prices the second step at 7 calls when the two graphs are identical (§3.1).
 *
 * `samplesOnly`: the day's pool covered the samples and not the shift (roadmap-v0.4 §5.1), so the
 * button said "Thử 3 câu mẫu" and the samples are all the player asked for.
 */
export function useStarRunAfterSample(
  run: RunView | null,
  ranBody: string | null,
  start: (body: string) => void,
  samplesOnly = false,
) {
  const chained = useRef<string | null>(null);
  useEffect(() => {
    if (run === null || ranBody === null || samplesOnly) return;
    if (sampleVerdict(run) !== "passed" || chained.current === run.runId) return;
    chained.current = run.runId;
    start(ranBody);
  }, [run, ranBody, start, samplesOnly]);
}

/**
 * N2: the sample run that most recently finished, kept past the star run it opened.
 *
 * Its summary promises "run chấm sao đang chạy tiếp"; dropping it the moment that run starts
 * would make the sentence something nobody can read. A fresh Mở ca (run back to null) forgets
 * it, so one shift never shows the previous shift's samples.
 */
export function useLastSample(run: RunView | null): RunView | null {
  // Three stages, and the middle one is what a plain "remember the last sample" misses: a
  // second Mở ca resets the run rather than clearing it, so while its samples are running the
  // previous shift's "Cả 3 câu mẫu đạt" would still be sitting on screen.
  const stage = run === null ? "gone" : sampleVerdict(run) !== null ? "done" : run.scope;
  const [sample, setSample] = useState<RunView | null>(null);
  const [at, setAt] = useState<string | null>(null);
  // Adjusted during render, not in an effect: this is state derived from a change in the run,
  // not a system being synchronised, and an effect would commit the stale value for a frame
  // first. React re-runs the component before painting, so nobody sees the in-between.
  const key = `${run?.runId ?? ""}:${stage ?? "sao"}`;
  if (at !== key) {
    setAt(key);
    if (stage === "done") setSample(run);
    else if (stage !== undefined) setSample(null); // "gone", or a sample run still going
  }
  return sample;
}

/**
 * N22: the level's static visualisation data (N21), loaded unprompted.
 *
 * It is the free deterministic preview, so by the time the player drags the blade the strip has
 * to be able to redraw without asking anyone. Null leaves the level playable without it.
 */
export function useStaticViz(level: PublicLevel): VizData | null {
  const [data, setData] = useState<VizData | null>(null);
  useEffect(() => {
    // An AbortController rather than an "is it still mounted" flag: leaving the level should
    // drop the request, not just its answer.
    const stop = new AbortController();
    void (async () => {
      try {
        const response = await fetch(vizUrl(level.id), {
          headers: { Accept: "application/json" },
          signal: stop.signal,
        });
        setData(parseViz(level.id, level.version, await response.json()));
      } catch {
        /* gone, offline, or not JSON: the level plays without the strip */
      }
    })();
    return () => {
      stop.abort();
    };
  }, [level.id, level.version]);
  return data;
}

/** The level's recorded run off the site's files; null when it is missing, stale or another's. */
async function loadRecorded({ id, version }: PublicLevel): Promise<RunView | null> {
  let raw: unknown;
  try {
    // No status check: `parseRecorded` is the one gate, and an error page is not a log --
    // it either fails to parse as JSON here or fails the contract there.
    raw = await (await fetch(recordedUrl(id), { headers: { Accept: "application/json" } })).json();
  } catch {
    return null;
  }
  const log = parseRecorded(id, version, raw);
  return (log && replayRecorded(log)) ?? null;
}

/**
 * N4: the level's recorded run, fetched the first time the player asks for it.
 *
 * It comes off a static file rather than the API on purpose: it is what covers the minute a
 * sleeping Render takes to wake (X9), so it must not need the API to be awake. A log that is
 * missing, stale or some other level's leaves `run` null -- the level is still playable, it
 * just opens without the replay, and the next press asks again.
 */
export function useRecordedRun(level: PublicLevel) {
  const [run, setRun] = useState<RunView | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const asked = useRef(false);
  /** The run once it is in, so a second press can say "it is here" without a second fetch. */
  const shown = useRef<RunView | null>(null);
  /** The recorded run, or null when it could not be had. */
  const show = useCallback(async (): Promise<RunView | null> => {
    if (asked.current) return shown.current;
    asked.current = true;
    setLoading(true);
    setFailed(false); // so a second failure is said again, not only the first
    const replayed = await loadRecorded(level);
    asked.current = replayed !== null;
    shown.current = replayed;
    setLoading(false);
    setFailed(replayed === null);
    setRun(replayed);
    return replayed;
  }, [level]);
  return { run, failed, loading, show };
}

/** The graph of the run on show; ours, so it parses, but checked like any other JSON. */
function parseGraph(body: string | null): Graph | null {
  if (body === null) return null;
  const parsed = v.safeParse(GraphSchema, JSON.parse(body));
  return parsed.success ? parsed.output : null;
}

/** A range drag fires per step; one picture per settled knob is the point. */
const PREVIEW_DEBOUNCE_MS = 250;

/**
 * The retrieval preview behind the dome (vom-sao-v0.1 §4 phase 2). Debounced, because a range
 * input fires on every step of a drag and the point is one picture per settled knob, not sixty.
 * A failed preview is simply no preview: the bench never waits on it and never reports it.
 */
export function usePreview(
  levelId: string,
  caseId: string | null,
  body: string,
  wanted: boolean,
): Readonly<Record<string, Extract<Fact, { kind: "retrieved" }>>> | null {
  // Stored with the bench and case it describes, so a result can never outlive them. Held as
  // free-floating state, it went on being drawn after the knob moved: the dome kept the old
  // pull and printed its cosines beside a slot already reading the new value -- a quarter of a
  // second on a warm API, and the 33 s of a cold Render free instance.
  const [got, setGot] = useState<{
    key: string;
    nodes: Readonly<Record<string, Extract<Fact, { kind: "retrieved" }>>>;
  } | null>(null);
  const key = `${caseId ?? ""} ${body}`;
  useEffect(() => {
    if (!wanted || !caseId) return;
    let live = true;
    const drop = new AbortController();
    const timer = setTimeout(() => {
      void previewRetrieval(levelId, caseId, body, drop.signal).then((result) => {
        // Only a success is stored, and only under its own key. A failure needs no clearing --
        // the key already withholds another bench's picture -- and clearing would throw away a
        // result the player gets back the moment they undo the knob.
        if (live && result.ok) setGot({ key, nodes: result.nodes });
      });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      drop.abort(); // a request already sent is work the instance can stop doing
    };
  }, [levelId, caseId, body, wanted, key]);
  // Derived, not cleared in the effect: setting state synchronously there cascades renders,
  // and a preview nobody wants -- or one for a bench that has moved on -- is not returned.
  return wanted && got?.key === key ? got.nodes : null;
}

/**
 * R4: a covered run the teacher can open. A finished run, and a failed one with anything graded:
 * a run scored and then failed (a report error, a stop) keeps its stars (run.ts), and without a
 * way in its rows said "Đã chấm" and its results stayed hidden for good. A run that failed
 * before grading anything has nothing to open; its failure shows as it is.
 */
export const revealable = (run: RunView) =>
  run.phase === "finished" ||
  (run.phase === "failed" &&
    (run.score !== undefined || run.cases.some((c) => c.graded !== undefined)));

/**
 * Lesson plan R4: the covered outcome and the one control that uncovers it. It takes focus when
 * the run ends, so the teacher's Space or Enter opens it without reaching for the mouse.
 */
function RevealGate({ onReveal }: { onReveal: () => void }) {
  return (
    <section aria-labelledby="wb-reveal-title" className="mt-12 border-t border-line pt-8">
      <h2 id="wb-reveal-title" className="sr-only">
        {PROJECTOR_VI.reveal}
      </h2>
      <p className="max-w-prose text-fg-muted">{PROJECTOR_VI.revealNote}</p>
      <button
        id="wb-reveal"
        type="button"
        onClick={onReveal}
        className={buttonClass("primary", "mt-4")}
      >
        {PROJECTOR_VI.reveal}
      </button>
    </section>
  );
}

/**
 * The player's latest run that is not a variant run: the attempt the hint ladder follows.
 * `variantId` names the variant run as soon as its POST answers -- before `run.started` brings
 * its scope, the reset run looks like any other.
 */
export function useLastAttempt(
  run: RunView | null,
  variantId: string | null = null,
): RunView | null {
  const [attempt, setAttempt] = useState<RunView | null>(null);
  const isVariant = run?.scope === "bien_the" || run?.runId === variantId;
  // Adjusted during render, as in useLastSample: derived from a change in the run.
  if (!isVariant && attempt !== run) setAttempt(run);
  return isVariant ? attempt : run;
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
  // A variant run is the self-fix after hint 3: the ladder stays on the attempt it came from.
  const [variantId, setVariantId] = useState<string | null>(null);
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

  // Focus follows the run (§9): the stars, a failure, a lost stream. Each target replaces the
  // panel that held focus, which would otherwise drop it to <body>.
  const scoredRun = run?.score ? run.runId : null;
  useEffect(() => {
    if (scoredRun) focusAtTop(document.getElementById("wb-results"));
  }, [scoredRun]);
  // A sample run earns no stars, so it never reaches the line above -- and the run panel that
  // held focus unmounts the moment it ends. Its own summary takes the focus instead (N2), but
  // only when the shift stops there: a sample that cleared the gate hands straight over to the
  // star run, whose own start moves focus again, and two moves in a frame is just churn.
  const stopped = sample !== null && sampleVerdict(sample) !== "passed" ? sample.runId : null;
  useEffect(() => {
    if (stopped) focusAtTop(document.getElementById("wb-sample"));
  }, [stopped]);
  const variantDone = ours?.scope === "bien_the" && ours.phase === "finished" ? ours.runId : null;
  useEffect(() => {
    if (variantDone) focusAtTop(document.getElementById("wb-variant"));
  }, [variantDone]);
  const failedRun = run?.phase === "failed" ? run.runId : null;
  useEffect(() => {
    if (failedRun) focusOn(document.getElementById("wb-run-failed"));
  }, [failedRun]);
  const lost = run?.stream === "lost";
  useEffect(() => {
    if (lost) focusOn(document.getElementById("wb-lost"));
  }, [lost]);
  // Below lg the bench sits above the aside, and the run's steps fill it. With the bench still
  // on screen the scroll anchor is in it, so the focused "Đang chạy ca" slides off the bottom
  // about a second after it took focus. Once the run starts, put the heading at the top: the
  // bench is then above the screen and scroll anchoring holds the aside still. From lg the
  // aside is its own sticky column.
  const startedRun = run && run.cases.length > 0 ? run.runId : null;
  useEffect(() => {
    const heading = document.getElementById("wb-running");
    if (!startedRun || !heading || document.activeElement !== heading) return;
    if (!window.matchMedia("(min-width: 64rem)").matches)
      heading.scrollIntoView({ block: "start" });
  }, [startedRun]);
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
  async function send(
    sendBody: string,
    key: string,
    before?: Promise<unknown>,
    scope?: "mau" | { variant: string },
  ) {
    // A function, not `left.current`: TS would narrow it to false across the awaits.
    const gone = () => left.current;
    setRequest({ state: "sending", key, body: sendBody });
    await before;
    if (gone()) return;
    const result = await postRun(level.id, sendBody, key, scope);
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
      } else {
        setRequest({ state: "failed", error: result.error, key, body: sendBody });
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
    setVariantId(typeof scope === "object" ? result.runId : null);
    setFollowed(null);
    setAttempt(0);
    dispatch({ kind: "reset", runId: result.runId });
    ownRuns.current += 1;
    setRequest({ state: "idle" });
    focusLater("#wb-running");
  }

  function openShift(before?: Promise<unknown>) {
    if (errorsOf(issues).length > 0) {
      if (!serverIssues) setSummary({ kind: "client" });
      focusLater("#wb-issues");
      return;
    }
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
   * bench as it stands, paid from the class reserve R. Marked met as it goes out, so the next
   * variant of the same lesson is another case.
   */
  function runVariant() {
    if (!hints.target) return;
    if (errorsOf(issues).length > 0) {
      if (!serverIssues) setSummary({ kind: "client" });
      focusLater("#wb-issues");
      return;
    }
    const caseId = pickVariant(level.id, hints.target.key, loadSeen(level.id));
    if (caseId === null) return;
    markSeen(level.id, caseId);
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
  const awaitingReveal = masked && revealable(run) ? run.runId : null;
  useEffect(() => {
    if (awaitingReveal) focusOn(document.getElementById("wb-reveal"));
  }, [awaitingReveal]);
  useEffect(() => {
    if (revealed) focusAtTop(resultHeading());
  }, [revealed]);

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
          // The scroll padding is RunPanel's open dock at its tallest (four quota lines) and one
          // chip, so no chip takes focus behind it.
          className="self-start lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] lg:scroll-pb-56 lg:overflow-y-auto lg:p-1 chieu:lg:static chieu:lg:m-0 chieu:lg:max-h-none chieu:lg:overflow-visible chieu:lg:p-0"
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
            samplesOnly={samplesOnly}
            projector={projector}
            masked={masked}
            answered={answered}
            onRetry={() => {
              if (request.state === "failed") void send(request.body, request.key);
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

/**
 * Plan v0.7 3.1, phones: below lg the aside comes after the whole bench, and Mở ca sat about
 * 3.000 px down. A link pinned to the foot of the screen takes the hand there and gets out of
 * the way once the aside is in view, and while the results or the night block are: pinned over
 * them it covers text (and "Mở đêm"), and the way to Mở ca is not what the reader is after. It moves focus to the button; it never
 * runs a shift itself, so the quota's own label and checks stay the only way in.
 *
 * `results`: the id of the run whose results are drawn, so the watch follows them in and out.
 */
function JumpToOpen({ results }: { results: string | null }) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const found: (Element | null)[] = [
      document.getElementById("wb-aside"),
      results === null ? null : (document.getElementById("wb-results")?.closest("section") ?? null),
      document.querySelector("[data-night-host]"),
    ];
    const watched = found.filter((el) => el !== null);
    if (watched.length === 0 || typeof IntersectionObserver === "undefined") return;
    // The entries only name what changed, so what is in view is kept between callbacks.
    const seen = new Set<Element>();
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) seen.add(entry.target);
        else seen.delete(entry.target);
      }
      setInView(seen.size > 0);
    });
    for (const el of watched) watch.observe(el);
    return () => {
      watch.disconnect();
      setInView(false);
    };
  }, [results]);
  if (inView) return null;
  return (
    <a
      href="#wb-open-title"
      data-jump-open=""
      onClick={(event) => {
        const button = document.getElementById("wb-open-button");
        if (!button) return;
        event.preventDefault();
        button.scrollIntoView({ block: "center" });
        button.focus({ preventScroll: true });
      }}
      className={buttonClass("primary", "fixed right-4 bottom-4 z-20 lg:hidden")}
    >
      Tới Mở ca
    </a>
  );
}
