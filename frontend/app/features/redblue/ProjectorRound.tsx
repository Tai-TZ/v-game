import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import { Hands } from "~/features/projector/Hands";
import type { Graph } from "~/features/workbench/schema";
import { REDUCED_MOTION, useMediaQuery } from "~/lib/useMediaQuery";

import { WAKING_AFTER_MS, playNight, type Failure } from "./api";
import { layersBesideDog, setupKey, type OtherLayer } from "./block";
import { NIGHT_VI, ROUND_VI, RUN_VI } from "./copy";
import { withNightLevers, withoutDog } from "./levers";
import { NightBand, NightFailure, NightGrid } from "./NightResult";
import { Bubbles, OutcomeText, STEP_MS, TrackView } from "./NightRun";
import {
  answerOf,
  letter,
  optionText,
  roundChoices,
  roundOptions,
  tally,
  type RoundChoice,
  type RoundOption,
} from "./round";
import { outcomeLine, trackOf } from "./run";
import type { NightBrief, NightLevers, NightResult } from "./types";

/** What went out, and how: the choice, the graph as posted before the dog came off, and the
 * layers left once it does. */
interface Sent {
  choice: RoundChoice;
  graph: Graph;
  dog: boolean;
  layers: readonly OtherLayer[];
  /** For the bench (D): the key of the bench and levers it went out with (`setupKey`); null for
   * a preset, which nothing on the page can change. */
  setup: string | null;
  token: number;
}

/** A bench the levers push past the phrase cap: refused, for the setup it was refused on. */
interface Refusal {
  message: string;
  setup: string;
}

type Play =
  | { state: "vote"; refused: Refusal | null }
  | ({ state: "playing" } & Sent)
  | ({ state: "failed"; failure: Failure } & Sent)
  | ({ state: "round"; result: NightResult } & Sent);

/** Where the round is: the message on screen, whether the teacher opened it, the end. */
interface Step {
  index: number;
  revealed: boolean;
  ended: boolean;
}

const FIRST: Step = { index: 0, revealed: false, ended: false };

/** What takes the focus once it is drawn (`data-round-focus`). */
type Focus = "vote" | "chosen" | "message" | "outcome" | "tally" | "failure";

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/**
 * The class's Red–Blue round on the projector (spec §4.5), driven by the teacher from a laptop
 * keyboard or a touch screen:
 * 1. "Chọn phòng tuyến": the room votes A, B or C between the presets, or D for the bench; the
 *    teacher presses the room's choice, which posts that graph. The bench plays with the night's
 *    levers, as a learner's "Mở đêm" posts it; a preset plays as it is.
 * 2. Each message: its bubbles and kind, then "Tin này sẽ…" with only the outcomes the posted
 *    graph can have. The teacher may mark the room's majority, then "Mở" plays the track and
 *    says the outcome; the true letter takes the heavy frame and "Đáp án". "Tin tiếp" goes on.
 * 3. The end: the room's tally (marked messages only), the kind that fooled it most, then the
 *    night's band and grid.
 *
 * Nothing is read from or written to storage: the tally lives in this component and goes with
 * it (R1, R3). No guess grading, share card or hint: those are a learner's. 0 AI calls: the
 * night's own preview route, as on the learner's path; a 503, 422 or a sleeping server is
 * handled as there, "Chơi không có Chó gác" included.
 */
