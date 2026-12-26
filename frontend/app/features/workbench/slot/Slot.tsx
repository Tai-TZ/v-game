import type { ReactNode } from "react";

import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashIcon,
  ClockIcon,
  CrossIcon,
  LockIcon,
  PlayIcon,
  RotateCwIcon,
} from "~/components/ui/icons";
import { TOY_TERM, TYPE_TERM } from "~/features/glossary/placements";
import { Term, useCardHost } from "~/features/glossary/Term";

import {
  domain,
  isAllowed,
  isLocked,
  isOptional,
  nodeIds,
  setAttached,
  slotParams,
  type Bench,
  type Env,
  type SlotType,
} from "../bench";
import { BLOCK_STATE_VI, TOY, toyName } from "../copy";
import type { Passage } from "../facts";
import { Grade } from "../Grade";
import type { Preview } from "../preview";
import { rich } from "../rich";
import {
  blockState,
  type BenchRun,
  type BenchRunView,
  type BlockState,
  type StepView,
} from "../run";
import type { BlockType, Graph, Issue, PublicLevel } from "../schema";
import { StarDome } from "../StarDome";
import { Strip } from "../Strip";
import { fixFor } from "../validate";
import { articleStrip, focusArticle, variantKey, type VizData } from "../vizData";
import { slotId } from "./focus";
import { Knobs } from "./Knobs";
import { Ingestion, StepState } from "./StepState";

/** What every slot of the bench is drawn from. */
export interface SlotContext {
  env: Env;
  bench: Bench;
  /** The graph the bench sends (for the next step of each error). */
  graph: Graph;
  onChange: (next: Bench) => void;
  issues: readonly Issue[];
  highlight: BlockType | null;
  view: BenchRunView | null;
  /** The bench against the run on show (N6 slot states). */
  benchRun: BenchRun;
  /** What the bench would pull right now; drawn when no run step covers the slot. */
  preview: Preview | null;
  /** N22: the static per-variant data, for the chunker's strip. Null when it did not load. */
  viz: VizData | null;
  /** The sample case the strip follows, so it can pick the article the search favours. */
  vizCase: string | null;
  /** N17: the one-line note of each toy touched for the first time on this browser. */
  tips?: Partial<Record<BlockType, string>>;
}

/** N6 state of one slot for the followed case: the slot's chip and the map's tile agree. */
export function slotState({ env, view, benchRun }: SlotContext, type: BlockType): BlockState {
  return blockState(benchRun, view?.followed.steps[nodeIds(env.level)[type]], {
    started: (view?.run.cases.length ?? 0) > 0,
    ingest: type === "corpus" || type === "chunker",
    failedAnswer: type === "output" && wrong(view),
  });
}

/** The case being followed counts, and its answer is wrong. */
const wrong = (view: BenchRunView | null) =>
  view?.followed.graded?.counted === true && !view.followed.graded.passed;

/**
 * One toy's place on the bench. Closed, it is one line: the toy, its state, the verdict of the
 * answer board and anything the validator says, which must never hide behind a closed slot. An
 * optional toy that is not attached leaves a dashed socket with its switch.
 */
