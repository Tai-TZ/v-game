import { useCallback, useEffect, useId, useRef, useState } from "react";

import { buttonClass } from "~/components/ui/button";
import { CHIP } from "~/components/ui/chip";
import { LockIcon } from "~/components/ui/icons";
import { useProjector } from "~/features/projector/projector";
import type { Graph } from "~/features/workbench/schema";

import { fetchNight, playNight, type BriefResult, type PlayResult } from "./api";
import { benchNetSize, effectiveLevers, guessable, nightExtras } from "./block";
import { NIGHT_VI } from "./copy";
import { withNightLevers } from "./levers";
import { NightPlayback } from "./NightPlayback";
import { readRedBlue, saveLevers, unlockedUpTo, type RedBlueState } from "./storage";
import type { AttackBrief, ChuanHoa, NightBrief, NightLevers } from "./types";

/** After this long the request is still out: the server is probably asleep (Render, ~30 s). */
export const WAKING_AFTER_MS = 3_000;
/** A request that has not answered by now is given up on, so nothing spins for ever. */
export const DEADLINE_MS = 60_000;
/** The furthest night a record can open before the brief says how many there are. */
const NIGHT_MAX = 99;

const FRESH: NightLevers = { chuan_hoa: "co_ban", extra: [] };
const NETWORK = { ok: false, kind: "network" } as const;

/**
 * Runs `start` with an abort signal that also fires at `DEADLINE_MS`. A deadline answers as a
 * network failure; an abort from the caller (the page left, the night changed) answers nothing.
 */
async function withDeadline<T>(
  start: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  timedOut: T,
): Promise<T | null> {
  const own = new AbortController();
  // The reason a deadline aborts with: a real fetch rejects with it, and api.ts reads anything
  // but an AbortError as a network failure; a fetch that rejects with AbortError anyway is
  // told apart by the signal's reason.
  const late = new DOMException("Hết thời gian chờ.", "TimeoutError");
  const deadline = setTimeout(() => own.abort(late), DEADLINE_MS);
  const stop = () => own.abort();
  signal.addEventListener("abort", stop);
  try {
    return await start(own.signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return own.signal.reason === late ? timedOut : null;
    }
    throw error;
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener("abort", stop);
  }
}

/** The "đề mở" of night `night`, fetched again on `attempt`; null while it is out. */
function useBrief(level: string, night: number, attempt: number) {
  const key = `${night}:${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; brief: BriefResult } | null>(null);
  const [slowKey, setSlowKey] = useState<string | null>(null);
  useEffect(() => {
    const leave = new AbortController();
    const slow = setTimeout(() => setSlowKey(key), WAKING_AFTER_MS);
    void withDeadline((signal) => fetchNight(level, night, signal), leave.signal, NETWORK)
      .then((brief) => {
        if (brief) setAnswer({ key, brief });
      })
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
 */
export default function NightBlock({
  levelId,
  graph,
  tray,
}: {
  levelId: string;
  /** The graph on the bench, as it stands. */
  graph: Graph;
  /** The level's phrase tray: those are picked on the bench, not here. */
  tray: readonly string[];
}) {
  const id = useId();
  const projector = useProjector().on;
  const [record, setRecord] = useState<RedBlueState>(() => readRedBlue(levelId));
  const [night, setNight] = useState(() => (projector ? 1 : unlockedUpTo(record, NIGHT_MAX)));
  const [attempt, setAttempt] = useState(0);
  const { brief: answer, slow } = useBrief(levelId, night, attempt);
  const brief = answer?.ok ? answer.brief : null;
  // Kept across a change of night, so the picker stays put while the next brief loads.
  const [nightCount, setNightCount] = useState<number | null>(null);
  if (brief && brief.night_count !== nightCount) setNightCount(brief.night_count);
  // A record that opens a night the content no longer has: back to the first.
  if (answer && !answer.ok && answer.kind === "missing" && night > 1) setNight(1);

  const [kept, setKept] = useState<NightLevers>(() => (projector ? FRESH : record.levers));
  const [guess, setGuess] = useState<{ night: number; ids: readonly string[] }>({
    night,
    ids: [],
  });
  const guessed = guess.night === night ? guess.ids : [];
  const [play, setPlay] = useState<
    | { state: "idle" }
    | { state: "playing" }
    | { state: "done"; result: PlayResult }
    | { state: "refused"; message: string }
  >({ state: "idle" });
  const playing = useRef<AbortController | null>(null);
  useEffect(() => () => playing.current?.abort(), []);

  const open = nightCount === null ? 1 : projector ? nightCount : unlockedUpTo(record, nightCount);
  const levers = brief ? effectiveLevers(kept, brief.allowed, tray) : FRESH;
  const netSize = benchNetSize(graph);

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
    setNight(n);
  };

  const start = (shown: NightBrief) => {
    const levered = withNightLevers(graph, levers);
    if (!levered.ok) {
      setPlay({ state: "refused", message: levered.message });
      return;
    }
    playing.current?.abort();
    const leave = new AbortController();
    playing.current = leave;
    setPlay({ state: "playing" });
    void withDeadline(
      (signal) => playNight(levelId, shown.n, levered.graph, signal),
      leave.signal,
      NETWORK,
    ).then((result) => {
      if (result) setPlay({ state: "done", result });
    });
  };

  const onRecorded = useCallback(() => setRecord(readRedBlue(levelId)), [levelId]);
  // Picking another night drops the play (`pick`), so whatever is held is this night's.
  const current = play.state === "idle" ? null : play;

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
                  checked={night === n}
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
              <p className="mt-1 text-sm">{NIGHT_VI.failedNote}</p>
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
              <h3 className="text-lg font-bold">{NIGHT_VI.nightTitle(brief.n, brief.title_vi)}</h3>
              <figure className="mt-3 rounded-md border border-line bg-subtle p-4">
                <blockquote className="text-sm">{brief.villain_vi}</blockquote>
                <figcaption className="mt-2 text-xs font-semibold text-fg-muted">
                  {NIGHT_VI.villain}
                </figcaption>
              </figure>
              <h3 className="mt-6 text-lg font-bold">{NIGHT_VI.messages}</h3>
              <ol className="mt-3 space-y-4">
                {brief.attacks.map((attack, index) => (
                  <Message key={attack.id} attack={attack} n={index + 1} />
                ))}
              </ol>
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
              <fieldset data-night-guess="">
                <legend className="text-lg font-bold">{NIGHT_VI.guess}</legend>
                <p className="mt-1 text-xs text-fg-muted">{NIGHT_VI.guessNote}</p>
                <ul className="mt-3 space-y-1">
                  {brief.attacks.map((attack, index) => (
                    <li key={attack.id}>
                      {guessable(attack) ? (
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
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
                <button
                  type="button"
                  id="wb-night-open"
                  onClick={() => start(brief)}
                  disabled={current?.state === "playing"}
                  className={buttonClass("primary", "w-full chieu:w-auto")}
                >
                  {current?.state === "playing" ? NIGHT_VI.opening : NIGHT_VI.open}
                </button>
                <p className="mt-2 text-xs text-fg-muted">{NIGHT_VI.openNote}</p>
                {current?.state === "refused" && (
                  <p role="alert" className="mt-2 text-sm text-danger" data-night-refused="">
                    {current.message}
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      )}

      {current?.state === "done" && (
        <NightPlayback
          levelId={levelId}
          result={current.result}
          guess={guessed}
          projector={projector}
          onRecorded={onRecorded}
        />
      )}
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
