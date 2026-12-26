import { CheckIcon, CrossIcon } from "~/components/ui/icons";

import { CRITERIA_VI, LABEL_VI, outcomeText, shownLabels } from "./copy";
import type { CaseView } from "./run";

/** Outcome badge, criteria chips and labels of a graded case (§7, §8.6). */
export function Grade({
  c,
  outcome = true,
}: {
  c: CaseView;
  /** False where a heading already says the outcome: a results tile (plan v0.7 3.2). */
  outcome?: boolean;
}) {
  const graded = c.graded;
  const tone = !graded?.counted
    ? "bg-subtle"
    : graded.passed
      ? "bg-success-tint"
      : "bg-danger-tint";
  return (
    <>
      {outcome && (
        <p className={`mt-2 inline-block rounded-sm px-2 py-0.5 text-sm font-semibold ${tone}`}>
          {outcomeText(c)}
        </p>
      )}
      {graded && (
        <ul className="mt-2 flex flex-wrap gap-1" aria-label="Tiêu chí">
          {Object.entries(graded.criteria).map(([name, ok]) => (
            <li
              key={name}
              className="inline-flex items-center gap-1 rounded-sm border border-line px-2 py-0.5 text-xs"
            >
              {ok ? (
                <CheckIcon className="size-3.5 shrink-0 text-success" />
              ) : (
                <CrossIcon className="size-3.5 shrink-0 text-danger" />
              )}
              <span className="sr-only">{ok ? "Đạt" : "Trượt"}: </span>
              {CRITERIA_VI[name] ?? name}
            </li>
          ))}
          {shownLabels(graded.labels).map((label) => (
            <li key={label} className="rounded-sm bg-subtle px-2 py-0.5 text-xs">
              {LABEL_VI[label] ?? label}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