export function Slot({
  type,
  open,
  onPick,
  ...context
}: SlotContext & { type: BlockType; open: boolean; onPick: () => void }) {
  const { env, bench, onChange, view, highlight } = context;
  const { level } = env;
  const id = nodeIds(level)[type];
  const titleId = `${slotId(env, type)}-title`;
  const params = slotParams(env, bench, type);
  const toy = toyName(type, params);
  const step = view?.followed.steps[id];
  const lit = highlight === type;
  const socket = isOptional(type) && !bench.attached[type];
  const look = socket
    ? `border-dashed ${lit ? "border-brand" : "border-line-strong"}`
    : `border-b-4 ${frame(step, lit, type === "output" && wrong(view))}`;
  const verdict = type === "output" && view?.followed.graded && <Grade c={view.followed} />;
  const issues = (
    <SlotIssues
      env={env}
      graph={context.graph}
      issues={context.issues.filter((issue) => issue.node === id)}
    />
  );
  return (
    <section
      id={slotId(env, type)}
      aria-labelledby={titleId}
      data-slot-open={open}
      className={`rounded-md border-2 ${look} ${open ? "p-4" : "px-4 py-2"}`}
    >
      <SlotHead titleId={titleId} toy={toy} type={type} env={env}>
        {!socket && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {isLocked(level, type) && (
              <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                <LockIcon className="size-3.5 shrink-0" />
                Khóa ở màn này
              </span>
            )}
            <StateChip state={slotState(context, type)} />
            {!open && (
              <button
                type="button"
                aria-expanded={false}
                aria-label={`Mở ${toy}`}
                onClick={onPick}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand"
              >
                Mở
                <ChevronDownIcon />
              </button>
            )}
          </span>
        )}
      </SlotHead>
      {socket ? (
        <>
          <AttachSwitch
            toy={toy}
            on={false}
            onToggle={() => {
              onChange(setAttached(bench, type, true));
              onPick();
            }}
          />
          {open && (
            <p className="mt-1 max-w-prose text-sm text-fg-muted">{without(env, bench, type)}</p>
          )}
          {issues}
        </>
      ) : !open ? (
        <>
          {verdict}
          {issues}
        </>
      ) : (
        <>
          {isOptional(type) && (
            <AttachSwitch toy={toy} on onToggle={() => onChange(setAttached(bench, type, false))} />
          )}
          {/* N17: said where the hand already is, once; nothing to dismiss and nothing in the way. */}
          {context.tips?.[type] && (
            <p data-first-touch={type} className="mt-2 max-w-prose text-sm chieu:hidden">
              {context.tips[type]}
            </p>
          )}
          {verdict}
          {type === "corpus" && (
            <p className="mt-2 text-sm">
              Kho:{" "}
              {level.corpus.map((doc, index) => (
                <span key={doc}>
                  {index > 0 && ", "}
                  <code className="font-mono text-xs">{doc}</code>
                </span>
              ))}
            </p>
          )}
          <Knobs env={env} bench={bench} type={type} onChange={onChange} />
          {type === "chunker" && (
            <>
              {view && <Ingestion view={view} node={id} />}
              {/* N22: free, and before any run -- the blade's real cuts through the article the
                  search currently favours. It answers "what did I just do to Điều 12" while the
                  knob is still under the hand, the only moment the answer teaches anything. */}
              <ChunkerStrip env={env} params={params} viz={context.viz} caseId={context.vizCase} />
            </>
          )}
          {issues}
          {view && step ? (
            <StepState view={view} step={step} node={id} toy={toy} />
          ) : (
            <PreviewDome
              level={level}
              items={context.preview?.[id]?.items}
              caseId={context.vizCase}
            />
          )}
        </>
      )}
    </section>
  );
}

/** What the assistant does without this toy. */
function without(env: Env, bench: Bench, type: SlotType): string | undefined {
  const drawers = isAllowed(env.level, "bm25_search") && bench.attached.bm25_search;
  return type === "vector_search" && !drawers
    ? "Không có khe truy xuất nào: thùng chỉ có câu hỏi."
    : WITHOUT[type];
}

const WITHOUT: Partial<Record<SlotType, string>> = {
  vector_search: "Không tìm theo nghĩa.",
  bm25_search: "Không tìm theo từ khóa.",
  fusion: "Không gộp: các danh sách đổ thẳng vào bước sau.",
  rerank: "Không xếp hạng lại.",
};

const WARN = new Set(["timeout", "cancelled", "budget"]);
const DANGER = new Set(["llm_error", "index_error"]);

function frame(step: StepView | undefined, lit: boolean, failed: boolean): string {
  // The lamp of a diagnosis ("Xem ở …") wins over the run state until the next edit.
  // Filled: a finished step's green ring looks the same as a brand ring in the town theme.
  if (lit) return "border-brand ring-2 ring-brand bg-brand-tint";
  // The answer board of a failed case: every step can be "Xong" while the answer is wrong.
  if (failed) return "border-danger bg-surface";
  if (step?.state === "running") return "border-brand bg-surface";
  if (!step) return "border-edge bg-surface";
  if (step.status === "ok") return "border-success bg-surface";
  if (step.status && WARN.has(step.status)) return "border-warning bg-warning-tint";
  if (step.status && DANGER.has(step.status)) return "border-danger bg-danger-tint";
  return "border-warning bg-surface";
}

/** Each N6 state has its own icon and colour token besides its words. */
const STATE_LOOK: Readonly<
  Record<BlockState, { Icon: (props: { className?: string }) => ReactNode; tone: string }>
> = {
  idle: { Icon: CircleDashIcon, tone: "border-line-strong text-fg-muted" },
  stale: { Icon: RotateCwIcon, tone: "border-dotted border-warning text-warning" },
  queued: { Icon: ClockIcon, tone: "border-line-strong text-fg-muted" },
  running: { Icon: PlayIcon, tone: "border-brand text-brand" },
  passed: { Icon: CheckIcon, tone: "border-success text-success" },
  error: { Icon: CrossIcon, tone: "border-dashed border-danger text-danger" },
};

