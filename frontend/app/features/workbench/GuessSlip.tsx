import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { buttonClass } from "~/components/ui/button";
import { CHIP } from "~/components/ui/chip";
import { AlertIcon, CheckIcon, CrossIcon } from "~/components/ui/icons";
import { splitTerms } from "~/features/glossary/match";
import { WHY_TERMS } from "~/features/glossary/placements";
import { TermParts, useCardHost } from "~/features/glossary/Term";

import type { Env } from "./bench";
import { CONFIDENCE_VI, evidenceText, type WhyMenu as Menu } from "./copy";
import {
  ASKS,
  CONFIDENCE,
  EMPTY_SLIP,
  gradeSlip,
  isEmptySlip,
  type Bet,
  type Prediction,
  type Slip,
} from "./guess";
import type { CaseView, RunView } from "./run";

const said = (pass: boolean) => (pass ? "đạt" : "trượt");

/** One radio drawn as a chip. */
function Chip({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="cursor-pointer">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span className={CHIP}>{children}</span>
    </label>
  );
}

/**
 * N1 + N19: the slip before a run. Every part is optional and one click; nothing blocks Mở ca.
 * Sample cases (golden order puts them first) get a pass/fail call and a confidence bet; the
 * other cases are picked by number only, since their questions are never shown (L1 §7).
 */
