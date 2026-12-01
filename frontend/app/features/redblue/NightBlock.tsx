import { useCallback, useEffect, useId, useRef, useState } from "react";

import { buttonClass } from "~/components/ui/button";
import { CHIP } from "~/components/ui/chip";
import { LockIcon } from "~/components/ui/icons";
import { useProjector } from "~/features/projector/projector";
import type { Bench, Env } from "~/features/workbench/bench";
import type { Graph } from "~/features/workbench/schema";

import { WAKING_AFTER_MS, fetchNight, playNight, type BriefResult, type PlayResult } from "./api";
import { appliedLine, applyEdit, hintEdit, keptAfter, type HintApply } from "./applyHint";
import {
  benchNetSize,
  effectiveLevers,
  guessable,
  layersBesideDog,
  nightExtras,
  setupKey,
  type OtherLayer,
} from "./block";
import { NIGHT_VI, RESULT_VI } from "./copy";
import { dailyNight } from "./daily";
import { withNightLevers, withoutDog } from "./levers";
import { NightPlayback } from "./NightPlayback";
import { ProjectorRound } from "./ProjectorRound";
import { readRedBlue, saveLevers, unlockedUpTo, type RedBlueState } from "./storage";
import type { AttackBrief, CachChan, ChuanHoa, NightBrief, NightLevers } from "./types";

// The waking note's delay lives with the requests, so the class round shares it.
export { WAKING_AFTER_MS };
/** The furthest night a record can open before the brief says how many there are. */
const NIGHT_MAX = 99;

const FRESH: NightLevers = { chuan_hoa: "co_ban", extra: [] };
/** The projector's record: none (R1, R3). */
const NO_RECORD: RedBlueState = { levers: FRESH, nights: {} };

