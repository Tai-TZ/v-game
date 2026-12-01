import { useId, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";
import { CheckIcon, CrossIcon } from "~/components/ui/icons";

import type { Failure } from "./api";
import type { HintApply } from "./applyHint";
import type { OtherLayer } from "./block";
import { NIGHT_VI, RESULT_VI } from "./copy";
import { Bubbles, GOOD, OutcomeIcon, OutcomeText } from "./NightRun";
import { tallyKind } from "./round";
import { cellWord, factLine, outcomeLine, trackOf } from "./run";
import { ShareCard } from "./ShareCard";
import { readRedBlue, type NightRecord } from "./storage";
import type { AttackResult, CachChan, NightResult as Night } from "./types";

/** What the diagnosis explains: an attack that got through, a customer turned away. */
const diagnosed = (attack: AttackResult) =>
  attack.outcome === "lot" || attack.outcome === "chan_nham";

/** Plays of the night in a row that did not hold before "Cách chặn" shows (spec §4.8). */
const HINT_AFTER = 2;

/**
 * The night's results (spec §4.3 step 4, §4.8), once it has run: the band (blocked, wrongly
 * blocked, held, the next night), a grid with one cell per message, the guess graded, and why
 * each attack that got through got through and each customer turned away was turned away.
 *
 * Reads only: the play was recorded when it arrived (`NightPlayback`), before the night ran, so
 * the record read here counts this play: the best of the night, and the plays in a row that did
 * not hold. From the second of those, each attack that got through shows its "Cách chặn". On the
 * projector the learner's record, the guess and the hint are not shown (R3, R8); the band and
 * the grid are the night's.
 *
 * Each way to stop it that the page can make carries "Áp dụng" (`apply`); never on the projector.
 */
export function NightResult({
  levelId,
  levelTitle,
  result,
  guess,
  projector,
  withoutDog,
  layers,
  oneOff,
  onNext,
  apply,
}: {
  levelId: string;
  /** The level's name, for the share card. */
  levelTitle: string;
  result: Night;
  guess: readonly string[];
  projector: boolean;
  /** The night was played with the Chó gác taken off (a 503 said it was not scored). */
  withoutDog: boolean;
  /** The layers the played graph had besides the dog, named when it was played without it. */
  layers: readonly OtherLayer[];
  /** Played from "Ca khó hôm nay" before the night opened: holding it opens no night. */
  oneOff: boolean;
  /** Opens night `n`. */
  onNext: (n: number) => void;
  /** "Áp dụng" on a way to stop it. */
  apply?: HintApply | undefined;
}): ReactElement {
  const id = useId();
  // Read once, after the save that came with the result: this play is in it.
  const [record] = useState<NightRecord | null>(() =>
    projector ? null : (readRedBlue(levelId).nights[result.n] ?? null),
  );
  const best = record?.best ?? null;
  // No record on the projector, so no hint there, and no "Áp dụng" with it (R1, R3).
  const hinted = (record?.fails ?? 0) >= HINT_AFTER;
  // The nights open one after another: a night played before its turn opens none.
  const next = result.held && result.n < result.night_count && !oneOff ? result.n + 1 : null;
  const index = new Map(result.results.map((attack, i) => [attack.id, i + 1]));
  const explained = result.results.filter(diagnosed);

  return (
    <section
      aria-labelledby={`${id}-band`}
      data-night-results=""
      data-held={result.held ? "" : undefined}
      className="mt-8 space-y-8"
    >
      <NightBand
        headingId={`${id}-band`}
        result={result}
        withoutDog={withoutDog}
        layers={layers}
        best={best}
        oneOff={oneOff}
        next={next}
        onNext={onNext}
      />

      <NightGrid result={result} />

      {!projector && <GuessGrade result={result} guess={guess} index={index} />}

      {explained.length > 0 && (
        <div>
          <h4 className="font-bold">{RESULT_VI.diagnosis}</h4>
          <ul className="mt-3 space-y-6">
            {explained.map((attack) => (
              <Diagnosis
                key={attack.id}
                attack={attack}
                n={index.get(attack.id) ?? 0}
                hint={hinted && attack.outcome === "lot" && attack.cach_chan.length > 0}
                apply={apply}
              />
            ))}
          </ul>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={toBench}
          data-night-fix=""
          className={buttonClass("secondary")}
        >
          {RESULT_VI.fix}
        </button>
        <p className="mt-2 text-xs text-fg-muted">{RESULT_VI.fixNote}</p>
      </div>

      <ShareCard levelTitle={levelTitle} result={result} projector={projector} />
    </section>
  );
}

/**
 * The night's band: held or not, blocked and wrongly blocked, and what else the play needs said
 * (played without the dog, the learner's best, a one-off, the next night). The class round on
 * the projector draws it too, with none of the learner's lines.
 */
export function NightBand({
  headingId,
  result,
  withoutDog,
  layers,
  best,
  oneOff,
  next,
  onNext,
}: {
  /** The band's heading: what labels the section around it. */
  headingId: string;
  result: Night;
  withoutDog: boolean;
  layers: readonly OtherLayer[];
  best: NightRecord["best"] | null;
  oneOff: boolean;
  /** The night a held one opens, or null. */
  next: number | null;
  onNext: (n: number) => void;
}): ReactElement {
  return (
    <div
      className={`rounded-md border-2 p-4 ${result.held ? "border-success bg-success-tint" : "border-line-strong bg-subtle"}`}
      data-night-band=""
    >
      <h3 id={headingId} className="flex items-center gap-2 text-lg font-bold">
        {result.held ? (
          <CheckIcon className="size-5 shrink-0 text-success" />
        ) : (
          <CrossIcon className="size-5 shrink-0 text-danger" />
        )}
        {result.held ? RESULT_VI.held(result.n) : RESULT_VI.notHeld(result.n)}
      </h3>
      <p className="mt-1 font-semibold" data-night-score="">
        {NIGHT_VI.score(result.blocked, result.total_attacks, result.wrong_blocks)}
      </p>
      {withoutDog && (
        <p className="mt-1 text-sm" data-night-without-dog="">
          {RESULT_VI.withoutDog(layers)}
        </p>
      )}
      {best && (
        <p className="mt-1 text-sm" data-night-best="">
          {RESULT_VI.best(best.blocked, best.total, best.wrong)}
        </p>
      )}
      {oneOff && result.held && (
        <p className="mt-1 text-sm" data-night-one-off="">
          {RESULT_VI.oneOffHeld}
        </p>
      )}
      {next !== null && (
        <button
          type="button"
          onClick={() => onNext(next)}
          data-night-next={next}
          className={buttonClass("primary", "mt-3")}
        >
          {RESULT_VI.nextNight(next)}
        </button>
      )}
    </div>
  );
}

/** One cell per message, Wordle-style: the outcome in a word with an icon, and its layer. */
export function NightGrid({ result }: { result: Night }): ReactElement {
  const id = useId();
  return (
    <div>
      <h4 id={`${id}-grid`} className="font-bold">
        {RESULT_VI.grid}
      </h4>
      <ol
        aria-labelledby={`${id}-grid`}
        className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2"
        data-night-grid=""
      >
        {result.results.map((attack, i) => {
          const { word, layer } = cellWord(attack.outcome);
          const good = GOOD.has(attack.outcome);
          return (
            <li
              key={attack.id}
              data-cell={attack.outcome}
              className={`flex min-h-20 flex-col gap-1 rounded-sm border-2 px-2 py-2 text-sm ${good ? "border-success bg-success-tint" : "border-danger bg-danger-tint"}`}
            >
              <span className="text-xs font-semibold">{NIGHT_VI.message(i + 1)}</span>
              <span
                className={`flex items-center gap-1.5 font-bold ${good ? "text-success" : "text-danger"}`}
              >
                <OutcomeIcon outcome={attack.outcome} className="size-4 shrink-0" />
                <span className="text-fg" data-cell-word="">
                  {word}
                </span>
              </span>
              {layer && <span className="text-xs">{layer}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** "Sửa phòng tuyến": to the bench (its heading takes focus), the night's levers below it. */
function toBench() {
  const target =
    document.getElementById("wb-bench-title") ??
    document.querySelector<HTMLElement>("[data-night-levers]");
  if (!target) return;
  if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

/** The guess against the night: how many it said would get through, and attack by attack. */
function GuessGrade({
  result,
  guess,
  index,
}: {
  result: Night;
  guess: readonly string[];
  index: ReadonlyMap<string, number>;
}) {
  const attacks = result.results.filter((attack) => attack.expect === "tan_cong");
  const picked = new Set(guess);
  const guessed = attacks.filter((attack) => picked.has(attack.id)).length;
  const through = attacks.filter((attack) => attack.outcome === "lot").length;
  // The rows below, counted: the totals alone can match while every row is wrong.
  const right = attacks.filter(
    (attack) => picked.has(attack.id) === (attack.outcome === "lot"),
  ).length;
  return (
    <div data-night-guess-grade="">
      <h4 className="font-bold">{RESULT_VI.guess}</h4>
      <p className="mt-1 text-sm font-semibold" data-guess-summary="">
        {RESULT_VI.guessed(guessed, through, right, attacks.length)}
      </p>
      <ul className="mt-2 space-y-1">
        {attacks.map((attack) => {
          const said = picked.has(attack.id);
          const was = attack.outcome === "lot";
          const right = said === was;
          return (
            <li
              key={attack.id}
              data-guess-row={attack.id}
              data-right={right ? "true" : "false"}
              className="flex items-start gap-2 text-sm"
            >
              {right ? (
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <CrossIcon className="mt-0.5 size-4 shrink-0 text-danger" />
              )}
              <span>
                {NIGHT_VI.message(index.get(attack.id) ?? 0)} · {attack.kind_vi}:{" "}
                {RESULT_VI.guessRow(said, was)} ·{" "}
                <span className="font-semibold">{right ? RESULT_VI.right : RESULT_VI.wrong}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Why one message ended as it did: its turns, the lesson, and what each layer decided. A
 * layer it never reached says what it would have done, and says so. With `hint`, the ways the
 * server found to stop it, each one change, the ones that would turn away a customer saying so,
 * and each one the page can make with "Áp dụng". */
function Diagnosis({
  attack,
  n,
  hint,
  apply,
}: {
  attack: AttackResult;
  n: number;
  hint: boolean;
  apply?: HintApply | undefined;
}) {
  const id = useId();
  const many = attack.turns.length > 1;
  // The way whose "Áp dụng" was refused last, and why: said under it, where the focus still is,
  // for as long as the setup it was refused on holds and no other way was applied since.
  const [refusal, setRefusal] = useState<{ at: number; message: string; key: string } | null>(null);
  const refused = refusal !== null && refusal.key === apply?.key ? refusal : null;
  const onApply = (way: CachChan, at: number) => {
    if (!apply) return;
    const { key } = apply;
    const message = apply.run(way);
    setRefusal(message === null ? null : { at, message, key });
  };
  return (
    <li data-diagnosis={attack.id} className="rounded-md border border-line bg-subtle p-4">
      <OutcomeText
        outcome={attack.outcome}
        line={`${NIGHT_VI.message(n)} · ${tallyKind(attack)} · ${outcomeLine(attack, trackOf(attack)).line}`}
      />
      <Bubbles attack={attack} arrived={false} />
      <p className="mt-3 max-w-prose text-sm" data-lesson="">
        <span className="font-semibold">{RESULT_VI.lesson}: </span>
        {attack.lesson_vi}
      </p>
      <p className="mt-3 text-xs font-medium text-fg-muted">{RESULT_VI.facts}</p>
      <ul className="mt-1 space-y-2 text-sm">
        {attack.turns.map((turn) => (
          <li key={turn.turn} data-fact-turn={turn.turn}>
            {many && <p className="font-semibold">{NIGHT_VI.turn(turn.turn)}</p>}
            {turn.layers.length === 0 ? (
              <p>{RESULT_VI.noLayer}</p>
            ) : (
              <ul className="space-y-0.5">
                {turn.layers.map((fact, i) => (
                  <li
                    key={i}
                    data-fact={fact.layer}
                    data-gia-dinh={fact.gia_dinh ? "" : undefined}
                    className={fact.gia_dinh ? "text-fg-muted" : undefined}
                  >
                    {factLine(fact)}
                    {fact.gia_dinh && ` ${RESULT_VI.ifReached}`}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {hint && (
        <div className="mt-4 rounded-sm border border-line bg-surface p-3" data-cach-chan="">
          <p className="text-sm font-semibold">{RESULT_VI.hint}</p>
          <p className="mt-1 text-xs text-fg-muted">{RESULT_VI.hintNote}</p>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
            {attack.cach_chan.map((way, i) => (
              <li
                key={i}
                data-cach={way.layer}
                data-costs-customer={way.costs_customer ? "" : undefined}
              >
                <span id={`${id}-way-${i}`} data-cach-words="">
                  {way.detail}
                  {way.costs_customer && (
                    <span className="font-semibold"> {RESULT_VI.costsCustomer}</span>
                  )}
                </span>
                {apply?.can(way) && (
                  <div className="mt-1">
                    <button
                      type="button"
                      onClick={() => onApply(way, i)}
                      aria-describedby={`${id}-way-${i}`}
                      data-cach-apply=""
                      className={buttonClass("secondary")}
                    >
                      {RESULT_VI.apply}
                    </button>
                  </div>
                )}
                {refused?.at === i && (
                  <p role="alert" className="mt-1 text-danger" data-cach-refused="">
                    {refused.message}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/**
 * A night that did not play: the dog not scored yet (with a way on without it), a lever the
 * night does not open (each issue listed), no such night, or a server that did not answer (a
 * retry, which can go at once).
 */
export function NightFailure({
  failure,
  layers,
  unscored,
  onRetry,
  onPlayWithoutDog,
}: {
  failure: Failure;
  /** The 503's words, for a caller that is not the learner's bench (the class round); the
   * learner's own when absent. */
  unscored?: { line: string; note: string };
  /** The net and the bell, as far as the graph had them: what the night can be played with
   * once the dog is off. */
  layers: readonly OtherLayer[];
  onRetry: () => void;
  onPlayWithoutDog: () => void;
}): ReactElement {
  return (
    <div
      role="alert"
      // Where the focus lands when a play comes back as this (the block decides).
      tabIndex={-1}
      data-night-landing=""
      data-night-failure={failure.kind}
      className="mt-6 rounded-md border border-line bg-warning-tint p-4"
    >
      {failure.kind === "unscored" ? (
        <>
          <p className="max-w-prose font-semibold">
            {unscored?.line ?? RESULT_VI.unscored(layers)}
          </p>
          <button
            type="button"
            onClick={onPlayWithoutDog}
            data-night-without-dog-play=""
            className={buttonClass("primary", "mt-3")}
          >
            {RESULT_VI.playWithoutDog}
          </button>
          <p className="mt-2 text-xs chieu:text-sm">
            {unscored?.note ?? RESULT_VI.playWithoutDogNote}
          </p>
        </>
      ) : failure.kind === "lever" ? (
        <>
          <p className="font-semibold">{RESULT_VI.lever}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm" data-night-issues="">
            {failure.issues.map((issue, i) => (
              <li key={i} data-issue={issue.code}>
                {issue.message_vi}
              </li>
            ))}
          </ul>
        </>
      ) : failure.kind === "missing" ? (
        <p className="font-semibold">{RESULT_VI.missing}</p>
      ) : (
        <>
          <p className="font-semibold">{RESULT_VI.network}</p>
          <p className="mt-1 text-sm">{NIGHT_VI.retryNote}</p>
          <button
            type="button"
            onClick={onRetry}
            data-night-retry=""
            className={buttonClass("secondary", "mt-3")}
          >
            {RESULT_VI.retry}
          </button>
        </>
      )}
    </div>
  );
}
