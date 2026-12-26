import { Fragment, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { isAllowed, isDesk } from "./bench";
import { DESK_VI, TOY, vaiVi } from "./copy";
import { MachineMap } from "./MachineMap";
import type { BlockState } from "./run";
import type { BlockType } from "./schema";
import { hasControls, slotId, slotTargets } from "./slot/focus";
import { Slot, slotState, type SlotContext } from "./slot/Slot";

/** One slot, or two side by side, then whose output goes on to the next row. */
type Row = readonly [slots: readonly BlockType[], from?: BlockType | "branch"];

/** Every slot in the order the question meets it. */
const LIBRARY: readonly Row[] = [
  [["input"], "input"],
  [["corpus", "chunker"], "chunker"],
  [["vector_search", "bm25_search"], "vector_search"],
  [["fusion"], "fusion"],
  [["rerank"], "rerank"],
  [["context_packer"], "context_packer"],
  [["llm"], "llm"],
  [["output"]],
];
/** At the desk, what the slip asks for goes past the bell to the refund desk. */
const DESK: readonly Row[] = [
  [["input"], "input"],
  [["pattern_guard"], "pattern_guard"],
  [["injection_classifier"], "injection_classifier"],
  [["action_llm"], "branch"],
  [["human_approval", "tool_refund"], "action_llm"],
  [["output"]],
];

interface BenchProps extends SlotContext {
  locked: boolean;
  saved: boolean;
  discarded: boolean;
  /**
   * Where the machine is drawn: an element above both page columns, so it spans the page. The
   * bench keeps its state either way (a portal). Absent, the machine sits at the bench's head.
   */
  machineHost?: HTMLElement | null;
}

export function BenchSection({ locked, saved, discarded, machineHost, ...context }: BenchProps) {
  const { env, bench, onChange, highlight, view } = context;
  const { level, blocks } = env;
  const desk = isDesk(level);
  const rows = (desk ? DESK : LIBRARY).map(
    ([slots, from]) => [slots.filter((type) => isAllowed(level, type)), from] as const,
  );
  const notOpened = (["vector_search", "bm25_search", "fusion", "rerank"] as const)
    .filter((type) => !desk && !isAllowed(level, type))
    .map((type) => TOY[type].name);
  // One toy open at a time: the machine is the overview, the open slot its knobs and evidence.
  // A level opens on the first toy it lets the player turn.
  const [picked, setPicked] = useState<BlockType | null>(
    () =>
      highlight ?? rows.flatMap(([slots]) => slots).find((type) => hasControls(env, type)) ?? null,
  );
  // A hint or a diagnosis lights a slot to send the hand there: that slot opens, in the same
  // render, so the page's focus request finds its knob already drawn.
  const [seen, setSeen] = useState(highlight);
  if (highlight !== seen) {
    setSeen(highlight);
    if (highlight) setPicked(highlight);
  }
  // A toy pressed on the machine opens its slot, then takes the hand to its first control.
  const [focusTo, setFocusTo] = useState<{ type: BlockType; n: number } | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    const target = slotTargets(env, focusTo.type)
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((el) => el !== null);
    document.getElementById(slotId(env, focusTo.type))?.scrollIntoView({ block: "start" });
    target?.focus({ preventScroll: true });
  }, [focusTo, env]);
  const open = (type: BlockType) => {
    setPicked(type);
    setFocusTo((last) => ({ type, n: (last?.n ?? 0) + 1 }));
  };
  const states = Object.fromEntries(
    (Object.keys(blocks) as BlockType[]).map((type) => [type, slotState(context, type)]),
  ) as Record<BlockType, BlockState>;
  const graded = view?.followed.graded;

  const machine = (
    <div className="mt-5 vg-card p-4">
      <MachineMap
        env={env}
        bench={bench}
        onChange={onChange}
        onOpen={open}
        onPick={setPicked}
        disabled={locked}
        states={states}
        highlight={highlight}
        answer={graded?.counted === true ? (graded.passed ? "pass" : "fail") : null}
        view={view}
      />
    </div>
  );

  return (
    <section aria-labelledby="wb-bench-title">
      <h2
        id="wb-bench-title"
        tabIndex={-1}
        className="font-display text-2xl font-bold tracking-tight"
      >
        Bàn thợ
      </h2>
      <p className="mt-1 max-w-prose text-fg-muted">
        Gắn, tháo và chỉnh từng món. Mỗi lần mở ca, trợ lý chạy thật trên mọi câu của tối nay.
      </p>
      <div className="mt-2 max-w-prose space-y-1 text-sm text-fg-muted">
        {notOpened.length > 0 && <p>Chưa mở ở màn này: {notOpened.join(", ")}.</p>}
        {discarded && (
          <p>Cấu hình đã lưu không còn hợp với màn này nên bàn thợ dùng cấu hình khởi đầu.</p>
        )}
        {saved && <p>Đã lưu cấu hình trên máy này.</p>}
        {locked && <p className="font-semibold text-fg">Bàn thợ khóa trong lúc chạy.</p>}
      </div>
      {view && (
        <p className="mt-4 flex flex-wrap gap-x-3 rounded-sm bg-brand-tint px-3 py-2 text-sm">
          <span className="font-semibold">
            Đang theo dõi: câu #{view.followed.n} · {vaiVi(view.followed.vai)}
          </span>
          {/* Below lg the case table sits under the whole bench. */}
          <a href="#wb-cases-title" className="text-brand underline underline-offset-4">
            Đổi câu ở bảng câu
          </a>
        </p>
      )}

      {machineHost ? createPortal(machine, machineHost) : machine}

      <fieldset disabled={locked} className="mt-5 min-w-0">
        <legend className="sr-only">Các món trên bàn thợ</legend>
        {rows.map(
          ([slots, from]) =>
            slots.length > 0 && (
              <Fragment key={slots[0]}>
                {/* Two closed slots are as tall as each other; an open one does not stretch the other. */}
                <div
                  className={`grid grid-cols-1 gap-3 sm:has-data-[slot-open=true]:items-start ${slots.length > 1 ? "sm:grid-cols-2" : ""}`}
                >
                  {slots.map((type) => (
                    <Slot
                      key={type}
                      type={type}
                      {...context}
                      open={picked === type}
                      onPick={() => setPicked(type)}
                    />
                  ))}
                </div>
                {from && (
                  <Connector
                    label={
                      from === "branch"
                        ? DESK_VI.branch
                        : (Object.values(blocks[from].outputs)[0]?.type_vi ?? "")
                    }
                  />
                )}
              </Fragment>
            ),
        )}
      </fieldset>
    </section>
  );
}

function Connector({ label }: { label: string }) {
  return (
    <div aria-hidden="true" className="flex h-8 items-center gap-3 pl-6">
      <span className="h-full w-0.5 bg-line" />
      <span className="text-xs text-fg-muted">{label}</span>
    </div>
  );
}