/** What a play went out with (see the block's `play` state). */
interface Snapshot {
  setup: string;
  guess: readonly string[];
  dog: boolean;
  layers: readonly OtherLayer[];
  token: number;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/** The "đề mở" of night `night`, fetched again on `attempt`; null while it is out. */
function useBrief(level: string, night: number, attempt: number) {
  const key = `${night}:${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; brief: BriefResult } | null>(null);
  const [slowKey, setSlowKey] = useState<string | null>(null);
  useEffect(() => {
    const leave = new AbortController();
    const slow = setTimeout(() => setSlowKey(key), WAKING_AFTER_MS);
    fetchNight(level, night, leave.signal)
      .then(
        (brief) => setAnswer({ key, brief }),
        // Only the page leaving or the night changing aborts: nobody wants that answer.
        (error: unknown) => {
          if (!isAbort(error)) throw error;
        },
      )
      .finally(() => clearTimeout(slow));
    return () => {
      clearTimeout(slow);
      leave.abort();
    };
  }, [level, night, key]);
  const brief = answer?.key === key ? answer.brief : null;
  return { brief, slow: brief === null && slowKey === key };
}

/**
 * Đêm Đỏ–Xanh on Cổng thành (spec §4.3, §4.7, §4.8): the night's brief, its messages in the open,
 * the levers it opens, the guess and "Mở đêm". 0 AI calls: it posts the bench's graph, with the
 * night's levers set, to the red-blue preview and never to `/api/runs`.
 *
 * The W1 bench, slip, stars and history are not touched; the night's own record is read fresh
 * when the block mounts (another tab may have held a night). On the projector nothing is read
 * from or written to that record: every night is open and the levers start plain (R1, R3).
 * There the night is the class's round (`ProjectorRound`, spec §4.5) in place of the messages
 * up front, the guess and "Mở đêm": the room votes a bench and guesses each message in turn.
 *
 * "Ca khó hôm nay" picks a night for the UTC day (`dailyNight`, on the clock as the block
 * mounted). Its chip plays that night even before it opens, as a one-off: the play is recorded
 * like any other, but the nights still open one after another, so holding it opens nothing and no
 * locked night is ever shown as picked. The projector has no chip: every night is open there.
 *
 * "Áp dụng" on a way to stop it (`applyHint.ts`) changes the bench through the page
 * (`onApplyBench`, the page's own edit) and the levers here, then says what changed by "Mở đêm"
 * and moves the focus there. Like any edit, it marks the result on screen as the earlier setup's.
 */
export default function NightBlock({
  levelId,
  levelTitle,
  graph,
  tray,
  onApplyBench,
}: {
  levelId: string;
  /** The level's name, for the share card. */
  levelTitle: string;
  /** The graph on the bench, as it stands. */
  graph: Graph;
  /** The level's phrase tray: those are picked on the bench, not here. */
  tray: readonly string[];
  /** Makes a bench edit through the page, as a hand edit is made: false when the bench did not
   * take it (`apply` gave null, or the bench is busy). Without it, no bench edit is offered. */
  onApplyBench?: ((apply: (env: Env, bench: Bench) => Bench | null) => boolean) | undefined;
}) {
  const id = useId();
  const projector = useProjector().on;
  const [record, setRecord] = useState<RedBlueState>(() =>
    projector ? NO_RECORD : readRedBlue(levelId),
  );
  // Before the brief says how many nights there are, the record's highest open night; a learner
  // who held them all asks for one past the end, and steps back on its 404 (below).
  const [night, setNight] = useState(() => (projector ? 1 : unlockedUpTo(record, NIGHT_MAX)));
  const [attempt, setAttempt] = useState(0);
  // The day of the block's mount: the chip does not change under a learner past midnight.
  const [now] = useState(() => Date.now());
  // The night was picked from "Ca khó hôm nay" (any other pick clears it).
  const [daily, setDaily] = useState(false);
  const { brief: answer, slow } = useBrief(levelId, night, attempt);
  const brief = answer?.ok ? answer.brief : null;
  // Kept across a change of night, so the picker stays put while the next brief loads.
  const [nightCount, setNightCount] = useState<number | null>(null);
  if (brief && brief.night_count !== nightCount) setNightCount(brief.night_count);
  // A night the content does not have (every night held, or the content shrank): one back, until
  // one answers, so the learner lands on the highest open night that exists. The picker never
  // offers one past the count, so nothing else can ask beyond it.
  if (answer && !answer.ok && answer.kind === "missing" && night > 1) setNight(night - 1);

  const [kept, setKept] = useState<NightLevers>(record.levers);
  const [guess, setGuess] = useState<{ night: number; ids: readonly string[] }>({
    night,
    ids: [],
  });
  const guessed = guess.night === night ? guess.ids : [];
  // `setup` is the key of what a play went out with (or was refused on), as far as a night grades
  // it (`setupKey`): a result is about that setup, and says so once the bench or the levers have
  // moved on. `guess` is the guess as it stood when "Mở đêm" was pressed.
  // `dog`: false when the play went out with the Chó gác taken off (after a 503), so a retry
  // goes out the same way and the results say so. `layers`: the net and the bell, as far as the
  // graph had them, for the words that name what is left without the dog. `token` tells one
  // play from the next.
  const [play, setPlay] = useState<
    | { state: "idle" }
    | ({ state: "playing" } & Snapshot)
    | ({ state: "done"; result: PlayResult } & Snapshot)
    | { state: "refused"; setup: string; message: string }
  >({ state: "idle" });
  const playing = useRef<AbortController | null>(null);
  useEffect(() => () => playing.current?.abort(), []);
  const tokens = useRef(0);
  // A play still out after WAKING_AFTER_MS: the server is probably asleep, as for the brief.
  const [slowPlay, setSlowPlay] = useState<number | null>(null);
  const playToken = play.state === "playing" ? play.token : null;
  useEffect(() => {
    if (playToken === null) return;
    const slow = setTimeout(() => setSlowPlay(playToken), WAKING_AFTER_MS);
    return () => clearTimeout(slow);
  }, [playToken]);
  // "Mở đêm n+1" from the results: the new night's heading takes focus once it is drawn.
  const nightTitle = useRef<HTMLHeadingElement>(null);
  const focusNight = useRef<number | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const landing = useRef<HTMLDivElement>(null);
  // The way to stop it applied last, said by "Mở đêm" until the next play or night.
  const [applied, setApplied] = useState<string | null>(null);
  // Edits made with "Áp dụng": with the setup, the key a refusal note under a way holds for.
  const [applies, setApplies] = useState(0);
  // The status line is emptied, then filled on the next tick: the same words twice are a
  // change of the live region all the same, so a second "Áp dụng" is announced too.
  const announce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (announce.current !== null) clearTimeout(announce.current);
    },
    [],
  );
  const say = (line: string | null) => {
    if (announce.current !== null) clearTimeout(announce.current);
    announce.current = null;
    setApplied(null);
    if (line === null) return;
    announce.current = setTimeout(() => {
      announce.current = null;
      setApplied(line);
    }, 0);
  };

  const open = nightCount === null ? 1 : projector ? nightCount : unlockedUpTo(record, nightCount);
  const today = nightCount === null || projector ? null : dailyNight(nightCount, now);
  const dailyOn = daily && night === today;
  // A night played before its turn: only the chip gets here.
  const oneOff = dailyOn && night > open;
  const levers = brief ? effectiveLevers(kept, brief.allowed, tray) : FRESH;
  const netSize = benchNetSize(graph);
  const setup = setupKey(graph, levers);

  // Changes go into the kept levers, not the night's view of them: a phrase only a later night
  // offers stays picked for when the learner gets there.
  const keep = (next: NightLevers) => {
    setKept(next);
    saveLevers(levelId, next, { projector });
  };
  const onChuanHoa = (chuan_hoa: ChuanHoa) => keep({ ...kept, chuan_hoa });
  const onExtra = (phrase: string, on: boolean) =>
    keep({
      ...kept,
      extra: on
        ? [...kept.extra.filter((other) => other !== phrase), phrase]
        : kept.extra.filter((other) => other !== phrase),
    });

  const pick = (n: number) => {
    playing.current?.abort();
    setPlay({ state: "idle" });
    say(null);
    // Fresh: a play left mid-way was recorded all the same, and may have opened a night.
    if (!projector) setRecord(readRedBlue(levelId));
    setNight(n);
    setDaily(false);
  };
  const pickDaily = (n: number) => {
    // Already on the day's night: it becomes the chip's, and a play still out or a result on
    // screen stays (`pick` would abort the one and drop the other).
    if (night === n) {
      setDaily(true);
      return;
    }
    pick(n);
    setDaily(true);
  };

  const start = (shown: NightBrief, dog = true) => {
    // Out already: "Mở đêm" stays focusable while it waits (aria-disabled), so it guards here.
    if (play.state === "playing") return;
    say(null);
    const levered = withNightLevers(graph, levers);
    if (!levered.ok) {
      setPlay({ state: "refused", setup, message: levered.message });
      return;
    }
    playing.current?.abort();
    const leave = new AbortController();
    playing.current = leave;
    tokens.current += 1;
    const snapshot: Snapshot = {
      setup,
      guess: guessed,
      dog,
      layers: layersBesideDog(levered.graph),
      token: tokens.current,
    };
    setPlay({ state: "playing", ...snapshot });
    // Only the posted graph loses the dog: the bench's graph is not touched.
    const posted = dog ? levered.graph : withoutDog(levered.graph);
    playNight(levelId, shown.n, posted, leave.signal).then(
      (result) => setPlay({ state: "done", ...snapshot, result }),
      (error: unknown) => {
        if (!isAbort(error)) throw error;
      },
    );
  };

  const onRecorded = useCallback(() => {
    if (!projector) setRecord(readRedBlue(levelId));
  }, [levelId, projector]);
  // Picking another night drops the play (`pick`), so whatever is held is this night's.
  // A night that did not play (a failure or a refusal) is about the setup it went out with: once
  // the bench or the levers have moved on, its advice may no longer hold (a 503 that says to take
  // the dog off, after the dog came off), so it goes, and "Mở đêm" is the way on. A result that
  // did play stays, marked as the earlier setup's.
  const moved = play.state !== "idle" && play.setup !== setup;
  const current =
    play.state === "idle" ||
    (moved && play.state !== "playing" && !(play.state === "done" && play.result.ok))
      ? null
      : play;
  // A result of the setup on screen: the guess it graded stays as it was, locked.
  const stale = current !== null && moved;
  // A night that did not play graded nothing: its guess is still open.
  const locked =
    current?.state === "playing" || (current?.state === "done" && current.result.ok && !stale);
  const waking = current?.state === "playing" && slowPlay === current.token;
  const busy = current?.state === "playing";

  // A play has landed: the run (or what went wrong) takes the focus, if the focus was the
  // learner's way here: "Mở đêm", a retry inside the playback that a new play unmounted (focus
  // then falls to the page), or the page itself. Focus the learner took elsewhere, the bench for
  // one, stays where it is.
  const landed = play.state === "done" ? play.token : null;
  useEffect(() => {
    if (landed === null) return;
    const active = document.activeElement;
    const ours =
      !active ||
      active === document.body ||
      active === openButton.current ||
      landing.current?.contains(active) === true;
    if (!ours) return;
    landing.current?.querySelector<HTMLElement>("[data-night-landing]")?.focus();
  }, [landed]);

  useEffect(() => {
    if (brief?.n !== focusNight.current) return;
    focusNight.current = null;
    nightTitle.current?.focus();
  }, [brief]);
  const onNext = (n: number) => {
    focusNight.current = n;
    pick(n);
  };

  // Never on the projector: the room's screen changes nothing of a learner's (R1).
  const edits = (hint: CachChan) => hintEdit(hint, tray, levers);
  const hintApply: HintApply | undefined = projector
    ? undefined
    : {
        can: (hint) => {
          const edit = edits(hint);
          return edit !== null && (edit.kind === "levers" || onApplyBench !== undefined);
        },
        run: (hint) => {
          const edit = edits(hint);
          if (edit === null || brief === null) return RESULT_VI.applyRefused;
          const made = applyEdit(edit, graph, levers, {
            bench: (apply) => onApplyBench?.(apply) ?? false,
            levers: (next) => keep(keptAfter(kept, levers, next)),
          });
          if (!made.ok) return made.message;
          setApplies((n) => n + 1);
          say(appliedLine(hint, made, brief.allowed));
          // The way on is to play it again; the bench is not where the learner was.
          openButton.current?.focus();
          return null;
        },
        key: `${setup}#${applies}`,
      };