/** Words in the text colour; the border and the icon carry the state's colour. */
export function StateChip({ state }: { state: BlockState }) {
  const { Icon, tone } = STATE_LOOK[state];
  return (
    <span
      data-state={state}
      className={`inline-flex items-center gap-1 rounded-sm border bg-surface px-1.5 py-0.5 text-xs font-semibold ${tone}`}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="text-fg">
        <span className="sr-only">Trạng thái khối: </span>
        {BLOCK_STATE_VI[state]}
      </span>
    </span>
  );
}

function SlotHead({
  titleId,
  toy,
  type,
  env,
  children,
}: {
  titleId: string;
  toy: string;
  type: BlockType;
  env: Env;
  children: ReactNode;
}) {
  // The toy's card opens under the type label, not inside the heading: the heading names the
  // slot (aria-labelledby), so the card's text must stay out of it.
  const [host, setHost] = useCardHost();
  const named = (term: string | undefined, name: string) =>
    term ? (
      <Term id={term} host={host}>
        {name}
      </Term>
    ) : (
      name
    );
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <div className="min-w-0">
        <h3 id={titleId} className="text-base font-bold">
          {/* Bập bênh (the fusion toy of method alpha) is not Phễu: only the slot's own toy has
              a card. */}
          {named(toy === TOY[type].name ? TOY_TERM[type] : undefined, toy)}
        </h3>
        <p className="text-xs text-fg-muted">
          {named(TYPE_TERM[type], env.blocks[type].name_vi)} ·{" "}
          <code className="font-mono">{type}</code>
        </p>
        <div ref={setHost} />
      </div>
      {children}
    </div>
  );
}

function AttachSwitch({ toy, on, onToggle }: { toy: string; on: boolean; onToggle: () => void }) {
  return (
    <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={onToggle}
        className="size-5 shrink-0 accent-brand"
      />
      Gắn {toy}
    </label>
  );
}

function SlotIssues({ env, graph, issues }: { env: Env; graph: Graph; issues: readonly Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="mt-3 max-w-prose space-y-1">
      {/* Keyed by position: the validator repeats a line once per list (two G06 "5 > 3"), and
          duplicate keys leave ghost rows behind. The rows hold no state. */}
      {issues.map((issue, index) => (
        <li
          key={index}
          className={`flex gap-2 text-sm ${issue.severity === "error" ? "text-danger" : "text-fg-muted"}`}
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            {issue.severity === "error" && <span className="sr-only">Lỗi: </span>}
            {rich(issue.message_vi)} {fixFor(env, graph, issue)?.hint}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** N22: the strip of whichever article this chunker's search currently favours. */
function ChunkerStrip({
  env,
  params,
  viz,
  caseId,
}: {
  env: Env;
  params: Readonly<Record<string, unknown>>;
  viz: VizData | null;
  caseId: string | null;
}) {
  if (viz === null || caseId === null) return null;
  // Only where the blade can actually be moved. L1 and L3 lock the chunker and fix all four of
  // its knobs, so the strip there would be a picture of a knob that cannot turn -- and it would
  // never change, which is the one thing it exists to do (N22 is "dải đoạn ở L2").
  const turnable = (["strategy", "chunk_size", "overlap_pct"] as const).some(
    (name) => domain(env, "chunker", name)?.kind !== "fixed",
  );
  if (isLocked(env.level, "chunker") || !turnable) return null;
  const variant = variantKey(params);
  const ref = variant && focusArticle(viz, variant, caseId);
  const strip = ref && articleStrip(viz, variant, ref.docId, ref.dieu);
  return strip && <Strip strip={strip} variant={variant} />;
}

/**
 * What the search would pull as the bench stands: this slot has no step of a run yet, or the
 * bench has moved on from the run. It says which sample question it was drawn for. Without that
 * L3's dome reads as ignoring the sample on screen: it pulls Điều 53 for "Điều 47 khoản 2 quy
 * định gì?" -- the lesson -- and nothing says that the stars answer that question.
 */
function PreviewDome({
  level,
  items,
  caseId,
}: {
  level: PublicLevel;
  items: readonly Passage[] | undefined;
  caseId: string | null;
}) {
  if (!items) return null;
  // Silent for a case the level does not show.
  const index = level.visible_cases.findIndex((c) => c.id === caseId);
  const sample = level.visible_cases[index];
  return (
    <>
      {sample && items.length > 0 && (
        <p data-preview-case={sample.id} className="mt-2 max-w-prose text-xs text-fg-muted">
          Xem trước cho câu mẫu #{index + 1}: {sample.question}
        </p>
      )}
      <StarDome items={items} goldChunks={[]} goldRank={null} showGold={false} />
    </>
  );
}