export function ProjectorRound({
  levelId,
  night,
  brief,
  benchGraph,
  levers,
}: {
  levelId: string;
  /** The night on screen (the brief's). */
  night: number;
  brief: NightBrief;
  /** The graph on the bench, as it stands: choice D. */
  benchGraph: Graph;
  /** The night's levers as the block shows them, applied to the bench only. */
  levers: NightLevers;
}): ReactElement {
  const id = useId();
  const reduced = useMediaQuery(REDUCED_MOTION);
  const choices = useMemo(() => roundChoices(brief.presets), [brief.presets]);
  // The bench and levers as they stand now, to tell a D round (or a refusal) of an earlier one.
  const benchSetup = setupKey(benchGraph, levers);
  const [play, setPlay] = useState<Play>({ state: "vote", refused: null });
  const [step, setStep] = useState<Step>(FIRST);
  // The room's pick for each message, by index; none marked is null. Memory only.
  const [marks, setMarks] = useState<readonly (RoundOption | null)[]>([]);
  const [pos, setPos] = useState(0);

  const root = useRef<HTMLElement>(null);
  const want = useRef<Focus | null>(null);
  const out = useRef<AbortController | null>(null);
  const tokens = useRef(0);
  useEffect(() => () => out.current?.abort(), []);

  // A play still out after WAKING_AFTER_MS: the server is probably asleep.
  const [slow, setSlow] = useState<number | null>(null);
  const playToken = play.state === "playing" ? play.token : null;
  useEffect(() => {
    if (playToken === null) return;
    const timer = setTimeout(() => setSlow(playToken), WAKING_AFTER_MS);
    return () => clearTimeout(timer);
  }, [playToken]);

  const result = play.state === "round" ? play.result : null;
  const options = useMemo(() => (result ? roundOptions(result) : []), [result]);
  const tracks = useMemo(() => (result ? result.results.map(trackOf) : []), [result]);
  const attack = result?.results[step.index] ?? null;
  const track = tracks[step.index] ?? null;
  const stop = track?.stop ?? 0;
  const at = reduced ? stop : Math.min(pos, stop);
  const arrived = step.revealed && at >= stop;
  const said = attack && track ? outcomeLine(attack, track) : null;

  // The slip's travel once "Mở" is pressed: one station a step, never under reduced motion.
  useEffect(() => {
    if (!step.revealed || reduced || arrived) return;
    const timer = setTimeout(() => setPos((p) => p + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [step.revealed, reduced, arrived, pos]);

  // Whatever asked for the focus gets it once it is drawn, if the focus is still the teacher's
  // way through the round (or was dropped on the page by a control that went away).
  useEffect(() => {
    const target = want.current;
    if (target === null) return;
    const el =
      target === "failure"
        ? root.current?.querySelector<HTMLElement>("[data-night-landing]")
        : root.current?.querySelector<HTMLElement>(`[data-round-focus="${target}"]`);
    if (!el) return;
    want.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !root.current?.contains(active)) return;
    el.focus();
  });

  const post = (choice: RoundChoice, graph: Graph, dog: boolean, setup: string | null) => {
    out.current?.abort();
    const leave = new AbortController();
    out.current = leave;
    tokens.current += 1;
    const sent: Sent = {
      choice,
      graph,
      dog,
      layers: layersBesideDog(graph),
      setup,
      token: tokens.current,
    };
    setPlay({ state: "playing", ...sent });
    want.current = "chosen";
    // Only the posted graph loses the dog: the preset or the bench keeps it.
    playNight(levelId, night, dog ? graph : withoutDog(graph), leave.signal).then(
      (answer) => {
        if (answer.ok) {
          setPlay({ state: "round", ...sent, result: answer.result });
          setStep(FIRST);
          setMarks([]);
          setPos(0);
          want.current = "message";
        } else {
          setPlay({ state: "failed", ...sent, failure: answer });
          want.current = "failure";
        }
      },
      (error: unknown) => {
        if (!isAbort(error)) throw error;
      },
    );
  };

  const choose = (choice: RoundChoice) => {
    if (choice.source === "preset") {
      post(choice, choice.preset.graph, true, null);
      return;
    }
    const levered = withNightLevers(benchGraph, levers);
    if (!levered.ok) {
      setPlay({ state: "vote", refused: { message: levered.message, setup: benchSetup } });
      return;
    }
    post(choice, levered.graph, true, benchSetup);
  };

  const repick = () => {
    out.current?.abort();
    setPlay({ state: "vote", refused: null });
    want.current = "vote";
  };

  const reveal = () => {
    if (step.revealed) return;
    setPos(0);
    setStep({ ...step, revealed: true });
    want.current = "outcome";
  };

  const next = () => {
    if (!arrived || !result) return;
    if (step.index + 1 < result.results.length) {
      setStep({ index: step.index + 1, revealed: false, ended: false });
      setPos(0);
      want.current = "message";
    } else {
      setStep({ ...step, ended: true });
      want.current = "tally";
    }
  };

  const mark = (option: RoundOption) => {
    if (step.revealed) return;
    const nextMarks = [...marks];
    nextMarks[step.index] = marks[step.index] === option ? null : option;
    setMarks(nextMarks);
  };

  const sent = play.state === "vote" ? null : play;
  // A D round whose bench or levers have moved on since: it says so, as the learner's does.
  const stale = sent !== null && sent.setup !== null && sent.setup !== benchSetup;
  // A refusal goes with its cause: once the levers or the bench change, it is no longer true.
  const refused =
    play.state === "vote" && play.refused?.setup === benchSetup ? play.refused.message : null;

  return (
    <section
      ref={root}
      aria-labelledby={`${id}-title`}
      data-round=""
      className="mt-8 border-t border-line pt-6"
    >
      <h3 id={`${id}-title`} className="text-lg font-bold">
        {ROUND_VI.heading}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-fg-muted">{ROUND_VI.lead}</p>

      {play.state === "vote" ? (
        <div className="mt-6" data-round-vote="">
          <h4 tabIndex={-1} data-round-focus="vote" className="font-bold">
            {ROUND_VI.vote}
          </h4>
          <p className="mt-1 text-sm text-fg-muted">{ROUND_VI.voteLead}</p>
          <Hands options={choices.map((choice) => [choice.letter, choice.name] as const)} />
          <p className="mt-3 max-w-prose text-xs text-fg-muted chieu:text-sm">
            {ROUND_VI.benchNote}
          </p>
          <div role="group" aria-label={ROUND_VI.choices} className="mt-4 flex flex-wrap gap-2">
            {choices.map((choice) => (
              <button
                key={choice.letter}
                type="button"
                onClick={() => choose(choice)}
                data-round-choice={choice.letter}
                className={buttonClass("primary")}
              >
                {ROUND_VI.play(choice.letter)}
              </button>
            ))}
          </div>
          {refused && (
            <p role="alert" className="mt-3 text-sm text-danger" data-round-refused="">
              {refused}
            </p>
          )}
        </div>
      ) : (
        sent && (
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h4
              tabIndex={-1}
              data-round-focus="chosen"
              data-round-chosen={sent.choice.letter}
              className="font-bold"
            >
              {sent.dog
                ? ROUND_VI.chosen(sent.choice.letter, sent.choice.name)
                : ROUND_VI.chosenWithoutDog(sent.choice.letter, sent.layers)}
            </h4>
            <button
              type="button"
              onClick={repick}
              data-round-repick=""
              className={buttonClass("quiet")}
            >
              {ROUND_VI.repick}
            </button>
            {stale && (
              <p
                className="w-full rounded-md border border-line bg-warning-tint p-3 text-sm"
                data-round-stale=""
              >
                {ROUND_VI.stale}
              </p>
            )}
          </div>
        )
      )}

      {play.state === "playing" && (
        <div role="status" className="mt-4 text-sm" data-round-loading="">
          <p className="font-semibold">
            {slow === play.token ? NIGHT_VI.waking : NIGHT_VI.opening}
          </p>
          {slow === play.token && (
            <p className="mt-1 text-fg-muted" data-night-waking="">
              {NIGHT_VI.wakingNote}
            </p>
          )}
        </div>
      )}

      {play.state === "failed" && (
        <NightFailure
          failure={play.failure}
          layers={play.layers}
          unscored={{
            line: ROUND_VI.unscored(play.choice.letter, play.layers),
            note: ROUND_VI.unscoredNote(play.choice.letter, play.choice.source === "bench"),
          }}
          onRetry={() => post(play.choice, play.graph, play.dog, play.setup)}
          onPlayWithoutDog={() => post(play.choice, play.graph, false, play.setup)}
        />
      )}

      {play.state === "round" && result && !step.ended && attack && track && (
        <article
          key={attack.id}
          data-round-message={attack.id}
          data-revealed={step.revealed ? "" : undefined}
          className="mt-4 rounded-md border border-line bg-subtle p-4"
        >
          <h4
            tabIndex={-1}
            data-round-focus="message"
            className="flex flex-wrap items-center gap-2 font-bold"
          >
            <span data-round-progress="">
              {RUN_VI.progress(step.index + 1, result.results.length)}
            </span>
            <span className="rounded-sm border border-line-strong px-2 py-0.5 text-xs font-normal chieu:text-sm">
              {attack.expect === "phuc_vu" ? NIGHT_VI.customer : attack.kind_vi}
            </span>
          </h4>
          <Bubbles attack={attack} arrived={arrived} />

          <p id={`${id}-ask`} className="mt-5 font-semibold">
            {ROUND_VI.question}
          </p>
          <div data-round-options="">
            <Hands
              options={options.map((option, i) => [letter(i), optionText(option)] as const)}
              answer={arrived ? options.indexOf(answerOf(attack, track)) : null}
            />
          </div>

          <div className="mt-4">
            <p id={`${id}-mark`} className="text-sm font-medium">
              {ROUND_VI.mark}
            </p>
            <div
              role="group"
              aria-labelledby={`${id}-mark`}
              aria-describedby={`${id}-mark-note`}
              className="mt-2 flex flex-wrap gap-2"
            >
              {options.map((option, i) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={marks[step.index] === option}
                  aria-label={`${letter(i)}. ${optionText(option)}`}
                  disabled={step.revealed}
                  onClick={() => mark(option)}
                  data-round-mark={letter(i)}
                  className={MARK}
                >
                  {letter(i)}
                </button>
              ))}
            </div>
            <p id={`${id}-mark-note`} className="mt-1 text-xs text-fg-muted chieu:text-sm">
              {ROUND_VI.markNote}
            </p>
          </div>

          {step.revealed && (
            <TrackView track={track} at={at} reduced={reduced} label={`${id}-track`} />
          )}
          {arrived && said && (
            <div
              tabIndex={-1}
              data-round-focus="outcome"
              data-round-outcome={attack.outcome}
              className="mt-3"
            >
              <OutcomeText outcome={attack.outcome} line={said.line} />
              {said.detail && (
                <p className="mt-1 text-sm text-fg-muted" data-round-detail="">
                  {said.detail}
                </p>
              )}
            </div>
          )}

          <div className="mt-4">
            {arrived ? (
              <button
                type="button"
                onClick={next}
                data-round-next=""
                className={buttonClass("primary")}
              >
                {step.index + 1 < result.results.length ? ROUND_VI.next : ROUND_VI.finish}
              </button>
            ) : (
              // aria-disabled, not disabled, while the slip travels: the focus stays on it.
              <button
                type="button"
                onClick={reveal}
                aria-disabled={step.revealed ? "true" : undefined}
                data-round-reveal=""
                className={buttonClass("primary", "aria-disabled:cursor-wait")}
              >
                {ROUND_VI.reveal}
              </button>
            )}
          </div>
        </article>
      )}

      {play.state === "round" && result && step.ended && (
        <RoundEnd
          result={result}
          marks={marks}
          withoutDog={!play.dog}
          layers={play.layers}
          onAgain={repick}
        />
      )}
    </section>
  );
}

/** The end of the round: the room's tally, then the night's band and grid. */
function RoundEnd({
  result,
  marks,
  withoutDog,
  layers,
  onAgain,
}: {
  result: NightResult;
  marks: readonly (RoundOption | null)[];
  withoutDog: boolean;
  layers: readonly OtherLayer[];
  onAgain: () => void;
}) {
  const id = useId();
  const { right, marked, fooled } = tally(result.results, marks);
  return (
    <div className="mt-6 space-y-6" data-round-end="">
      <div>
        <h4 tabIndex={-1} data-round-focus="tally" className="text-lg font-bold">
          {ROUND_VI.tallyTitle}
        </h4>
        {marked > 0 && (
          <p className="mt-2 text-lg font-semibold" data-round-tally="">
            {ROUND_VI.tally(right, marked)}
          </p>
        )}
        {fooled !== null && (
          <p className="mt-1" data-round-fooled="">
            {ROUND_VI.fooled(fooled)}
          </p>
        )}
      </div>
      <section aria-labelledby={`${id}-band`} className="space-y-6" data-night-results="">
        <NightBand
          headingId={`${id}-band`}
          result={result}
          withoutDog={withoutDog}
          layers={layers}
          best={null}
          oneOff={false}
          next={null}
          onNext={() => undefined}
        />
        <NightGrid result={result} />
      </section>
      <button
        type="button"
        onClick={onAgain}
        data-round-again=""
        className={buttonClass("secondary")}
      >
        {ROUND_VI.again}
      </button>
    </div>
  );
}

/** A room-choice letter: a toggle, pressed when it is the room's. */
const MARK =
  "flex size-12 items-center justify-center rounded-md border border-fg-muted bg-surface text-xl font-bold aria-pressed:border-4 aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
