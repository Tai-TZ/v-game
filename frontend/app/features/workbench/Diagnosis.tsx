import { buttonClass } from "~/components/ui/button";

import type { Env } from "./bench";
import { blockedPhrase, diagnosisTarget, groupDiagnosis, knobName, TOY } from "./copy";
import { rich } from "./rich";
import type { RunView } from "./run";
import type { BlockType, Graph, RunReport } from "./schema";
import { hasControls } from "./slot/focus";

const LINK = "font-semibold text-brand underline underline-offset-4";

/** What went wrong, one card per cause: the cases it hit, and the way to the toy that caused it. */
export function Diagnosis({
  env,
  run,
  report,
  gold,
  runGraph,
  graph,
  onFocusSlot,
}: {
  env: Env;
  run: RunView;
  report: RunReport;
  /** The gold of the sample cases alone. */
  gold: RunReport["gold"];
  /** The graph this run used. */
  runGraph: Graph | null;
  /** The bench now: a lesson on a detached slot says the move ("Thử gắn …"). */
  graph: Graph;
  onFocusSlot: (type: BlockType, param?: string, phrase?: string | null) => void;
}) {
  return (
    <ul aria-labelledby="wb-diagnosis-title" className="mt-3 max-w-prose space-y-3">
      {groupDiagnosis(report.diagnosis).map((group) => {
        const [first, ...rest] = group.cases.flatMap(
          (id) => run.cases.find((item) => item.id === id) ?? [],
        );
        const target = diagnosisTarget(env, group, gold, runGraph);
        // The blocked customer's lesson opens the very phrase that stopped them.
        const phrase = group.flag === "guard.blocked_benign" && first ? blockedPhrase(first) : null;
        const slot = target && hasControls(env, target.slot) ? target : null;
        const attached = graph.nodes.some((node) => node.type === slot?.slot);
        return (
          <li key={group.flag} className="vg-card border-l-[3px] border-l-brand p-3">
            <p>{rich(group.message_vi)}</p>
            {slot?.why && <p className="mt-1 text-sm">{slot.why}</p>}
            {rest.length > 0 && (
              <p className="mt-1 text-sm">
                Cùng lỗi ở{" "}
                {rest.map((c, index) => (
                  <span key={c.id}>
                    {index > 0 && ", "}
                    <a href={`#cau-${c.n}`} className={LINK}>
                      câu #{c.n}
                    </a>
                  </span>
                ))}
                .
              </p>
            )}
            {(first ?? slot) && (
              <div className="mt-1 flex flex-wrap gap-x-5">
                {first && (
                  <a
                    href={`#cau-${first.n}`}
                    className={`inline-flex min-h-11 items-center text-sm ${LINK}`}
                  >
                    Xem câu #{first.n}
                  </a>
                )}
                {slot && (
                  <button
                    type="button"
                    onClick={() => onFocusSlot(slot.slot, slot.param, phrase)}
                    className={buttonClass("inline")}
                  >
                    {phrase
                      ? `Xem cụm «${phrase}»`
                      : attached
                        ? `Xem ở ${knobName(slot.slot, slot.param)}`
                        : `Thử gắn ${TOY[slot.slot].name}`}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
