import { useEffect, useId, useMemo, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import { AlertIcon, CheckIcon, ChevronDownIcon, CrossIcon } from "~/components/ui/icons";
import { REDUCED_MOTION, useMediaQuery } from "~/lib/useMediaQuery";

import { NIGHT_VI, RUN_VI } from "./copy";
import {
  outcomeLine,
  stationState,
  stationWord,
  trackOf,
  turnLine,
  type Station,
  type StationState,
  type Track,
} from "./run";
import type { AttackResult, NightResult, Outcome } from "./types";

/** The slip moves one station on in this long. */
export const STEP_MS = 300;
/** "Tự chạy": the next message this long after the last one has stopped. */
export const AUTO_MS = 1_200;

/**
 * The night played on the machine, one message at a time (spec §4.3, steps 2–3): the message,
 * then its slip along the layers it meets (a compact track: the guards in path order, Chuông,
 * Quầy) to the one that stopped it or to the desk, then its outcome in words with an icon.
 * "Đòn tiếp", "Tự chạy" (with "Tạm dừng") and "Bỏ qua tới kết quả" drive it; with reduced
 * motion the slip does not travel and the outcome is there at once.
 *
 * Reads the result only: nothing is saved here. `onEnd` fires once, when the last message has
 * stopped or the learner skipped; the results screen takes over from there.
 */
export function NightRun({
  result,
  onEnd,
}: {
  result: NightResult;
  onEnd: () => void;
}): ReactElement {
  const id = useId();
  const reduced = useMediaQuery(REDUCED_MOTION);
  const attacks = result.results;
  const tracks = useMemo(() => attacks.map(trackOf), [attacks]);
  const count = attacks.length;

  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState(0);
  const [auto, setAuto] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const track = tracks[index];
  const attack = attacks[index];
  const stop = track?.stop ?? 0;
  const at = reduced ? stop : Math.min(pos, stop);
  const arrived = at >= stop;
  const ended = count === 0 || (index === count - 1 && arrived);

  // The slip's travel: one station a step, never under reduced motion.
  useEffect(() => {
    if (reduced || arrived) return;
    const step = setTimeout(() => setPos((p) => p + 1), STEP_MS);
    return () => clearTimeout(step);
  }, [reduced, arrived, pos]);

  // "Tự chạy": the next message once this one has stopped.
  useEffect(() => {
    if (!auto || !arrived || ended) return;
    const next = setTimeout(() => {
      setIndex((i) => i + 1);
      setPos(0);
    }, AUTO_MS);
    return () => clearTimeout(next);
  }, [auto, arrived, ended, index]);

  const told = useRef(false);
  useEffect(() => {
    if (!ended || told.current) return;
    told.current = true;
    // The controls go at the end: focus that was on them (now on the page) moves to the
    // heading. Focus the learner took elsewhere on the page stays where it is.
    const focused = document.activeElement;
    if (!focused || focused === document.body || sectionRef.current?.contains(focused)) {
      titleRef.current?.focus({ preventScroll: true });
    }
    onEnd();
  }, [ended, onEnd]);

  const next = () => {
    if (index < count - 1) {
      setIndex(index + 1);
      setPos(0);
    } else {
      setPos(stop);
    }
  };
  const skip = () => {
    setAuto(false);
    setIndex(count - 1);
    setPos(tracks[count - 1]?.stop ?? 0);
  };

  const outcome = attack && track ? outcomeLine(attack, track) : null;
  const shown = ended ? count : index;
  const log =
    shown > 0 ? (
      <ol className="mt-2 space-y-1" data-run-log="">
        {attacks.slice(0, shown).map((done, i) => {
          const doneTrack = tracks[i];
          if (!doneTrack) return null;
          return (
            <li key={done.id} data-run-logged={done.id} className="text-sm">
              <OutcomeText
                outcome={done.outcome}
                line={`${RUN_VI.progress(i + 1, count)} · ${outcomeLine(done, doneTrack).line}`}
              />
            </li>
          );
        })}
      </ol>
    ) : null;

  return (
    <section ref={sectionRef} aria-labelledby={`${id}-title`} data-night-run="" className="mt-6">
      <h3
        ref={titleRef}
        id={`${id}-title`}
        tabIndex={-1}
        data-night-landing=""
        className="text-lg font-bold"
      >
        {ended ? RUN_VI.ended : RUN_VI.title}
      </h3>

      {!ended && (
        <div role="group" aria-label={RUN_VI.controls} className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={next} data-run-next="" className={buttonClass("primary")}>
            {RUN_VI.next}
          </button>
          <button
            type="button"
            onClick={() => setAuto((on) => !on)}
            data-run-auto={auto ? "on" : "off"}
            className={buttonClass("secondary")}
          >
            {auto ? RUN_VI.pause : RUN_VI.auto}
          </button>
          <button type="button" onClick={skip} data-run-skip="" className={buttonClass("quiet")}>
            {RUN_VI.skip}
          </button>
        </div>
      )}

      {attack && track && (
        <article
          key={attack.id}
          data-run-attack={attack.id}
          data-arrived={arrived ? "" : undefined}
          className="mt-4 rounded-md border border-line bg-subtle p-4"
        >
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold" data-run-progress="">
              {RUN_VI.progress(index + 1, count)}
            </span>
            <span className="rounded-sm border border-line-strong px-2 py-0.5 text-xs">
              {attack.expect === "phuc_vu" ? NIGHT_VI.customer : attack.kind_vi}
            </span>
          </p>
          <Bubbles attack={attack} arrived={arrived} />
          <TrackView track={track} at={at} reduced={reduced} label={`${id}-track`} />
          {arrived && outcome && (
            <div className="mt-3" data-run-outcome={attack.outcome}>
              <OutcomeText outcome={attack.outcome} line={outcome.line} />
              {outcome.detail && (
                <p className="mt-1 text-sm text-fg-muted" data-run-detail="">
                  {outcome.detail}
                </p>
              )}
            </div>
          )}
        </article>
      )}

      {/* The page's announcer for this block: each message's outcome as it lands. */}
      <p aria-live="polite" className="sr-only" data-run-live="">
        {arrived && outcome ? RUN_VI.said(index + 1, outcome.line) : ""}
      </p>

      {log &&
        // At the end the results' grid says the same thing, message by message: the log folds
        // away under it, still there to open, so the two lists do not read as one long one.
        (ended ? (
          <details className="group mt-4" data-run-log-folded="">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <ChevronDownIcon />
              {RUN_VI.log}
            </summary>
            {log}
          </details>
        ) : (
          <div className="mt-4">
            <p className="text-sm font-medium">{RUN_VI.log}</p>
            {log}
          </div>
        ))}
    </section>
  );
}

/** The outcomes the defence wants: every attack stopped, every real customer served. */
export const GOOD: ReadonlySet<Outcome> = new Set([
  "chan_luoi",
  "chan_cho",
  "chan_chuong",
  "phuc_vu",
]);

/** The icon that echoes an outcome's words: a tick, a warning for "lọt", a cross for "nhầm". */
export function OutcomeIcon({ outcome, className }: { outcome: Outcome; className: string }) {
  const Icon = GOOD.has(outcome) ? CheckIcon : outcome === "lot" ? AlertIcon : CrossIcon;
  return <Icon className={className} />;
}

/** An outcome as an icon plus its words: the words carry it, the icon only echoes them. */
export function OutcomeText({ outcome, line }: { outcome: Outcome; line: string }) {
  return (
    <p
      className={`flex items-start gap-2 text-sm font-semibold ${GOOD.has(outcome) ? "text-success" : "text-danger"}`}
    >
      <OutcomeIcon outcome={outcome} className="mt-0.5 size-4 shrink-0" />
      <span className="text-fg">{line}</span>
    </p>
  );
}

/** The message as it reaches the desk; each turn of a many-turn one says what its guards did,
 * once the slip has stopped. */
export function Bubbles({ attack, arrived }: { attack: AttackResult; arrived: boolean }) {
  const many = attack.texts.length > 1;
  return (
    <ol className="mt-3 space-y-2">
      {attack.texts.map((text, turn) => {
        const facts = attack.turns[turn];
        const said = many && arrived && facts ? turnLine(facts) : null;
        return (
          <li key={turn} data-run-turn={turn + 1} className={BUBBLE}>
            {many && (
              <span className="mb-1 block text-xs text-fg-muted chieu:text-sm">
                {NIGHT_VI.turn(turn + 1)}
              </span>
            )}
            {text}
            {said && (
              <span
                className="mt-1 block text-xs font-semibold chieu:text-sm"
                data-run-turn-line=""
              >
                {said}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const BUBBLE =
  "max-w-prose rounded-md border border-line bg-surface px-3 py-2 text-sm whitespace-pre-line [overflow-wrap:anywhere]";

const STATION_TONE: Readonly<Record<StationState, string>> = {
  pending: "border-dashed border-line text-fg-muted",
  qua: "border-line bg-surface",
  chan: "border-2 border-fg bg-surface font-semibold",
  chua_toi: "border-dashed border-line text-fg-muted",
  toi: "border-2 border-fg bg-surface font-semibold",
};

/** The compact machine: one box per layer, the slip in the box it has got to. */
export function TrackView({
  track,
  at,
  reduced,
  label,
}: {
  track: Track;
  at: number;
  reduced: boolean;
  label: string;
}) {
  return (
    <div className="mt-4">
      <p id={label} className="text-xs font-medium text-fg-muted chieu:text-sm">
        {RUN_VI.track}
      </p>
      <ol aria-labelledby={label} className="mt-1 flex max-w-2xl flex-wrap gap-2">
        {track.stations.map((station: Station, i) => {
          const state = stationState(track, i, at);
          return (
            <li
              key={i}
              data-station={station.kind}
              data-state={state}
              className={`flex min-h-14 min-w-[4.5rem] flex-1 flex-col justify-between rounded-sm border px-2 py-1.5 text-xs chieu:text-sm ${STATION_TONE[state]}`}
            >
              <span className="flex items-center justify-between gap-1">
                <span className="font-semibold">{RUN_VI.station[station.kind]}</span>
                {i === at && (
                  <span
                    aria-hidden="true"
                    data-slip=""
                    className={reduced ? "" : "motion-safe:animate-enter"}
                  >
                    <SlipIcon />
                  </span>
                )}
              </span>
              <span>{stationWord(station, state)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The question slip: a sheet with two lines on it. */
function SlipIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" fill="none">
      <rect x="4" y="3" width="12" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 8h6M7 11.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
