import { ChevronDownIcon } from "~/components/ui/icons";

import { Blade } from "../Blade";
import { CitationLedger } from "../CitationLedger";
import { ContextBin } from "../ContextBin";
import { runStamp, stepStatusText } from "../copy";
import { factOf } from "../facts";
import { packerSaw } from "../ledger";
import type { BenchRunView, StepView } from "../run";
import { Stamps } from "../Stamps";
import { StarDome } from "../StarDome";
import { FactView } from "./FactView";

/** What the blade cut for this run; the same for every one of its cases. */
export function Ingestion({ view, node }: { view: BenchRunView; node: string }) {
  const { run, gold } = view;
  const info = run.ingestion.find((item) => item.node === node);
  if (!info) return null;
  return (
    <Blade
      variant={info.variant}
      chunks={info.chunks}
      avgTokens={info.avg_tokens}
      // Only a case allowed to show its gold may show that its gold was cut in half.
      split={(gold?.visible && gold.flags.includes("ret.boundary_split")) ?? false}
      stamp={runStamp(run)}
    />
  );
}

/** What a block did for the case being followed: its status, its picture and its numbers (§7). */
export function StepState({
  view,
  step,
  node,
  toy,
}: {
  view: BenchRunView;
  step: StepView;
  node: string;
  toy: string;
}) {
  const { run, followed, gold } = view;
  const { facts = [] } = step;
  const steps = Object.values(followed.steps);
  const ranked = packerSaw(followed.steps);
  // Whose measurement the figures say they are: the recorded log is not the player's (N4).
  const stamp = runStamp(run);
  // What the bin holds, from whichever node packed it: the model's own step cannot see it.
  const included =
    factOf(
      steps.flatMap((other) => other.facts ?? []),
      "pack",
    )?.included ?? [];
  const pulled = factOf(facts, "retrieved");
  const packed = factOf(facts, "pack");
  // Only a visible case carries its answer text at all; a hidden one never does.
  const said = factOf(facts, "llm");
  return (
    <div className="mt-3 border-t border-line pt-3 text-sm">
      <p className="font-semibold">{stepStatusText(step.status, step.ms)}</p>
      {step.summary && <p className="mt-1 max-w-prose text-fg-muted">{step.summary}</p>}
      {said?.answer !== undefined && gold?.visible !== false && (
        <Stamps answer={said.answer} included={included} stamp={stamp} />
      )}
      {said && (
        <CitationLedger
          caseRole={followed.role}
          ranked={ranked}
          included={included}
          cited={said.cited_ids}
          gold={gold}
        />
      )}
      {packed && (
        <ContextBin
          tokens={packed.tokens}
          included={packed.included}
          dropped={packed.dropped}
          ranked={ranked}
          // What the provider charged for this case's prompt; the packer's own step has no usage.
          promptTokens={
            steps.find(({ block }) => block === "llm" || block === "action_llm")?.tokens?.in ?? null
          }
          stamp={stamp}
        />
      )}
      {pulled && (
        <StarDome
          items={pulled.items}
          goldChunks={gold?.chunks ?? []}
          goldRank={gold?.ranks[node] ?? null}
          showGold={gold?.visible ?? false}
        />
      )}
      {facts.length > 0 && (
        <details className="group mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1 font-semibold text-brand">
            Xem số liệu<span className="sr-only"> của {toy}</span>
            <ChevronDownIcon />
          </summary>
          <div className="space-y-3">
            {facts.map((fact, index) => (
              <FactView key={index} fact={fact} step={step} gold={gold} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