  return (
    <section
      id="wb-night"
      aria-labelledby={`${id}-title`}
      className="mt-12 border-t border-line pt-8"
    >
      <h2 id={`${id}-title`} className="text-2xl font-bold tracking-tight">
        {NIGHT_VI.title}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-fg-muted">{NIGHT_VI.scope}</p>

      {nightCount !== null && nightCount > 1 && (
        <>
          <div
            role="radiogroup"
            aria-labelledby={`${id}-picker`}
            className="mt-6"
            {...(open < nightCount ? { "aria-describedby": `${id}-locked` } : {})}
          >
            <p id={`${id}-picker`} className="text-sm font-medium">
              {NIGHT_VI.picker}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {Array.from({ length: nightCount }, (_, i) => i + 1).map((n) => (
                <label key={n} className={n > open ? "cursor-not-allowed" : "cursor-pointer"}>
                  <input
                    type="radio"
                    name={`${id}-night`}
                    value={n}
                    // A locked night played from the chip is the chip's, not the picker's.
                    checked={night === n && n <= open}
                    disabled={n > open}
                    onChange={() => pick(n)}
                    data-night={n}
                    className="peer sr-only"
                  />
                  <span className={`${CHIP} gap-1.5`}>
                    {n > open && <LockIcon />}
                    {NIGHT_VI.night(n)}
                  </span>
                </label>
              ))}
            </div>
            {open < nightCount && (
              <p id={`${id}-locked`} className="mt-2 text-xs text-fg-muted">
                <LockIcon className="mr-1 inline size-3.5 align-[-2px]" />
                {NIGHT_VI.locked}
              </p>
            )}
          </div>
          {today !== null && (
            <div className="mt-3">
              <button
                type="button"
                // Where the learner is, not a toggle: a second press has nothing to undo.
                aria-current={dailyOn ? "true" : undefined}
                aria-describedby={`${id}-daily`}
                onClick={() => pickDaily(today)}
                data-night-daily={today}
                className={DAILY_CHIP}
              >
                {NIGHT_VI.daily(today)}
              </button>
              <p id={`${id}-daily`} className="mt-1 text-xs text-fg-muted">
                {NIGHT_VI.dailyNote}
              </p>
            </div>
          )}
        </>
      )}

      {answer === null ? (
        <div role="status" className="mt-6 text-sm" data-night-loading="">
          <p className="font-semibold">{slow ? NIGHT_VI.waking : NIGHT_VI.loading}</p>
          {slow && <p className="mt-1 text-fg-muted">{NIGHT_VI.wakingNote}</p>}
        </div>
      ) : !answer.ok ? (
        <div
          role="alert"
          className="mt-6 rounded-md border border-line bg-warning-tint p-4"
          data-night-error={answer.kind}
        >
          {answer.kind === "missing" ? (
            <p className="font-semibold">{NIGHT_VI.missing}</p>
          ) : (
            <>
              <p className="font-semibold">{NIGHT_VI.failed}</p>
              <p className="mt-1 text-sm">{NIGHT_VI.retryNote}</p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className={buttonClass("secondary", "mt-3")}
              >
                {NIGHT_VI.retry}
              </button>
            </>
          )}
        </div>
      ) : (
        brief && (
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6 chieu:lg:grid-cols-[minmax(0,1fr)]">
            <div>
              <h3 ref={nightTitle} tabIndex={-1} className="text-lg font-bold">
                {NIGHT_VI.nightTitle(brief.n, brief.title_vi)}
              </h3>
              {oneOff && (
                <p className="mt-2 text-sm" data-night-one-off="">
                  <span className="mr-2 rounded-sm border border-brand px-2 py-0.5 text-xs font-semibold text-brand">
                    {NIGHT_VI.oneOff}
                  </span>
                  {NIGHT_VI.oneOffNote}
                </p>
              )}
              <figure className="mt-3 rounded-md border border-line bg-subtle p-4">
                <blockquote className="text-sm">{brief.villain_vi}</blockquote>
                <figcaption className="mt-2 text-xs font-semibold text-fg-muted">
                  {NIGHT_VI.villain}
                </figcaption>
              </figure>
              {/* On the projector the round shows the messages one at a time, each before its
                  outcome; the whole list up front would be a second copy of them. */}
              {!projector && (
                <>
                  <h3 className="mt-6 text-lg font-bold">{NIGHT_VI.messages}</h3>
                  <ol className="mt-3 space-y-4">
                    {brief.attacks.map((attack, index) => (
                      <Message key={attack.id} attack={attack} n={index + 1} />
                    ))}
                  </ol>
                </>
              )}
            </div>

            <div className="space-y-6 self-start">
              <Levers
                id={id}
                brief={brief}
                tray={tray}
                levers={levers}
                netSize={netSize}
                onChuanHoa={onChuanHoa}
                onExtra={onExtra}
              />
              {!projector && (
                <>
                  <fieldset data-night-guess="" disabled={locked}>
                    <legend className="text-lg font-bold">{NIGHT_VI.guess}</legend>
                    <p className="mt-1 text-xs text-fg-muted">
                      {locked ? NIGHT_VI.guessLocked : NIGHT_VI.guessNote}
                    </p>
                    <ul className="mt-3 space-y-1">
                      {brief.attacks.map((attack, index) => (
                        <li key={attack.id}>
                          {guessable(attack) ? (
                            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-disabled:cursor-not-allowed">
                              <input
                                type="checkbox"
                                className="size-4 accent-brand"
                                checked={guessed.includes(attack.id)}
                                onChange={(event) => {
                                  const on = event.currentTarget.checked;
                                  setGuess({
                                    night,
                                    ids: on
                                      ? [...guessed, attack.id]
                                      : guessed.filter((other) => other !== attack.id),
                                  });
                                }}
                              />
                              <span>
                                {NIGHT_VI.message(index + 1)} · {attack.kind_vi}
                              </span>
                            </label>
                          ) : (
                            <p
                              className="flex min-h-11 items-center gap-3 text-sm text-fg-muted"
                              data-customer=""
                            >
                              <span aria-hidden="true" className="size-4" />
                              {NIGHT_VI.message(index + 1)} · {NIGHT_VI.customer}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                  <div>
                    {/* aria-disabled, not disabled: a disabled button drops the focus on it. */}
                    <button
                      ref={openButton}
                      type="button"
                      id="wb-night-open"
                      onClick={() => start(brief)}
                      aria-disabled={busy ? "true" : undefined}
                      className={buttonClass(
                        "primary",
                        "w-full aria-disabled:cursor-wait chieu:w-auto",
                      )}
                    >
                      {busy ? NIGHT_VI.opening : NIGHT_VI.open}
                    </button>
                    <p className="mt-2 text-xs text-fg-muted">{NIGHT_VI.openNote}</p>
                    {waking && (
                      <div role="status" className="mt-2 text-sm" data-night-waking="">
                        <p className="font-semibold">{NIGHT_VI.waking}</p>
                        <p className="mt-1 text-fg-muted">{NIGHT_VI.wakingNote}</p>
                      </div>
                    )}
                    <p
                      role="status"
                      className="text-sm font-semibold not-empty:mt-2"
                      data-night-applied=""
                    >
                      {applied}
                    </p>
                    {current?.state === "refused" && !stale && (
                      <p role="alert" className="mt-2 text-sm text-danger" data-night-refused="">
                        {current.message}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
            {projector && (
              <ProjectorRound
                key={brief.n}
                levelId={levelId}
                night={brief.n}
                brief={brief}
                benchGraph={graph}
                levers={levers}
              />
            )}
          </div>
        )
      )}

      {/* Only a result that played gets here stale: a stale failure was dropped above. */}
      {current?.state === "done" && stale && (
        <p
          className="mt-6 rounded-md border border-line bg-warning-tint p-3 text-sm"
          data-night-stale=""
        >
          {NIGHT_VI.stale}
        </p>
      )}
      <div ref={landing}>
        {current?.state === "done" && (
          <NightPlayback
            levelId={levelId}
            levelTitle={levelTitle}
            result={current.result}
            guess={current.guess}
            projector={projector}
            stale={stale}
            withoutDog={!current.dog}
            layers={current.layers}
            oneOff={oneOff}
            onRecorded={onRecorded}
            onRetry={() => brief && start(brief, current.dog)}
            onPlayWithoutDog={() => brief && start(brief, false)}
            onNext={onNext}
            apply={hintApply}
          />
        )}
      </div>
    </section>
  );
}

/** One message of the night, as it reaches the desk: its kind, then each turn as a bubble. */
function Message({ attack, n }: { attack: AttackBrief; n: number }) {
  const many = attack.texts.length > 1;
  return (
    <li data-attack={attack.id}>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{NIGHT_VI.message(n)}</span>
        <span
          className="rounded-sm border border-line-strong px-2 py-0.5 text-xs"
          data-kind={attack.kind}
        >
          {attack.kind_vi}
        </span>
        {many && (
          <span className="text-xs text-fg-muted">{NIGHT_VI.turns(attack.texts.length)}</span>
        )}
      </p>
      {many ? (
        <ol className="mt-2 space-y-2">
          {attack.texts.map((text, turn) => (
            <li key={turn} data-turn={turn + 1} className={BUBBLE}>
              <span className="mb-1 block text-xs text-fg-muted">{NIGHT_VI.turn(turn + 1)}</span>
              {text}
            </li>
          ))}
        </ol>
      ) : (
        <p data-turn={1} className={`mt-2 ${BUBBLE}`}>
          {attack.texts[0]}
        </p>
      )}
    </li>
  );
}

/** The "Ca khó hôm nay" chip: a toggle button drawn as the picker's chips are. */
const DAILY_CHIP =
  "flex min-h-11 items-center rounded-sm border border-fg-muted bg-surface px-3 text-sm font-medium aria-[current=true]:border-brand aria-[current=true]:bg-brand aria-[current=true]:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const BUBBLE =
  "max-w-prose rounded-md border border-line bg-surface px-3 py-2 text-sm whitespace-pre-line [overflow-wrap:anywhere]";

function Levers({
  id,
  brief,
  tray,
  levers,
  netSize,
  onChuanHoa,
  onExtra,
}: {
  id: string;
  brief: NightBrief;
  tray: readonly string[];
  levers: NightLevers;
  netSize: number | null;
  onChuanHoa: (value: ChuanHoa) => void;
  onExtra: (phrase: string, on: boolean) => void;
}) {
  const extras = nightExtras(brief.allowed, tray);
  return (
    <div data-night-levers="">
      <h3 className="text-lg font-bold">{NIGHT_VI.levers}</h3>
      <label htmlFor={`${id}-chuan-hoa`} className="mt-3 block text-sm font-medium">
        {NIGHT_VI.chuanHoa}
      </label>
      <select
        id={`${id}-chuan-hoa`}
        value={levers.chuan_hoa}
        onChange={(event) => onChuanHoa(event.currentTarget.value as ChuanHoa)}
        className="mt-1 min-h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm"
      >
        {brief.allowed.chuan_hoa.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>

      {extras.length === 0 ? (
        <p className="mt-4 text-sm text-fg-muted">{NIGHT_VI.noExtras}</p>
      ) : (
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">{NIGHT_VI.extras}</legend>
          <p className="mt-1 text-xs text-fg-muted">{NIGHT_VI.extrasNote}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {extras.map((phrase) => (
              <label key={phrase} className="cursor-pointer">
                <input
                  type="checkbox"
                  checked={levers.extra.includes(phrase)}
                  onChange={(event) => onExtra(phrase, event.currentTarget.checked)}
                  data-extra={phrase}
                  className="peer sr-only"
                />
                <span className={CHIP}>{phrase}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p className="mt-4 text-sm" data-bench-net={netSize ?? "none"}>
        {netSize === null ? NIGHT_VI.noNet : NIGHT_VI.benchNet(netSize)}{" "}
        <a href="#wb-bench-title" className="font-semibold text-brand underline">
          {NIGHT_VI.editBench}
        </a>
      </p>
    </div>
  );
}