export function GuessSlip({
  env,
  slip,
  onChange,
}: {
  env: Env;
  slip: Slip;
  onChange: (next: Slip) => void;
}) {
  const id = useId();
  const { level } = env;
  // normal + trap, not + info: workbench-v0.1 §8.2 words the header the same way so the
  // slip's denominator and "{n} câu tính sao" cannot disagree (L3: header 12, run 13).
  const total = level.case_counts.normal + level.case_counts.trap;
  const samples = level.visible_cases;
  const others = Array.from({ length: total - samples.length }, (_, i) => samples.length + i + 1);
  const bet = (caseId: string, next: Bet) =>
    onChange({ ...slip, bets: { ...slip.bets, [caseId]: next } });

  return (
    // The <details> summary that opens this is its visible heading (RunPanel), so the name
    // comes from aria-label: a second visible copy of the words would be read twice.
    <section
      aria-label="Đoán trước khi mở ca"
      className="mt-2 space-y-4 rounded-md border border-line p-4"
    >
      <p className="text-sm text-fg-muted">
        Không bắt buộc, không tính sao. Phiếu được chấm khi lượt chạy xong.
      </p>

      <fieldset>
        <legend className="text-sm font-medium">Đạt mấy/{total}?</legend>
        <div className="mt-2 flex flex-wrap gap-1">
          {Array.from({ length: total + 1 }, (_, n) => (
            <Chip
              key={n}
              name={`${id}-count`}
              checked={slip.passed === n}
              onChange={() => onChange({ ...slip, passed: n })}
            >
              {n}
            </Chip>
          ))}
        </div>
      </fieldset>

      {(ASKS[level.id] ?? []).map((ask) => (
        <fieldset key={ask.id} data-ask={ask.id}>
          <legend className="text-sm font-medium">{ask.legend}</legend>
          <div className="mt-2 flex flex-wrap gap-1">
            {ask.options.map((option, index) => (
              <Chip
                key={option}
                name={`${id}-${ask.id}`}
                checked={slip.asks?.[ask.id] === index}
                onChange={() => onChange({ ...slip, asks: { ...slip.asks, [ask.id]: index } })}
              >
                {option}
              </Chip>
            ))}
          </div>
        </fieldset>
      ))}

      {samples.map((sample, index) => {
        const n = index + 1;
        const own = slip.bets[sample.id];
        return (
          <fieldset key={sample.id}>
            <legend className="text-sm font-medium">Câu #{n} · Câu mẫu</legend>
            <p className="mt-1 line-clamp-2 text-sm text-fg-muted">{sample.question}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {[true, false].map((pass) => (
                <Chip
                  key={String(pass)}
                  name={`${id}-${n}`}
                  checked={own?.pass === pass}
                  onChange={() => bet(sample.id, { pass, confidence: own?.confidence ?? "low" })}
                >
                  {pass ? "Đạt" : "Trượt"}
                </Chip>
              ))}
            </div>
            {own && (
              <fieldset className="mt-2">
                <legend className="text-xs text-fg-muted">
                  Mức chắc <span className="sr-only">câu #{n}</span>
                </legend>
                <div className="mt-1 flex flex-wrap gap-1">
                  {CONFIDENCE.map((confidence) => (
                    <Chip
                      key={confidence}
                      name={`${id}-${n}-sure`}
                      checked={own.confidence === confidence}
                      onChange={() => bet(sample.id, { ...own, confidence })}
                    >
                      {CONFIDENCE_VI[confidence]}
                    </Chip>
                  ))}
                </div>
              </fieldset>
            )}
          </fieldset>
        );
      })}

      {others.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">Câu nào trượt?</legend>
          <p className="text-xs text-fg-muted">Câu ẩn và câu bẫy chỉ hiện số.</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {others.map((n) => (
              <label key={n} className="cursor-pointer">
                <input
                  type="checkbox"
                  checked={slip.failing.includes(n)}
                  onChange={(event) =>
                    onChange({
                      ...slip,
                      failing: event.target.checked
                        ? [...slip.failing, n].sort((a, b) => a - b)
                        : slip.failing.filter((m) => m !== n),
                    })
                  }
                  className="peer sr-only"
                />
                <span className={CHIP}>
                  <span className="sr-only">Câu</span> #{n}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {/* Stays mounted and goes disabled rather than unmounting: its own click used to remove
          the element holding focus, dropping the keyboard back to <body>. */}
      <button
        type="button"
        onClick={() => onChange(EMPTY_SLIP)}
        disabled={isEmptySlip(slip)}
        className={buttonClass("inline")}
      >
        Xóa phiếu
      </button>
    </section>
  );
}

/** "Câu #n" linking to its card in the results. */
const CaseLink = ({ c }: { c: CaseView }) => (
  <a href={`#cau-${c.n}`} className="font-semibold text-brand underline underline-offset-4">
    câu #{c.n}
  </a>
);

/** The slip graded against case.graded, after run.finished: hits, misses, surprises (B1). */
export function SlipResult({ slip, run, levelId }: { slip: Slip; run: RunView; levelId: string }) {
  const grade = gradeSlip(slip, run, levelId);
  if (!grade) return null;
  const { count, predictions, surprises, asks } = grade;
  // Correct "will pass" calls are the bulk and carry no lesson: count them, list the rest.
  const listed = predictions.filter((p) => !p.right || !p.pass);
  const right = predictions.filter((p) => p.right).length;
  return (
    <section aria-labelledby="wb-guess-result" className="mt-8 max-w-prose">
      <h3 id="wb-guess-result" className="text-lg font-bold">
        Phiếu đoán của bạn
      </h3>
      {count && (
        <p className="mt-2 text-sm tabular-nums">
          Bạn đoán {count.guess} câu đạt; thực tế {count.actual}/{count.total} câu đạt.{" "}
          {count.guess === count.actual
            ? "Khớp."
            : `Lệch ${Math.abs(count.guess - count.actual)} câu.`}
        </p>
      )}
      {asks.map(({ ask, guess, actual }) => (
        <p
          key={ask.id}
          data-ask-result={ask.id}
          data-right={guess === actual}
          className="mt-1 text-sm"
        >
          {ask.legend} Bạn đoán {ask.options[guess]}; thực tế {ask.options[actual]}.{" "}
          {guess === actual ? "Khớp." : "Lệch."}
        </p>
      ))}
      {predictions.length > 0 && (
        <p className="mt-1 text-sm tabular-nums">
          Đoán đúng {right}/{predictions.length} câu đã đoán.
        </p>
      )}
      {listed.length > 0 && (
        <ul className="mt-2 space-y-2 text-sm">
          {listed.map((p) => (
            <li key={p.c.id} className="flex gap-2">
              {p.right ? (
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <CrossIcon className="mt-0.5 size-4 shrink-0 text-danger" />
              )}
              <span>
                <span className="font-semibold">{p.right ? "Đoán đúng" : "Đoán sai"}</span> ·{" "}
                <CaseLink c={p.c} />: bạn đoán {said(p.pass)}
                {p.confidence && ` (${CONFIDENCE_VI[p.confidence].toLowerCase()})`}. Bằng chứng:{" "}
                {evidenceText(p.c)}.
              </span>
            </li>
          ))}
        </ul>
      )}
      {surprises.map((p) => (
        <Surprise key={p.c.id} p={p} />
      ))}
      {grade.unfinished > 0 && (
        <p className="mt-2 text-sm text-fg-muted">
          {grade.unfinished} câu không chạy xong vì phía máy chủ nên không chấm.
        </p>
      )}
    </section>
  );
}

/** N19 "Bất ngờ": a sure bet that the run proved wrong, with the run's own evidence. */
function Surprise({ p }: { p: Prediction }) {
  return (
    <div className="mt-3 rounded-md border border-warning bg-warning-tint p-4 text-sm">
      <p className="flex items-center gap-2 text-base font-semibold">
        <AlertIcon className="size-4 shrink-0" />
        Bất ngờ ở câu #{p.c.n}
      </p>
      <p className="mt-1">
        Bạn chắc câu này sẽ {said(p.pass)}, nhưng nó {said(!p.pass)}.
      </p>
      <p className="mt-1">Bằng chứng từ lượt chạy: {evidenceText(p.c)}.</p>
      <a
        href={`#cau-${p.c.n}`}
        // Body colour, not brand: the brand tone is not checked against the warning tint.
        className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        Xem bằng chứng ở câu #{p.c.n}
      </a>
    </div>
  );
}

/**
 * One reason of the menu. Its card opens under the row, outside the label: inside it the card's
 * text would become the radio's name, and a tap on the card would pick the reason.
 */
function Reason({
  parts,
  checked,
  disabled,
  name,
  onPick,
}: {
  parts: Parameters<typeof TermParts>[0]["parts"];
  checked: boolean;
  disabled: boolean;
  name: string;
  onPick: () => void;
}) {
  const [host, setHost] = useCardHost();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-disabled:cursor-default">
        <input
          type="radio"
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onPick}
          className="size-5 shrink-0 accent-brand"
        />
        <span>
          <TermParts parts={parts} host={host} />
        </span>
      </label>
      <div ref={setHost} />
    </div>
  );
}

/**
 * "Vì sao câu #N sai?" (L1 §11): a choice before the diagnosis; a wrong one costs nothing.
 * The answer is `options[0]`; `turn` rotates the order so it is not always in the same place.
 * The caller passes the seed because the budget menu has no case to turn with: seeded with 0
 * it left the answer first every single time, which is the one thing the menu must not do.
 */
export function WhyMenu({
  c,
  menu,
  turn,
  onAnswer,
  onSkip,
}: {
  c: CaseView | null;
  menu: Menu;
  /** Rotation seed; any non-negative integer that varies between menus. */
  turn: number;
  /** The stable index into `menu.options` the player picked -- never the rotated display slot. */
  onAnswer: (index: number) => void;
  onSkip: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<number | null>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (choice !== null) feedback.current?.focus();
  }, [choice]);
  const size = menu.options.length;
  const order = menu.options.map((_, i) => (i + turn) % size);
  // No word is marked before the pick: a word is marked once, at its first mention in the options'
  // own order, and `options[0]` is the answer, so a dotted underline would point at it. After the
  // pick the answer is shown anyway, and the words are marked on the menu as a whole.
  const reasons = choice === null ? null : splitTerms(menu.options, WHY_TERMS);
  return (
    <fieldset className="mt-3 max-w-prose rounded-md border border-line p-4">
      <legend className="px-1 font-semibold">
        {c ? `Vì sao câu #${c.n} sai?` : "Vì sao lượt này vượt ngân sách?"}
      </legend>
      <p className="text-sm text-fg-muted">
        Chọn một lý do rồi xem chẩn đoán. Chọn sai cũng không sao.
      </p>
      <div className="mt-2 space-y-1">
        {order.map((i) => (
          <Reason
            key={i}
            parts={reasons?.[i] ?? [menu.options[i] ?? ""]}
            name={id}
            checked={choice === i}
            disabled={choice !== null}
            onPick={() => {
              setChoice(i);
              onAnswer(i);
            }}
          />
        ))}
      </div>
      {choice === null ? (
        <button type="button" onClick={onSkip} className={buttonClass("inline", "mt-2")}>
          Xem chẩn đoán luôn
        </button>
      ) : (
        <p ref={feedback} tabIndex={-1} className="mt-2 text-sm font-semibold">
          {choice === 0 ? "Đúng lý do." : `Chưa đúng. Lý do là: ${menu.options[0]}.`}
        </p>
      )}
    </fieldset>
  );
}
