import { CheckIcon } from "~/components/ui/icons";
import { PROJECTOR_VI } from "~/features/workbench/copy";

/**
 * One answer per line under its big letter, as the room raises its hands. Once the teacher opens
 * the run, `answer` (an index into `options`) is the true one: its letter takes a heavy frame and
 * the line says "Đáp án" in words, with a tick, so it reads without colour from the back row.
 */
export function Hands({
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
