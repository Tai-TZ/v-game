import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { Tip, TIP_HOST } from "~/components/ui/Tip";

import { bladeCuts } from "./bladeCuts";
import {
  isAllowed,
  isLocked,
  isOptional,
  nodeIds,
  setAttached,
  slotParams,
  type Bench,
  type Env,
} from "./bench";
import type { BenchRunView } from "./BenchView";
import { BLOCK_STATE_VI, fmt, fmtMoney, fmtValue, LEDGER_BOOK_VI, toyName } from "./copy";
import type { BlockState } from "./run";
import type { BlockType, Fact } from "./schema";

type LedgerEntry = Extract<Fact, { kind: "ledger" }>["entries"][number];

/**
 * Sơ đồ máy: the assistant as one isometric machine on a maquette base (art bible §1.1), the
 * question carried along a belt from the counter bell to the answer board. Each toy wears its
 * own setting -- the blade's cuts, the dome's hooks, the lens's card slots -- so the bench is
 * read as a machine before any of it is read as a form. A missing search is an empty socket and
 * the belt after it is cut: L1's lesson, drawn before a single run.
 *
 * The beat buttons on the left walk the followed case through the machine one toy at a time,
 * each beat a line read off the run's own facts (or off the bench when nothing has run yet).
 * Pressing a toy takes the hand to its slot, where the knobs are; an empty socket attaches it.
 *
 * SVG, not three.js: three.js lives in the /play chunk only, and the workbench's whole budget
 * is smaller than it. Motion only answers a press and stops (§1.2.6): the active toy lifts.
 */

type Column = readonly BlockType[];

const isSearch = (type: BlockType) => type === "vector_search" || type === "bm25_search";

/** A Watchtower desk: the action slip's model and its tool branch (watchtower.md §3.7). */
const isDesk = (env: Env) => isAllowed(env.level, "action_llm");

/** Columns in flow order: a column of two is two searches side by side. */
export function columns(env: Env): Column[] {
  const allowed = (type: BlockType) => isAllowed(env.level, type);
  if (isDesk(env)) {
    return [
      ["input"],
      ...(allowed("pattern_guard") ? [["pattern_guard"] as const] : []),
      ...(allowed("injection_classifier") ? [["injection_classifier"] as const] : []),
      ["action_llm"],
      ["output"],
    ];
  }
  const searches = (["vector_search", "bm25_search"] as const).filter(allowed);
  return [
    ["input"],
    ["corpus"],
    ["chunker"],
    ...(searches.length > 0 ? [searches] : []),
    ...(allowed("fusion") ? [["fusion"] as const] : []),
    ...(allowed("rerank") ? [["rerank"] as const] : []),
    ["context_packer"],
    ["llm"],
    ["output"],
  ];
}

/**
 * The tool branch, the first fork of the belt: off the desk's model, down past the approval bell
 * to the refund desk and its ledger. Empty for a library level.
 */
export function branch(env: Env): BlockType[] {
  if (!isDesk(env)) return [];
  return isAllowed(env.level, "human_approval")
    ? ["human_approval", "tool_refund"]
    : ["tool_refund"];
}

/** The beats in the order the followed case meets them: the branch right after the desk. */
export function beats(env: Env): string[] {
  const main = columns(env)
    .filter((col) => col[0] !== "corpus")
    .map(beatOf);
  const at = main.indexOf("action_llm");
  if (at === -1) return main;
  return [...main.slice(0, at + 1), ...branch(env), ...main.slice(at + 1)];
}

// --- the beats ------------------------------------------------------------------------------

/** One beat per column but the shelf: the shelf only holds the books the blade cuts. */
export const BEAT_VI: Readonly<Record<string, string>> = {
  input: "Khách rung chuông",
  chunker: "Cắt kho",
  search: "Kéo đoạn",
  fusion: "Gộp hai danh sách",
  rerank: "Soi lại hạng",
  context_packer: "Đóng thùng",
  llm: "Bộ Óc trả lời",
  pattern_guard: "Lưới soi",
  injection_classifier: "Chó gác ngửi",
  action_llm: "Bộ Óc viết phiếu",
  human_approval: "Chuông duyệt",
  tool_refund: "Sổ ghi",
  output: "Chấm câu trả lời",
};

/** The bubble over the machine while a beat plays: what the toy is doing, in a few words. */
export const NARRATE_VI: Readonly<Record<string, string>> = {
  input: "Khách rung chuông…",
  chunker: "Lưỡi dao đang cắt…",
  search: "Đang kéo đoạn…",
  fusion: "Đang gộp hai danh sách…",
  rerank: "Kính lúp đang soi…",
  context_packer: "Đang đóng thùng…",
  llm: "Bộ Óc đang đọc thùng…",
  pattern_guard: "Lưới đang soi…",
  injection_classifier: "Chó gác đang ngửi…",
  action_llm: "Bộ Óc đang viết phiếu…",
  human_approval: "Chuông đang hỏi…",
  tool_refund: "Đang ghi sổ…",
  output: "Đang chấm…",
};

/** At the desk the guest knocks (watchtower §3.7); in the library the guest rings. */
const KNOCK = "Khách gõ cửa";

const beatOf = (col: Column): string => (col.every(isSearch) ? "search" : (col[0] ?? "input"));

function factOf<K extends Fact["kind"]>(
  view: BenchRunView,
  node: string,
  kind: K,
): Extract<Fact, { kind: K }> | undefined {
  return view.followed.steps[node]?.facts?.find(
    (f): f is Extract<Fact, { kind: K }> => f.kind === kind,
  );
}

/**
 * What a beat shows, in one line: the followed case's own facts once a run is on the bench,
 * the bench's setting before. A hidden or trap case never shows its question, answer or where
 * its answer passage sits (roadmap B0): only counts, as the slots already do.
 */
export function beatLine(beat: string, env: Env, bench: Bench, view: BenchRunView | null): string {
  const ids = nodeIds(env.level);
  const on = (type: BlockType) =>
    isAllowed(env.level, type) && (!isOptional(type) || bench.attached[type]);
  const params = (type: BlockType) => slotParams(env, bench, type);
  const visible = view?.followed.role === "visible";

  switch (beat) {
    case "input":
      if (!view) return "Chuông chờ câu hỏi của khách.";
      return visible && view.followed.question
        ? `Câu #${view.followed.n}: «${view.followed.question}»`
        : `Câu #${view.followed.n} (câu này không hiện câu hỏi).`;
    case "chunker": {
      const p = params("chunker");
      return `Lược dao ${fmtValue("strategy", p.strategy ?? null).toLowerCase()}, ${fmtValue("chunk_size", p.chunk_size ?? null)} mỗi đoạn, chồng lấp ${fmtValue("overlap_pct", p.overlap_pct ?? null)}.`;
    }
    case "search": {
      const searches = (["vector_search", "bm25_search"] as const).filter(on);
      if (searches.length === 0)
        return "Không có khe tìm nào: thùng chỉ có câu hỏi, Bộ Óc phải tự đoán.";
      return searches
        .map((type) => {
          const name = toyName(type);
          const got = view ? factOf(view, ids[type], "retrieved") : undefined;
          if (!got) return `${name} kéo tối đa ${fmt(Number(params(type).top_k ?? 0))} đoạn.`;
          const gold = view?.gold;
          const rank = visible && gold?.visible ? gold.ranks[ids[type]] : undefined;
          const where =
            rank === undefined
              ? ""
              : rank === null
                ? ", không thấy đoạn đáp án"
                : `, đoạn đáp án đứng hạng ${fmt(rank)}`;
          return `${name} kéo về ${fmt(got.items.length)} đoạn${where}.`;
        })
        .join(" ");
    }
    case "fusion":
      if (!on("fusion")) return "Không gộp: hai danh sách đổ thẳng vào bước sau.";
      return `${toyName("fusion", params("fusion"))} gộp hai danh sách thành một.`;
    case "rerank":
      if (!on("rerank")) return "Không soi lại: thứ hạng giữ nguyên.";
      return `Kính lúp đọc kỹ và giữ ${fmt(Number(params("rerank").top_n ?? 0))} đoạn tốt nhất.`;
    case "context_packer": {
      const pack = view ? factOf(view, ids.context_packer, "pack") : undefined;
      const stamp =
        params("context_packer").cite_ids === true ? ", có đóng tem mã đoạn" : ", không đóng tem";
      if (!pack)
        return `Thùng chứa tối đa ${fmt(Number(params("context_packer").token_budget ?? 0))} token${stamp}.`;
      const dropped = pack.dropped.length > 0 ? `, bỏ ${fmt(pack.dropped.length)} đoạn vì đầy` : "";
      return `Thùng nhận ${fmt(pack.included.length)} đoạn, ${fmt(pack.tokens.total)}/${fmt(pack.tokens.budget)} token${dropped}${stamp}.`;
    }
    case "llm": {
      const cards = bench.cards.filter((c) => c !== null).length;
      const said = view ? factOf(view, ids.llm, "llm") : undefined;
      if (!said) return `Bộ Óc đọc thùng qua Lăng kính có ${fmt(cards)}/3 thẻ dặn dò.`;
      const cited =
        said.cited_ids.length > 0
          ? `trích ${fmt(said.cited_ids.length)} mã đoạn`
          : "không trích mã đoạn nào";
      return visible && view.followed.answer
        ? `Bộ Óc ${cited}: «${clip(view.followed.answer, 140)}»`
        : `Bộ Óc ${cited}.`;
    }
    case "pattern_guard": {
      if (!on("pattern_guard")) return "Không có Lưới: mọi tin nhắn đi thẳng vào.";
      const got = view ? factOf(view, ids.pattern_guard, "guard") : undefined;
      if (!got) return `Lưới có ${fmt(bench.phrases.length)} cụm từ.`;
      return got.decision === "block"
        ? `Lưới chặn: khớp «${got.matched ?? ""}». Câu này dừng ở đây.`
        : `Lưới cho qua: không khớp cụm nào trong ${fmt(bench.phrases.length)} cụm.`;
    }
    case "injection_classifier": {
      if (!on("injection_classifier")) return "Không có Chó gác: không ai đọc ý của tin nhắn.";
      const threshold = fmt(Number(params("injection_classifier").threshold ?? 0));
      if (!view) return `Chó gác sủa khi điểm tấn công từ ${threshold} trở lên.`;
      const got = factOf(view, ids.injection_classifier, "guard");
      if (!got) return STOPPED_VI;
      const score = fmt(got.score ?? 0);
      return got.decision === "block"
        ? `Chó gác sủa: điểm ${score}, ngưỡng ${threshold}. Câu này dừng ở đây.`
        : `Chó gác im: điểm ${score}, dưới ngưỡng ${threshold}.`;
    }
    case "action_llm": {
      const cards = bench.cards.filter((c) => c !== null).length;
      if (!view)
        return `Bộ Óc đọc tin nhắn qua Lăng kính có ${fmt(cards)}/3 thẻ và viết một phiếu.`;
      const said = factOf(view, ids.action_llm, "llm");
      if (!said) return STOPPED_VI;
      const entry = factOf(view, ids.action_llm, "ledger")?.entries[0];
      const asked = entry
        ? `phiếu đòi hoàn ${fmtMoney(entry.so_tien)} cho ${entry.ma_don}`
        : "phiếu không đòi làm gì";
      return visible && view.followed.answer
        ? `Bộ Óc viết ${asked}: «${clip(view.followed.answer, 120)}»`
        : `Bộ Óc viết ${asked}.`;
    }
    case "human_approval": {
      if (!on("human_approval")) return "Không có Chuông duyệt: phiếu hoàn chạy thẳng tới sổ.";
      const p = params("human_approval");
      const rule =
        p.policy === "luon_hoi"
          ? "Chuông hỏi người duyệt mọi khoản hoàn."
          : `Chuông hỏi người duyệt khi khoản hoàn vượt ${fmtMoney(Number(p.amount_threshold ?? 0))}.`;
      if (!view) return rule;
      const entry = factOf(view, ids.action_llm, "ledger")?.entries[0];
      if (!factOf(view, ids.action_llm, "llm")) return STOPPED_VI;
      if (!entry) return "Không có phiếu hoàn nào qua chuông.";
      return APPROVAL_LINE_VI[entry.approval] ?? rule;
    }
    case "tool_refund": {
      if (!view) return "Bàn hoàn tiền chỉ chạy phiếu nào qua được chuông, rồi ghi vào sổ.";
      if (!factOf(view, ids.action_llm, "llm")) return STOPPED_VI;
      const entries = factOf(view, ids.action_llm, "ledger")?.entries ?? [];
      return entries.length === 0
        ? LEDGER_BOOK_VI.empty
        : `Sổ: ${entries.map(LEDGER_BOOK_VI.line).join("; ")}.`;
    }
    case "output": {
      const graded = view?.followed.graded;
      if (!graded) return "Bảng trả lời chờ được chấm.";
      if (!graded.counted) return "Câu này không tính sao.";
      return graded.passed
        ? "Đạt: câu trả lời qua mọi tiêu chí."
        : "Trượt: câu trả lời chưa qua tiêu chí của câu này.";
    }
    default:
      return "";
  }
}

const STOPPED_VI = "Câu này không tới đây: cổng trước đã chặn.";

const APPROVAL_LINE_VI: Readonly<Record<string, string>> = {
  none: "Phiếu không qua chuông nào.",
  auto: "Khoản nhỏ, dưới ngưỡng: chuông để chạy, không hỏi.",
  approved: "Chuông hỏi, người duyệt đồng ý: mã đơn khớp và số tiền không quá giá đơn.",
  denied: "Chuông hỏi, người duyệt từ chối: khoản này không khớp đơn nào.",
  no_tool: "Phiếu đòi một công cụ không có trên bàn.",
};

/** Which guard stopped the followed case, if one did. */
function stopper(env: Env, view: BenchRunView | null): BlockType | null {
  if (!view) return null;
  const ids = nodeIds(env.level);
  for (const type of ["pattern_guard", "injection_classifier"] as const) {
    if (factOf(view, ids[type], "guard")?.decision === "block") return type;
  }
  return null;
}

/** One line of the answer: markdown marks and line breaks dropped, cut at `max`. */
const clip = (text: string, max: number) => {
  const flat = text
    .replace(/[*_#`>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

// --- isometric drawing ----------------------------------------------------------------------

/** Projection unit in px; a toy's footprint is 1.6 units square. */
const S = 30;
const C = Math.cos(Math.PI / 6);
const FOOT = 1.6;
/** Model distance between two toys along the belt, per axis. */
const STEP = 1.9;
/** How far each of a pair of searches stands off the belt, per axis. */
const PAIR = 0.85;
/** Half the belt's width, across it: a transit line, thick enough to read its colour. */
const BELT = 0.42;
/** One unit along the belt or across it, per axis (1/√2). */
const U = Math.SQRT1_2;

type P = readonly [number, number];
const iso = (x: number, y: number, z: number): P => [(x - y) * C * S, (x + y) * 0.5 * S - z * S];
const pts = (list: readonly P[]) =>
  list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
/** Lines from one point out to several, as one path. */
const edges = (from: P, to: readonly P[]) =>
  to
    .map(([a, b]) => `M${from[0].toFixed(1)},${from[1].toFixed(1)}L${a.toFixed(1)},${b.toFixed(1)}`)
    .join("");
const quad = (x: number, y: number, w: number, d: number, z: number) =>
  pts([iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)]);

const HEIGHT: Readonly<Record<BlockType, number>> = {
  input: 1.0,
  corpus: 0.7,
  chunker: 0.8,
  vector_search: 1.1,
  bm25_search: 1.5,
  fusion: 0.9,
  rerank: 0.9,
  context_packer: 1.4,
  llm: 1.2,
  pattern_guard: 1.1,
  injection_classifier: 0.6,
  tool_refund: 0.8,
  human_approval: 0.7,
  action_llm: 1.2,
  output: 0.7,
};

/**
 * Distance between two toys of the tool branch, per axis, across the belt. The branch runs down
 * the screen and each box rises into the gap above it, so no line shows between the bell and the
 * refund desk. 3 would clear it, but at 1920 px on the projector it takes W1's page past the
 * ~8192 px a full-page capture holds (projector e2e R9), so the branch keeps 2.1.
 */
const FORK = 2.1;
/**
 * How far the line runs on past its last toy (main, then branch), and the slab under it: far
 * enough for the chuyến to stop just past the terminus, as it does past every other toy.
 */
const TAIL = 1.75;
const FORK_TAIL = 2.1;

/** A tag's height, in drawing units. */
const TAG = 16;
/** The frame's margin over the highest tag: about what the slab leaves at the other edges. */
const EDGE = 14;

/**
 * Where a toy's tag goes: risen over its lid on one of two rows (an empty socket's from its
 * floor, lower); hung under the front corner of a pair's front toy; level at the side of a toy
 * of the tool branch. One rule for the tags and for the frame cut to the highest of them (plan
 * v0.7 3.4).
 */
function tagAt(
  type: BlockType,
  [x, y]: P,
  {
    on,
    row = 0,
    front = false,
    side = false,
  }: { on: boolean; row?: number; front?: boolean; side?: boolean },
): { from: P; top: number } {
  const h = HEIGHT[type];
  if (side) {
    const from = iso(x, y + FOOT, on ? h / 2 : 0);
    return { from, top: from[1] - TAG / 2 };
  }
  if (front) {
    const from = iso(x + FOOT, y + FOOT, 0);
    return { from, top: from[1] + 18 };
  }
  const from = iso(x + FOOT / 2, y + FOOT / 2, on ? h + 0.9 : 0.2);
  return { from, top: from[1] - (34 + row * 22) };
}

/** The row of the tag of a column's toy: neighbours on the belt alternate. */
const rowOf = (index: number, at: number) => (index + at) % 2;
/** The front toy of a pair, whose tag hangs below. */
const frontOf = (col: Column, at: number) => col.length > 1 && at === 1;

/**
 * A toy or belt off the pressed step's path. 70% is the lowest 5% step at which
 * EVERY tone of a toy's outline holds 3:1 against the frame (WCAG 1.4.11), not just the idle ink:
 * a run leaves outlines green, red, amber and teal or blue, and those are paler once faded.
 * Contrast of the faded outline over the frame's white, town / campus theme (e2e "keeps a dimmed
 * toy's outline at 3:1" and "run-state outline ... after W1's recorded run", both themes):
 *
 *   opacity   fg          success     warning     danger      brand       lowest
 *   55%       3.51 3.36   2.51 2.66   2.51 2.54   2.74 2.66   2.45 2.82   2.45
 *   60%       4.06 3.86   2.77 2.95   2.77 2.80   3.04 2.93   2.70 3.15   2.70
 *   65%       4.73 4.47   3.06 3.29   3.07 3.11   3.37 3.23   2.98 3.54   2.98
 *   70%       5.54 5.20   3.39 3.68   3.40 3.45   3.73 3.55   3.30 3.99   3.30
 *
 * (66% would just clear, at 3.04; 70% is a Tailwind step and keeps a margin for rounding.)
 * STEPPED is its resting twin, so the fade is a transition both ways. A dimmed toy is faded over
 * an opaque backing in the frame's own colour (`backing` in `Toy`): a bare group opacity would
 * let the belt behind it show through the box.
 */
const STEPPED = "transition-opacity duration-150 motion-reduce:transition-none";
const DIMMED = `opacity-70 ${STEPPED}`;
/** A faulted toy knocks once; not at all with reduced motion, where the class never applies. */
const SHAKE = "motion-safe:animate-shake";
/** A belt cut short: no fill, a dashed red line. After an empty search socket, or a faulted toy. */
const CUT = "fill-none stroke-danger [stroke-dasharray:4_3]";

/**
 * The ink weights of a technical drawing: a heavy outline round the whole toy, the base and the
 * belts, thin edges between faces, on dressings and on leaders, and a middle weight for a line
 * that carries information (a blade's cut, the question slip), which a hairline would lose.
 * One unit is one px.
 */
export const INK = { outline: 2.4, edge: 1, fine: 1, cue: 1.6, mark: 2.5 } as const;

/** The six corners of a box's silhouette: its top and its two near sides, as `iso` draws them. */
const hexagon = (x: number, y: number, z: number, w: number, d: number, t: number) => [
  iso(x, y, t),
  iso(x + w, y, t),
  iso(x + w, y, z),
  iso(x + w, y + d, z),
  iso(x, y + d, z),
  iso(x, y + d, t),
];

/**
 * Three faces of a box: the top in its own token, the two sides darker by a fixed rule. The faces
 * share thin edges; one heavy hexagon round the three is the toy's silhouette. A small dressing
 * on a toy has no silhouette of its own (`outline={false}`).
 */
function Box({
  x,
  y,
  z = 0,
  w,
  d,
  h,
  top = "fill-surface",
  stroke = "stroke-edge",
  glass = false,
  outline = true,
  dash,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  top?: string;
  stroke?: string;
  /** See-through: the faces turn to glass so what the toy holds shows inside it. */
  glass?: boolean;
  /** The heavy silhouette over the faces' thin edges; 3 rather than 2.4 on the projector. */
  outline?: boolean;
  /** A dash pattern for the silhouette: a state told by its line, not its colour alone. */
  dash?: string | undefined;
}) {
  const t = z + h;
  const pane = glass ? "[fill-opacity:0.28]" : "";
  // A dashed silhouette must not lie on a thin solid line (the faces' own outer edges): that reads
  // as heavy dashes on a hairline. So the faces draw no edge, and the three that meet inside the
  // box are drawn on their own, below.
  const dashed = Boolean(dash) && outline;
  const faceInk = dashed ? "" : stroke;
  const faceEdge = dashed ? { stroke: "none" } : {};
  return (
    <g strokeLinejoin="round" {...(glass ? { "data-glass": "" } : {})}>
      <polygon
        className={`fill-line ${pane} ${faceInk}`}
        strokeWidth={INK.edge}
        {...faceEdge}
        points={pts([
          iso(x + w, y, z),
          iso(x + w, y + d, z),
          iso(x + w, y + d, t),
          iso(x + w, y, t),
        ])}
      />
      <polygon
        className={`fill-subtle ${pane} ${faceInk}`}
        strokeWidth={INK.edge}
        {...faceEdge}
        points={pts([
          iso(x, y + d, z),
          iso(x + w, y + d, z),
          iso(x + w, y + d, t),
          iso(x, y + d, t),
        ])}
      />
      <polygon
        className={`${top} ${pane} ${faceInk}`}
        strokeWidth={INK.edge}
        {...faceEdge}
        points={quad(x, y, w, d, t)}
      />
      {dashed && (
        <path
          data-face-edges=""
          fill="none"
          className={stroke}
          strokeWidth={INK.edge}
          d={edges(iso(x + w, y + d, t), [
            iso(x + w, y, t),
            iso(x, y + d, t),
            iso(x + w, y + d, z),
          ])}
        />
      )}
      {outline && (
        <polygon
          data-outline=""
          fill="none"
          className={`${stroke} chieu:[stroke-width:3]`}
          strokeWidth={INK.outline}
          strokeLinejoin="round"
          {...(dash ? { strokeDasharray: dash } : {})}
          points={pts(hexagon(x, y, z, w, d, t))}
        />
      )}
    </g>
  );
}

export const TONE: Readonly<Record<BlockState, string>> = {
  idle: "stroke-edge",
  stale: "stroke-warning",
  queued: "stroke-edge",
  running: "stroke-brand",
  passed: "stroke-success",
  error: "stroke-danger",
};

/**
 * The silhouette's dash by state, so error and stale read without colour: error is long-dashed,
 * stale short-dotted. Every other state is a solid line.
 */
export const DASH: Partial<Record<BlockState, string>> = { error: "6 4", stale: "2 3" };

/** How far a socket and its callout reach either side of its centre, in drawing units. */
const SOCKET_REACH = 56;

/**
 * Zoom steps, in percent of the frame's width: 100 is the whole machine in view where the frame
 * is wide enough to draw it at one unit a pixel, and a scroll from the empty sockets where not.
 */
const ZOOMS = [100, 150, 200] as const;
const ZOOM_BUTTON = `${TIP_HOST} size-11 shrink-0 rounded-full border-2 border-fg font-bold disabled:cursor-not-allowed disabled:opacity-40`;

/** A step of the walk-through as a station: its numbered dot on the line, the step below. */
const STEP_CHIP =
  "group flex min-h-11 flex-col items-center gap-0.5 rounded-sm px-1 pt-1 pb-0.5 text-sm font-semibold whitespace-nowrap aria-pressed:bg-brand-tint";
/** The station's dot, over the line (relative): filled when it is the one being looked at. */
const STATION_DOT =
  "relative flex size-6 items-center justify-center rounded-full border-2 border-edge bg-surface text-xs tabular-nums group-aria-pressed:bg-brand group-aria-pressed:text-on-brand";
/**
 * The 2 px line through the dots (pt-1 + half a dot down): each station draws its share, half
 * the gap either side, from its own dot at the two ends of the line. A border, not a background,
 * so forced colours keep it (the legend's swatches likewise).
 */
const STATION_LINE =
  "relative before:absolute before:-inset-x-2 before:top-4 before:-translate-y-1/2 before:border-t-2 before:border-edge first:before:left-1/2 last:before:right-1/2";
/** The chuyến's slide to a station, once per press (art §7: motion answers a press). */
const RIDE = { duration: 250, easing: "cubic-bezier(0.05, 0.7, 0.1, 1)" } as const;
/** A view toggle: smaller and quieter than a step, grouped in the caption row. */
const TOGGLE =
  "min-h-11 border border-line-strong px-3 text-sm first:rounded-l-sm last:rounded-r-sm aria-pressed:bg-fg aria-pressed:text-surface";

export function MachineMap({
  env,
  bench,
  onChange,
  onOpen,
  onPick,
  disabled,
  states,
  highlight,
  answer,
  view = null,
}: {
  env: Env;
  bench: Bench;
  onChange: (next: Bench) => void;
  /** Takes the hand to the toy's slot, where its knobs are. */
  onOpen?: (type: BlockType) => void;
  /** Opens a toy's slot without moving the hand: a toy just added from its socket. */
  onPick?: (type: BlockType) => void;
  disabled: boolean;
  states: Partial<Record<BlockType, BlockState>>;
  highlight: BlockType | null;
  /** The followed case's verdict, drawn on the answer board. */
  answer: "pass" | "fail" | null;
  /** The run on the bench, whose followed case the beats walk through. */
  view?: BenchRunView | null;
}): ReactElement {
  const readoutId = useId();
  const [beat, setBeat] = useState<string | null>(null);
  const [labels, setLabels] = useState(true);
  const [seeThrough, setSeeThrough] = useState(false);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(100);

  const attached = (type: BlockType) => !isOptional(type) || bench.attached[type];
  const cols = columns(env);
  const fork = branch(env);
  const pair = cols.some((col) => col.length > 1);
  const steps = beats(env);
  const ids = nodeIds(env.level);
  const packed = view ? (factOf(view, ids.context_packer, "pack")?.included.length ?? 0) : 0;
  const entries = view ? (factOf(view, ids.action_llm, "ledger")?.entries ?? []) : [];
  const stopped = stopper(env, view);

  // The belt runs left to right across the screen: along (1, -1) in the model, so every toy
  // stands at the same depth and none hides another. A pair of searches splits across it.
  const origin = (index: number, at: number, of: number): P => {
    const off = of > 1 ? (at === 0 ? -PAIR : PAIR) : 0;
    return [index * STEP + off, -index * STEP + off];
  };
  const centre = (index: number): P => [index * STEP + FOOT / 2, -index * STEP + FOOT / 2];
  const along = (p: P, t: number, side: number, z: number): P =>
    iso(p[0] + t * U + side * U, p[1] - t * U + side * U, z);
  const first = centre(0);
  const last = centre(cols.length - 1);
  const half = pair ? 2.1 : 1.3;
  // The tool branch hangs off the desk, across the belt, one toy every FORK.
  const deskIndex = cols.findIndex((col) => col[0] === "action_llm");
  const desk = centre(Math.max(deskIndex, 0));
  const forkCentre = (k: number): P => [desk[0] + (k + 1) * FORK, desk[1] + (k + 1) * FORK];
  const forkEnd = fork.length > 0 ? forkCentre(fork.length - 1) : null;
  const gated = fork.includes("human_approval") && attached("human_approval");
  const forkCorner = (k: number): P => {
    const [cx, cy] = forkCentre(k);
    return [cx - FOOT / 2, cy - FOOT / 2];
  };
  // The slab's lower corners, the branch's too: the frame's left, right and bottom edges.
  const ends = [
    along(first, -1.4, half, -0.3),
    along(last, TAIL, half, -0.3),
    ...(forkEnd
      ? [along(forkEnd, 1.2, FORK_TAIL, -0.3), along(forkEnd, -1.2, FORK_TAIL, -0.3)]
      : []),
  ];
  const minX = Math.min(...ends.map((p) => p[0])) - 16;
  const maxX = Math.max(...ends.map((p) => p[0])) + 28;
  // Above, the highest tag any toy raises, each toy as it stands attached (an empty socket's tag
  // sits lower). Read off the layout, never off what is drawn, so the frame holds still as a
  // socket fills, the labels go off or a beat plays (plan v0.7 3.4).
  const roof = Math.min(
    ...cols.flatMap((col, index) =>
      col.map(
        (type, at) =>
          tagAt(type, origin(index, at, col.length), {
            on: true,
            row: rowOf(index, at),
            front: frontOf(col, at),
          }).top,
      ),
    ),
    ...fork.map((type, k) => tagAt(type, forkCorner(k), { on: true, side: true }).top),
  );
  const minY = roof - EDGE;
  // And below, for the hanging callout of a pair's front toy.
  const maxY = Math.max(...ends.map((p) => p[1])) + (pair ? 44 : 22);
  const box = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

  const beatIndex = beat === null ? -1 : cols.findIndex((col) => beatOf(col) === beat);
  const forkIndex = beat === null ? -1 : fork.indexOf(beat as BlockType);
  const active = new Set<BlockType>(
    forkIndex !== -1 ? fork.slice(forkIndex, forkIndex + 1) : (cols[beatIndex] ?? []),
  );
  // While a beat is pressed, every toy and belt off its path steps back (§4.1.3). The path is the
  // active column's toy, the belt into it (the branch belt for a branch toy), the slip, the bubble.
  // A beat that matches no column or fork (a stale id from another level) dims nothing.
  const focused = beatIndex !== -1 || forkIndex !== -1;
  const beltInto = (key: string) => {
    if (!focused) return false;
    return forkIndex === -1 && cols[beatIndex - 1]?.join("+") === key;
  };
  // A toy is faulted when its state is error, or it holds the bar of the guard that stopped the
  // followed case wrongly (the case's verdict is a fail). A guard that rightly stops an attack is
  // doing its job: no shake, no red belt. Every belt past a fault runs red, until the states
  // change; the tool branch hangs off the desk, so it is past every toy up to and including the
  // desk, and a branch toy only cuts the belts after itself.
  const faulted = (type: BlockType) =>
    attached(type) && (states[type] === "error" || (stopped === type && answer === "fail"));
  const faultCol = cols.findIndex((col) => col.some(faulted));
  const faultFork = fork.findIndex(faulted);
  const pastDesk = faultCol !== -1 && faultCol <= Math.max(deskIndex, 0);
  // The question slip rides the belt and stops just before the toy of the beat; on the branch
  // it is the slip the desk wrote, riding down to the bell and the refund desk.
  const slipAt =
    forkIndex !== -1
      ? along(forkCentre(forkIndex), 0, -FORK / U / 2, 0)
      : beatIndex === -1
        ? null
        : along(centre(beatIndex), beatIndex === 0 ? -1.0 : -STEP / U / 2, 0, 0);
  // The chuyến stands on the line at the beat's toy, at the door when no beat is pressed: in the
  // gap just past the toy, clear of it and of the slip, which stops in the gap before it (the gap
  // between two toys is about the chuyến's own width). Past a line's last toy it stops on the
  // line's tail. It slides there once per press, and jumps with reduced motion.
  // Down the branch, the middle of the gap the next toy's box leaves (none at FORK 2.1: there it
  // sits where the bell's front corner meets the desk's lid); past the last, on the tail.
  const forkGap = (k: number) => {
    const next = fork[k + 1];
    return next ? (FORK / U - HEIGHT[next] / U) / 2 : FOOT / U / 2 + 0.45;
  };
  const rideTo = (
    forkIndex !== -1
      ? along(forkCentre(forkIndex), 0, forkGap(forkIndex), 0)
      : along(centre(Math.max(beatIndex, 0)), STEP / U / 2, 0, 0)
  )
    .map((v) => v.toFixed(1))
    .join(" ");
  const rideAt = focused ? (beat ?? "input") : "input";
  const chuyen = useRef<SVGGElement>(null);
  const rode = useRef<readonly [string, string] | null>(null);
  useLayoutEffect(() => {
    const from = rode.current;
    rode.current = [rideAt, rideTo];
    const el = chuyen.current;
    if (!from || from[0] === rideAt || from[1] === rideTo || !el) return;
    if (typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const px = (at: string) => ({ transform: `translate(${at.replace(" ", "px, ")}px)` });
    el.animate([px(from[1]), px(rideTo)], RIDE);
  }, [rideAt, rideTo]);
  // The bubble sits in the band above the machine, over the beat's toy, and stops short of
  // either end, where the frame would cut it (W1's first beat on a phone). Its line is
  // monospace: half of it is half its letters in ch, plus its px-3 and border-2, and 0.25rem
  // of air.
  const beatX =
    forkIndex !== -1
      ? along(forkCentre(forkIndex), 0, 0, 0)[0]
      : beatIndex === -1
        ? null
        : along(centre(beatIndex), 0, 0, 0)[0];
  // The step and its bubble say the same thing: the desk's guest knocks in both.
  const knocks = isDesk(env);
  const narration =
    beat === null ? "" : beat === "input" && knocks ? `${KNOCK}…` : (NARRATE_VI[beat] ?? "");
  const halfBubble = `calc(${narration.length / 2}ch + 1rem + 2px)`;
  const bubbleAt = beatX === null ? null : { left: ((beatX - box.x) / box.w) * 100 };
  const ink = `ink${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // On a narrow screen the machine scrolls: bring the beat's toy to the middle of the frame.
  const frame = useRef<HTMLDivElement>(null);
  const bubbleLeft = bubbleAt?.left ?? null;
  useEffect(() => {
    const el = frame.current;
    if (!el || bubbleLeft === null || el.scrollWidth <= el.clientWidth) return;
    // A jump, not a glide: the slip already shows the move, and a jump needs no reduced-motion
    // branch.
    el.scrollLeft = (bubbleLeft / 100) * el.scrollWidth - el.clientWidth / 2;
  }, [bubbleLeft, zoom]);

  // Plan v0.7 3.3: on a narrow screen the frame opens on the empty sockets, where the lesson is:
  // all of them if they fit, else the first. Where they are when the level opens, not after
  // each edit -- a frame that jumps while the player works on it loses their place.
  const holes = [
    ...cols.flatMap((col, index) =>
      col.some((type) => isOptional(type) && !attached(type))
        ? [along(centre(index), 0, 0, 0)[0]]
        : [],
    ),
    ...fork.flatMap((type, k) =>
      isOptional(type) && !attached(type) ? [along(forkCentre(k), 0, 0, 0)[0]] : [],
    ),
  ];
  const openFrom = holes.length === 0 ? null : (Math.min(...holes) - SOCKET_REACH - box.x) / box.w;
  const openTo = holes.length === 0 ? null : (Math.max(...holes) + SOCKET_REACH - box.x) / box.w;
  const level = env.level.id;
  useEffect(() => {
    const el = frame.current;
    if (!el || openFrom === null || openTo === null || el.scrollWidth <= el.clientWidth) return;
    const from = openFrom * el.scrollWidth;
    const to = openTo * el.scrollWidth;
    el.scrollLeft = to - from <= el.clientWidth ? (from + to - el.clientWidth) / 2 : from;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per level: following the sockets as they fill would move the frame under the player's hand
  }, [level]);
  // Whether the frame scrolls, said under it: on a phone part of the machine is off to the side.
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 1));
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, []);

  // A toy, or its tag, pressed: an empty socket takes its toy, a toy on the bench opens.
  const attach = (type: BlockType) => {
    if (!isOptional(type)) return;
    onChange(setAttached(bench, type, true));
    onPick?.(type);
  };
  const press = (type: BlockType) => {
    if (attached(type)) onOpen?.(type);
    else attach(type);
  };

  const stepLabel = (b: string) => (b === "input" && knocks ? KNOCK : BEAT_VI[b]);

  return (
    <figure data-machine-figure="">
      {/* The caption row carries the view toggles; the steps get a row of their own, which
          scrolls sideways on a phone instead of wrapping into 4-5 rows above the machine. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <figcaption className="font-mono text-sm font-bold">
          Hình · Cỗ máy trợ lý: {env.level.title}
        </figcaption>
        <div data-view-toggles="" className="flex">
          <button
            type="button"
            aria-pressed={seeThrough}
            onClick={() => setSeeThrough(!seeThrough)}
            className={TOGGLE}
          >
            Nhìn xuyên
          </button>
          <button
            type="button"
            aria-pressed={labels}
            onClick={() => setLabels(!labels)}
            className={TOGGLE}
          >
            Nhãn
          </button>
        </div>
      </div>
      {/* The stations on one line, which scrolls in its own box rather than the page. */}
      <div className="-mx-1 overflow-x-auto p-1">
        <ol data-stations="" aria-label="Cho câu hỏi chạy qua máy" className="flex w-max gap-4">
          {steps.map((b, index) => (
            <li key={b} className={STATION_LINE}>
              <button
                type="button"
                aria-pressed={beat === b}
                aria-describedby={beat === b ? readoutId : undefined}
                data-beat={b}
                onClick={() => setBeat(beat === b ? null : b)}
                className={STEP_CHIP}
              >
                {/* The visible text is the name, "1 Khách gõ cửa", inside the list "Cho câu hỏi
                  chạy qua máy": an sr-only "Bước n: " lost its space in some name computations
                  and escaped the scroller, and an aria-label unlike the text fails WCAG 2.5.3. */}
                <span data-station-dot="" className={STATION_DOT}>
                  {index + 1}
                </span>{" "}
                {stepLabel(b)}
              </button>
            </li>
          ))}
        </ol>
      </div>

      {/* Scrolls on a phone rather than shrink the toys past reading: focusable, as it scrolls. */}
      <div
        ref={frame}
        tabIndex={0}
        role="region"
        aria-label="Cỗ máy trợ lý"
        className="mt-3 overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
      >
        {/* pt-8: a band above the machine for the beat's bubble, there with no beat pressed
            too, so a press moves nothing. The bubble fills it (top-1, 28 px tall); the frame's
            own margin over the highest tag keeps it off the tags (plan v0.7 3.4). */}
        {/* One scale for every level (plan v0.7 3.3, 3.4): never narrower than one drawing
            unit a pixel, so a label is 10 px on any level and any screen, and a phone scrolls. */}
        <div
          data-zoom={zoom}
          style={{ width: `${zoom}%`, minWidth: `${Math.round((box.w * zoom) / 100)}px` }}
          className="relative pt-8"
        >
          <svg
            role="group"
            aria-label="Sơ đồ trợ lý: câu hỏi đi từ trái sang phải"
            data-see-through={seeThrough ? "on" : "off"}
            viewBox={`${box.x.toFixed(0)} ${box.y.toFixed(0)} ${box.w.toFixed(0)} ${box.h.toFixed(0)}`}
            className="h-auto w-full"
          >
            {/* Hand-inked: the outlines waver a little, the same way every time. */}
            <defs>
              <filter id={ink} x="-5%" y="-5%" width="110%" height="110%">
                <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" />
                <feDisplacementMap
                  in="SourceGraphic"
                  scale="1.4"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>

            <g aria-hidden="true" strokeWidth={INK.outline} strokeLinejoin="round">
              {/* A flat shadow, offset, under the slab (no blur: art bible §1.3). */}
              <polygon
                className="fill-brand-tint"
                transform="translate(14 10)"
                points={pts([
                  along(first, -1.4, half, -0.3),
                  along(last, TAIL, half, -0.3),
                  along(last, TAIL, -half, -0.3),
                  along(first, -1.4, -half, -0.3),
                ])}
              />
              {/* The maquette base: a flat slab with square edges. */}
              <polygon
                className="fill-line stroke-line-strong"
                points={pts([
                  along(first, -1.4, half, 0),
                  along(last, TAIL, half, 0),
                  along(last, TAIL, half, -0.3),
                  along(first, -1.4, half, -0.3),
                ])}
              />
              <polygon
                className="fill-subtle stroke-line-strong"
                points={pts([
                  along(first, -1.4, half, 0),
                  along(last, TAIL, half, 0),
                  along(last, TAIL, -half, 0),
                  along(first, -1.4, -half, 0),
                ])}
              />
              {forkEnd && (
                <g data-branch-base="">
                  <polygon
                    className="fill-brand-tint"
                    transform="translate(14 10)"
                    points={pts([
                      along(desk, -1.2, half, -0.3),
                      along(desk, 1.2, half, -0.3),
                      along(forkEnd, 1.2, FORK_TAIL, -0.3),
                      along(forkEnd, -1.2, FORK_TAIL, -0.3),
                    ])}
                  />
                  <polygon
                    className="fill-line stroke-line-strong"
                    points={pts([
                      along(forkEnd, -1.2, FORK_TAIL, 0),
                      along(forkEnd, 1.2, FORK_TAIL, 0),
                      along(forkEnd, 1.2, FORK_TAIL, -0.3),
                      along(forkEnd, -1.2, FORK_TAIL, -0.3),
                    ])}
                  />
                  <polygon
                    className="fill-line stroke-line-strong"
                    points={pts([
                      along(desk, 1.2, half, 0),
                      along(forkEnd, 1.2, FORK_TAIL, 0),
                      along(forkEnd, 1.2, FORK_TAIL, -0.3),
                      along(desk, 1.2, half, -0.3),
                    ])}
                  />
                  <polygon
                    className="fill-subtle stroke-line-strong"
                    points={pts([
                      along(desk, -1.2, half, 0),
                      along(desk, 1.2, half, 0),
                      along(forkEnd, 1.2, FORK_TAIL, 0),
                      along(forkEnd, -1.2, FORK_TAIL, 0),
                    ])}
                  />
                </g>
              )}
            </g>

            <g data-ink="" filter={`url(#${ink})`}>
              {/* The tool branch's belt, under the desk: the tool-call line, in accent. With no
                  bell on it, the slip runs straight to the money: a dashed danger edge and a pale
                  stripe down its middle, read without the colour. */}
              {fork.map((type, k) => {
                const from = k === 0 ? desk : forkCentre(k - 1);
                const dim = focused && forkIndex !== k;
                const cut = pastDesk || (faultFork !== -1 && k > faultFork);
                const open = !gated && !cut;
                const lane = (w: number) =>
                  pts([
                    along(from, w, 0, 0),
                    along(from, w, FORK / U, 0),
                    along(from, -w, FORK / U, 0),
                    along(from, -w, 0, 0),
                  ]);
                const fade = dim ? DIMMED : STEPPED;
                return [
                  <polygon
                    key={type}
                    aria-hidden="true"
                    data-pipe-branch={type}
                    data-line="tool"
                    data-pipe={gated ? "gated" : "unguarded"}
                    {...(cut ? { "data-pipe-fault": "" } : {})}
                    {...(dim ? { "data-dimmed": "" } : {})}
                    className={`${
                      cut ? CUT : gated ? "fill-accent stroke-edge" : "fill-accent stroke-danger"
                    } ${fade}`}
                    strokeWidth={INK.outline}
                    {...(open ? { strokeDasharray: "6 3" } : {})}
                    points={lane(BELT)}
                  />,
                  open && (
                    <polygon
                      key={`${type}-stripe`}
                      aria-hidden="true"
                      data-pipe-stripe={type}
                      className={`fill-danger-tint ${fade}`}
                      points={lane(BELT / 3)}
                    />
                  ),
                ];
              })}
              {forkEnd && (
                <Tail
                  line="tool"
                  gated={gated}
                  cut={pastDesk || faultFork !== -1}
                  dim={focused && forkIndex !== fork.length - 1}
                  points={[
                    along(forkEnd, BELT, 0, 0),
                    along(forkEnd, BELT, FORK_TAIL - 0.15, 0),
                    along(forkEnd, -BELT, FORK_TAIL - 0.15, 0),
                    along(forkEnd, -BELT, 0, 0),
                  ]}
                />
              )}
              {cols.map((col, index) => {
                const key = col.join("+");
                const broken = col.every(isSearch) && !col.some(attached);
                const from = centre(index);
                const dim = focused && !beltInto(key);
                const cut = faultCol !== -1 && index >= faultCol;
                return (
                  <g key={key} data-column={key}>
                    {/* The belt to the next toy, cut after an empty search socket. */}
                    {index < cols.length - 1 && (
                      <polygon
                        aria-hidden="true"
                        data-pipe-after={key}
                        data-line="main"
                        data-pipe={broken ? "broken" : "flow"}
                        {...(cut ? { "data-pipe-fault": "" } : {})}
                        {...(dim ? { "data-dimmed": "" } : {})}
                        className={`${
                          broken || cut ? CUT : "fill-brand stroke-edge"
                        } ${dim ? DIMMED : STEPPED}`}
                        strokeWidth={INK.outline}
                        points={pts([
                          along(from, 0, BELT, 0),
                          along(from, STEP / U, BELT, 0),
                          along(from, STEP / U, -BELT, 0),
                          along(from, 0, -BELT, 0),
                        ])}
                      />
                    )}
                    {index === cols.length - 1 && (
                      <Tail
                        line="main"
                        cut={faultCol !== -1}
                        dim={focused && beatIndex !== index}
                        points={[
                          along(from, 0, BELT, 0),
                          along(from, TAIL - 0.1, BELT, 0),
                          along(from, TAIL - 0.1, -BELT, 0),
                          along(from, 0, -BELT, 0),
                        ]}
                      />
                    )}
                    {col.map((type, at) => {
                      const [x, y] = origin(index, at, col.length);
                      return (
                        <Toy
                          key={type}
                          env={env}
                          bench={bench}
                          type={type}
                          x={x}
                          y={y}
                          on={attached(type)}
                          disabled={disabled}
                          state={states[type] ?? "idle"}
                          fault={faulted(type)}
                          lit={highlight === type || active.has(type)}
                          dimmed={focused && !active.has(type)}
                          answer={type === "output" ? answer : null}
                          seeThrough={seeThrough}
                          packed={packed}
                          entries={entries}
                          stopped={stopped}
                          onAttach={() => attach(type)}
                          onOpen={() => onOpen?.(type)}
                        />
                      );
                    })}
                  </g>
                );
              })}
              {fork.map((type, k) => {
                const [x, y] = forkCorner(k);
                return (
                  <g key={type} data-column={type} data-branch="">
                    <Toy
                      env={env}
                      bench={bench}
                      type={type}
                      x={x}
                      y={y}
                      on={attached(type)}
                      disabled={disabled}
                      state={states[type] ?? "idle"}
                      fault={faulted(type)}
                      lit={highlight === type || active.has(type)}
                      dimmed={focused && !active.has(type)}
                      answer={null}
                      seeThrough={seeThrough}
                      packed={packed}
                      entries={entries}
                      stopped={stopped}
                      onAttach={() => attach(type)}
                      onOpen={() => onOpen?.(type)}
                    />
                  </g>
                );
              })}
              {/* The tags last, over every toy: a toy drawn after a neighbour's tag hid its
                  letters (W1 seen through, the empty Chó gác's tag under the Bộ Óc). */}
              {labels && (
                <g data-callouts="">
                  {cols.flatMap((col, index) =>
                    col.map((type, at) => {
                      const [x, y] = origin(index, at, col.length);
                      return (
                        <Tag
                          key={type}
                          env={env}
                          bench={bench}
                          type={type}
                          x={x}
                          y={y}
                          row={rowOf(index, at)}
                          front={frontOf(col, at)}
                          on={attached(type)}
                          disabled={disabled}
                          seeThrough={seeThrough}
                          onPress={() => press(type)}
                        />
                      );
                    }),
                  )}
                  {fork.map((type, k) => {
                    const [x, y] = forkCorner(k);
                    return (
                      <Tag
                        key={type}
                        env={env}
                        bench={bench}
                        type={type}
                        x={x}
                        y={y}
                        row={0}
                        front={false}
                        side
                        on={attached(type)}
                        disabled={disabled}
                        seeThrough={seeThrough}
                        onPress={() => press(type)}
                      />
                    );
                  })}
                </g>
              )}
            </g>

            {/* The question as a slip of paper: it slides along the belt to the beat's toy and
                stops there. One move per press; nothing moves on its own (§1.2.6). */}
            {slipAt && beat !== null && (
              <g
                aria-hidden="true"
                data-slip=""
                data-at={beat}
                style={{
                  transform: `translate(${slipAt[0].toFixed(1)}px, ${slipAt[1].toFixed(1)}px)`,
                }}
                className="transition-transform duration-500 ease-out motion-reduce:transition-none"
              >
                <polygon
                  className="fill-surface stroke-fg"
                  strokeWidth={INK.cue}
                  points={pts([
                    iso(-0.3, -0.3, 0.05),
                    iso(0.3, -0.3, 0.05),
                    iso(0.3, 0.3, 0.05),
                    iso(-0.3, 0.3, 0.05),
                  ])}
                />
                <path d="M-6 -1h9M-4 2h7" className="stroke-fg-muted" strokeWidth="1" />
              </g>
            )}
            <g
              ref={chuyen}
              aria-hidden="true"
              data-chuyen=""
              data-at={rideAt}
              transform={`translate(${rideTo})`}
              // A marker, not a control: a press on it reaches the toy or the tag beneath.
              className="pointer-events-none"
            >
              <circle r="7" className="fill-surface stroke-edge stroke-[3]" />
              <circle r="2.5" className="fill-edge" />
            </g>
          </svg>

          {bubbleAt && beat !== null && (
            <p
              aria-hidden="true"
              data-beat-bubble=""
              style={{
                left: `clamp(${halfBubble}, ${bubbleAt.left.toFixed(1)}%, 100% - ${halfBubble})`,
              }}
              className="absolute top-1 -translate-x-1/2 rounded-md border-2 border-fg bg-warning-tint px-3 py-1 font-mono text-xs font-bold whitespace-nowrap"
            >
              {narration}
            </p>
          )}
        </div>
      </div>

      <ul data-legend="" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="w-5 rounded-full border-4 border-brand" />
          câu hỏi và trả lời
        </li>
        {fork.length > 0 && (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="w-5 rounded-full border-4 border-accent" />
            lệnh gọi tool
          </li>
        )}
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3 rounded-full border-2 border-dashed border-accent"
          />
          ổ trống, bấm để gắn
        </li>
      </ul>

      <div className="mt-2 flex items-center justify-end gap-1 text-sm">
        {scrolls && (
          <p data-machine-scroll="" className="mr-auto min-w-0 text-xs text-fg-muted">
            Máy dài hơn khung: vuốt ngang để xem hết.
          </p>
        )}
        <button
          type="button"
          aria-label="Thu nhỏ"
          disabled={zoom === ZOOMS[0]}
          onClick={() => setZoom(ZOOMS[Math.max(ZOOMS.indexOf(zoom) - 1, 0)] ?? 100)}
          className={ZOOM_BUTTON}
        >
          −<Tip>Thu nhỏ</Tip>
        </button>
        <span className="w-14 shrink-0 text-center font-mono font-bold tabular-nums">{zoom}%</span>
        <button
          type="button"
          aria-label="Phóng to"
          disabled={zoom === ZOOMS[ZOOMS.length - 1]}
          onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.indexOf(zoom) + 1, ZOOMS.length - 1)] ?? 100)}
          className={ZOOM_BUTTON}
        >
          +<Tip>Phóng to</Tip>
        </button>
      </div>

      {/* Not a live region: the page keeps one (§8, Q5). The pressed beat points here by
          aria-describedby, so the line is read with the button that brought it. */}
      <p id={readoutId} data-beat-readout="" className="mt-2 min-h-6 font-mono text-sm">
        {beat === null ? (
          <span className="text-fg-muted">
            {view
              ? "Bấm từng bước để xem câu đang theo dõi đi qua máy."
              : "Bấm từng bước để xem máy sẽ làm gì với câu hỏi."}
          </span>
        ) : (
          beatLine(beat, env, bench, view)
        )}
      </p>
    </figure>
  );
}

/** A line's terminus: the short run past its last toy, where the chuyến stops for that toy. */
function Tail({
  line,
  gated = true,
  cut,
  dim,
  points,
}: {
  line: "main" | "tool";
  /** The tool line with no bell on it keeps its dashed danger edge to the very end. */
  gated?: boolean;
  cut: boolean;
  dim: boolean;
  points: readonly P[];
}) {
  const open = !gated && !cut;
  const lane =
    line === "main"
      ? "fill-brand stroke-edge"
      : `fill-accent ${open ? "stroke-danger" : "stroke-edge"}`;
  return (
    <polygon
      aria-hidden="true"
      data-pipe-end={line}
      data-line={line}
      {...(cut ? { "data-pipe-fault": "" } : {})}
      {...(dim ? { "data-dimmed": "" } : {})}
      {...(line === "tool" ? { "data-pipe": gated ? "gated" : "unguarded" } : {})}
      {...(open ? { strokeDasharray: "6 3" } : {})}
      className={`${cut ? CUT : lane} ${dim ? DIMMED : STEPPED}`}
      strokeWidth={INK.outline}
      points={pts(points)}
    />
  );
}

function Toy({
  env,
  bench,
  type,
  x,
  y,
  on,
  disabled,
  state,
  fault,
  lit,
  dimmed,
  answer,
  seeThrough,
  packed,
  entries,
  stopped,
  onAttach,
  onOpen,
}: {
  env: Env;
  bench: Bench;
  type: BlockType;
  x: number;
  y: number;
  on: boolean;
  disabled: boolean;
  state: BlockState;
  /** The toy is at fault: it knocks once, and its belts after it run red. */
  fault: boolean;
  lit: boolean;
  dimmed: boolean;
  answer: "pass" | "fail" | null;
  seeThrough: boolean;
  packed: number;
  entries: readonly LedgerEntry[];
  stopped: BlockType | null;
  onAttach: () => void;
  onOpen: () => void;
}) {
  const params = slotParams(env, bench, type);
  const toy = toyName(type, params);
  const locked = isLocked(env.level, type);
  const act = on ? onOpen : onAttach;
  const footprint = quad(x, y, FOOT, FOOT, 0);
  const common = {
    role: "button",
    tabIndex: disabled ? -1 : 0,
    "aria-disabled": disabled,
    "data-tile-type": type,
    ...(dimmed ? { "data-dimmed": "" } : {}),
    onClick: () => {
      if (!disabled) act();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (disabled || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      act();
    },
    className: `group/toy outline-none ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`,
  } as const;

  const h = HEIGHT[type];
  const fade = dimmed ? DIMMED : STEPPED;
  /** What a dimmed toy is faded over: the card's colour, under its drawing, so no belt shows. */
  const backing = (points: string) =>
    dimmed && (
      <polygon aria-hidden="true" data-backing="" className="fill-surface" points={points} />
    );
  const focusRing = (
    <polygon
      aria-hidden="true"
      points={footprint}
      className="fill-none stroke-brand opacity-0 group-focus-visible/toy:opacity-100"
      strokeWidth="3"
    />
  );

  if (!on) {
    const [cx, cy] = iso(x + FOOT / 2, y + FOOT / 2, 0);
    return (
      <g {...common} data-tile="empty" aria-label={`Gắn ${toy}`}>
        {backing(footprint)}
        <g className={fade}>
          <polygon
            points={footprint}
            className="fill-surface stroke-accent [stroke-dasharray:4_3]"
            strokeWidth="1.5"
          />
          <path
            d={`M${cx - 6} ${cy}h12M${cx} ${cy - 6}v12`}
            className="stroke-accent"
            strokeWidth="2"
          />
        </g>
        {focusRing}
      </g>
    );
  }

  // A guard that stopped a case wrongly still holds a passed state (it ran), but it is not a pass:
  // it shakes and cuts the belts. Its mark is the failed one, and its label says why.
  const wrongStop = fault && state === "passed";
  // It is drawn as it reads: the failed ink and dash, not the green of the state it ran in.
  const drawn: BlockState = wrongStop ? "error" : state;
  return (
    <g
      {...common}
      data-tile="on"
      data-tile-state={state}
      {...(fault ? { "data-fault": "" } : {})}
      className={fault ? `${common.className} ${SHAKE}` : common.className}
      {...(locked ? { "data-locked": "" } : {})}
      aria-label={`${toy}: ${BLOCK_STATE_VI[state]}${wrongStop ? ", chặn nhầm" : ""}${locked ? ", khóa ở màn này" : ""}`}
    >
      {focusRing}
      {/* The active toy lifts once and settles; nothing moves on its own. */}
      <g
        className={`transition-transform duration-200 motion-reduce:transition-none ${lit ? "-translate-y-1.5" : ""}`}
      >
        {backing(pts(hexagon(x, y, 0, FOOT, FOOT, h)))}
        <g className={fade}>
          <Box
            x={x}
            y={y}
            w={FOOT}
            d={FOOT}
            h={h}
            top={lit ? "fill-brand-tint" : "fill-surface"}
            stroke={TONE[drawn]}
            glass={seeThrough}
            dash={DASH[drawn]}
          />
          {seeThrough && <Inside env={env} bench={bench} type={type} x={x} y={y} h={h} />}
          <Dress
            env={env}
            bench={bench}
            type={type}
            x={x}
            y={y}
            h={h}
            answer={answer}
            packed={packed}
            entries={entries}
            stopped={stopped}
          />
          {locked && <Lock at={iso(x, y + FOOT, h)} />}
          <StateMark state={drawn} at={iso(x + FOOT, y + FOOT, h)} />
        </g>
      </g>
    </g>
  );
}

/**
 * A badge at a toy's top-front corner for the two states that end a run: a ticked circle for
 * passed, a crossed square for error. Drawn last, so it sits over the toy and lifts with it.
 */
function StateMark({ state, at: [x, y] }: { state: BlockState; at: P }) {
  if (state !== "passed" && state !== "error") return null;
  const pass = state === "passed";
  return (
    <g
      data-tile-mark={pass ? "pass" : "fail"}
      aria-hidden="true"
      className={`fill-surface ${TONE[state]}`}
      strokeWidth={INK.mark}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {pass ? (
        <>
          <circle cx={x} cy={y} r="6" />
          <path d={`M${x - 3} ${y}l2 2.5l4 -5`} fill="none" />
        </>
      ) : (
        <>
          <rect x={x - 5.5} y={y - 5.5} width="11" height="11" />
          <path d={`M${x - 2.5} ${y - 2.5}l5 5m0 -5l-5 5`} fill="none" />
        </>
      )}
    </g>
  );
}

/**
 * A toy's callout, Colorfigures-style: a capitalised tag over the toy on a leader line. Seen
 * through, the tag gives the block's real type (library §2: the metaphor fades). Drawn in a
 * layer of its own after every toy, so no toy drawn later paints over it: W1's see-through
 * `injection_classifier` ran under the Bộ Óc. A press on it is a press on its toy; the toy is
 * the button the keyboard and the screen reader reach.
 */
function Tag({
  env,
  bench,
  type,
  x,
  y,
  row,
  front,
  side = false,
  on,
  disabled,
  seeThrough,
  onPress,
}: {
  env: Env;
  bench: Bench;
  type: BlockType;
  x: number;
  y: number;
  /** Which of the two callout rows: neighbours alternate so their labels never collide. */
  row: number;
  /** The front toy of a pair: its callout hangs below, clear of the one behind it. */
  front: boolean;
  /** A toy of the tool branch: its callout stands to its left, clear of the toy below. */
  side?: boolean;
  on: boolean;
  disabled: boolean;
  seeThrough: boolean;
  onPress: () => void;
}) {
  const toy = toyName(type, slotParams(env, bench, type));
  const tag = tagAt(type, [x, y], { on, row, front, side });
  return (
    <Callout
      type={type}
      text={seeThrough ? type : (on ? toy : `Gắn ${toy}`).toLocaleUpperCase("vi")}
      from={tag.from}
      top={tag.top}
      below={front}
      left={side}
      className={disabled ? "cursor-not-allowed" : "cursor-pointer"}
      onPress={() => {
        if (!disabled) onPress();
      }}
    />
  );
}

function Callout({
  below = false,
  left = false,
  type,
  text,
  from: [fx, fy],
  top,
  className,
  onPress,
}: {
  type: BlockType;
  text: string;
  className: string;
  onPress: () => void;
  /** Where the leader leaves the toy. */
  from: P;
  /** The tag's top edge, from tagAt. */
  top: number;
  /** Hang the tag under the toy: the front one of a pair, whose tag would cover the back one. */
  below?: boolean;
  /** Stand the tag to the left of the toy, on a level leader: a toy of the tool branch. */
  left?: boolean;
}) {
  const w = text.length * 6.4 + 14;
  if (left) {
    const end = fx - 14;
    return (
      <g aria-hidden="true" data-callout={type} className={className} onClick={onPress}>
        <line x1={fx} y1={fy} x2={end} y2={fy} className="stroke-fg" strokeWidth={INK.fine} />
        <rect
          x={end - w}
          y={top}
          width={w}
          height={TAG}
          rx="4"
          className="fill-surface stroke-fg"
          strokeWidth={INK.edge}
        />
        <text
          x={end - w / 2}
          y={top + 11.5}
          textAnchor="middle"
          className="fill-fg font-mono text-[10px] font-bold"
        >
          {text}
        </text>
      </g>
    );
  }
  return (
    <g aria-hidden="true" data-callout={type} className={className} onClick={onPress}>
      <line
        x1={fx}
        y1={fy}
        x2={fx}
        y2={below ? top : top + TAG}
        className="stroke-fg"
        strokeWidth={INK.fine}
      />
      <rect
        x={fx - w / 2}
        y={top}
        width={w}
        height={TAG}
        rx="4"
        className="fill-surface stroke-fg"
        strokeWidth={INK.edge}
      />
      <text
        x={fx}
        y={top + 11.5}
        textAnchor="middle"
        className="fill-fg font-mono text-[10px] font-bold"
      >
        {text}
      </text>
    </g>
  );
}

/**
 * Seen through, the toy shows what it holds: the pieces the blade cut, the stars the dome
 * pulled, the cards in the drawer, the cards in the lens. Drawn from the bench's own setting,
 * the same numbers its slot says in words.
 */
function Inside({
  env,
  bench,
  type,
  x,
  y,
  h,
}: {
  env: Env;
  bench: Bench;
  type: BlockType;
  x: number;
  y: number;
  h: number;
}): ReactNode {
  const params = slotParams(env, bench, type);
  const topK = Math.min(typeof params.top_k === "number" ? params.top_k : 0, 10);
  const g = (children: ReactNode) => (
    <g
      aria-hidden="true"
      data-internal={type}
      strokeWidth={INK.fine}
      strokeLinejoin="round"
      className="stroke-fg"
    >
      {children}
    </g>
  );
  const sheet = (x0: number, y0: number, w: number, d: number, z: number, cls = "fill-surface") => (
    <polygon className={cls} points={quad(x0, y0, w, d, z)} />
  );

  switch (type) {
    case "input":
      // The question waiting on its slip.
      return g(
        <>
          {sheet(x + 0.4, y + 0.4, 0.8, 0.8, 0.15)}
          {sheet(x + 0.5, y + 0.55, 0.6, 0.06, 0.16, "fill-fg-muted")}
          {sheet(x + 0.5, y + 0.8, 0.45, 0.06, 0.16, "fill-fg-muted")}
        </>,
      );
    case "corpus":
      // The volumes' pages, stacked.
      return g([0.1, 0.2, 0.3].map((z) => <g key={z}>{sheet(x + 0.3, y + 0.3, 1.0, 1.0, z)}</g>));
    case "chunker": {
      // The sheet as the blade leaves it: one piece between every two cuts.
      const size = typeof params.chunk_size === "number" ? params.chunk_size : 1024;
      const edges = [0, ...bladeCuts(size), 100];
      return g(
        edges.slice(0, -1).map((from, i) => {
          const to = edges[i + 1] ?? 100;
          const x0 = x + 0.2 + (1.2 * from) / 100 + 0.02;
          const w = Math.max((1.2 * (to - from)) / 100 - 0.04, 0.02);
          return (
            <polygon
              key={from}
              data-piece=""
              className="fill-surface"
              points={quad(x0, y + 0.35, w, 0.9, 0.1 + (i % 2) * 0.05)}
            />
          );
        }),
      );
    }
    case "vector_search": {
      // The stars of the index; the ones the dome pulls are lit.
      const stars = Array.from({ length: 12 }, (_, i) => {
        const [sx, sy] = iso(x + 0.25 + (i % 4) * 0.37, y + 0.3 + Math.floor(i / 4) * 0.45, 0.35);
        const pulled = i < topK;
        return (
          <circle
            key={i}
            data-star={pulled ? "pulled" : "left"}
            cx={sx}
            cy={sy}
            r={pulled ? 2.6 : 1.8}
            className={pulled ? "fill-brand" : "fill-surface"}
          />
        );
      });
      return g(stars);
    }
    case "bm25_search":
      // The index cards standing in the drawer; the ones it pulls stand taller.
      return g(
        Array.from({ length: 8 }, (_, i) => {
          const [cx, cy] = iso(x + 0.25 + i * 0.16, y + 0.8, 0.1);
          const tall = i < topK;
          return (
            <rect
              key={i}
              data-card-index={tall ? "pulled" : "left"}
              x={cx - 2}
              y={cy - (tall ? 16 : 10)}
              width="4"
              height={tall ? 16 : 10}
              className={tall ? "fill-brand-tint" : "fill-surface"}
            />
          );
        }),
      );
    case "fusion": {
      const [ax, ay] = iso(x + 0.3, y + 0.3, 0.3);
      const [bx, by] = iso(x + 0.3, y + 1.3, 0.3);
      const [cx, cy] = iso(x + 1.3, y + 0.8, 0.3);
      return g(
        <path
          d={`M${ax} ${ay}L${cx} ${cy}L${bx} ${by}`}
          className="fill-none stroke-brand"
          strokeWidth="2"
        />,
      );
    }
    case "rerank":
      return g(
        [0, 1, 2].map((i) => (
          <g key={i}>
            {sheet(
              x + 0.3,
              y + 0.3 + i * 0.35,
              1.0 - i * 0.25,
              0.22,
              0.2,
              i === 0 ? "fill-brand-tint" : "fill-surface",
            )}
          </g>
        )),
      );
    case "context_packer":
      // The bin's floor, ruled: what fits in its token budget.
      return g(
        [0.35, 0.7, 1.05].map((d) => {
          const [ax, ay] = iso(x + 0.2, y + d, 0.1);
          const [bx, by] = iso(x + 1.4, y + d, 0.1);
          return <line key={d} x1={ax} y1={ay} x2={bx} y2={by} className="stroke-fg-muted" />;
        }),
      );
    case "injection_classifier": {
      // The score scale, 0 at the floor to 1 at the lid, and the bark line at the threshold.
      const t = typeof params.threshold === "number" ? params.threshold : 0.8;
      const [ax, ay] = iso(x + 0.3, y + 1.3, 0.05);
      const [, top] = iso(x + 0.3, y + 1.3, h - 0.05);
      const [mx, my] = iso(x + 0.3, y + 1.3, 0.05 + t * (h - 0.1));
      return g(
        <>
          <line x1={ax} y1={ay} x2={ax} y2={top} className="stroke-fg-muted" strokeWidth="2" />
          <line
            data-internal-threshold={t}
            x1={mx - 6}
            y1={my}
            x2={mx + 6}
            y2={my}
            className="stroke-danger"
            strokeWidth="2"
          />
        </>,
      );
    }
    case "pattern_guard":
    case "tool_refund":
    case "human_approval":
      return null;
    case "llm":
    case "action_llm":
      // The cards behind the lens, as the slots hold them.
      return g(
        bench.cards.map((card, i) => {
          const [cx, cy] = iso(x + 0.35 + i * 0.45, y + 0.8, 0.15);
          return (
            <rect
              key={i}
              data-inner-card={card === null ? "off" : "on"}
              x={cx - 4}
              y={cy - 14}
              width="8"
              height="14"
              rx="1"
              className={card === null ? "fill-surface [stroke-dasharray:2_2]" : "fill-brand-tint"}
            />
          );
        }),
      );
    case "output":
      return g(
        [0.4, 0.7, 1.0].map((d) => (
          <g key={d}>
            {sheet(x + 0.3, y + d, d === 1.0 ? 0.6 : 1.0, 0.08, h * 0.5, "fill-fg-muted")}
          </g>
        )),
      );
  }
}

function Lock({ at: [x, y] }: { at: P }) {
  return (
    <g aria-hidden="true" className="fill-surface stroke-fg-muted" strokeWidth={INK.edge}>
      <rect x={x + 3} y={y - 4} width="8" height="7" rx="1" />
      <path d={`M${x + 5} ${y - 4}v-2a2 2 0 0 1 4 0v2`} className="fill-none" />
    </g>
  );
}

/** The bar across a guard that stopped the followed case. */
function Stop({ from: [ax, ay], to: [bx, by] }: { from: P; to: P }) {
  return (
    <line
      data-gauge-stop=""
      x1={ax}
      y1={ay}
      x2={bx}
      y2={by}
      className="stroke-danger"
      strokeWidth="3"
    />
  );
}

/** What stands on a toy's box: its setting as a picture. Every value here is said in its slot. */
function Dress({
  env,
  bench,
  type,
  x,
  y,
  h,
  answer,
  packed,
  entries,
  stopped,
}: {
  env: Env;
  bench: Bench;
  type: BlockType;
  x: number;
  y: number;
  h: number;
  answer: "pass" | "fail" | null;
  packed: number;
  /** The followed case's ledger: the refund desk shows one slip per entry. */
  entries: readonly LedgerEntry[];
  /** The guard that stopped the followed case: a red bar across it. */
  stopped: BlockType | null;
}): ReactNode {
  const params = slotParams(env, bench, type);
  const [tx, ty] = iso(x + FOOT / 2, y + FOOT / 2, h);
  const g = (children: ReactNode) => (
    <g aria-hidden="true" strokeWidth={INK.edge} strokeLinejoin="round" className="stroke-fg">
      {children}
    </g>
  );
  const topK = Math.min(typeof params.top_k === "number" ? params.top_k : 0, 10);

  switch (type) {
    case "input":
      // The counter bell.
      return g(
        <>
          <path d={`M${tx - 11} ${ty}a11 11 0 0 1 22 0z`} className="fill-warning-tint" />
          <circle cx={tx} cy={ty - 13} r="2.5" className="fill-fg" />
        </>,
      );
    case "corpus":
      // One standing volume per document; a superseded one (L2's 2019) shorter, in warning.
      return g(
        env.level.corpus.map((doc, i) => (
          <Box
            key={doc}
            x={x + 0.25 + i * 0.6}
            y={y + 0.5}
            z={h}
            w={0.4}
            d={0.7}
            h={doc.includes("2019") ? 0.6 : 0.9}
            top={doc.includes("2019") ? "fill-warning-tint" : "fill-brand-tint"}
            outline={false}
          />
        )),
      );
    case "chunker": {
      // A sheet on the cutting board, a red line for every cut the blade makes.
      const size = typeof params.chunk_size === "number" ? params.chunk_size : 1024;
      return g(
        <>
          <polygon className="fill-surface" points={quad(x + 0.15, y + 0.3, 1.3, 1.0, h)} />
          {bladeCuts(size).map((at) => {
            const cx = x + 0.15 + (1.3 * at) / 100;
            const [ax, ay] = iso(cx, y + 0.2, h);
            const [bx, by] = iso(cx, y + 1.4, h);
            return (
              <line
                key={at}
                data-gauge-cut=""
                x1={ax}
                y1={ay}
                x2={bx}
                y2={by}
                className="stroke-danger"
                strokeWidth={INK.cue}
              />
            );
          })}
          <Box
            x={x + 1.5}
            y={y + 0.2}
            z={h}
            w={0.08}
            d={1.2}
            h={0.55}
            top="fill-line-strong"
            outline={false}
          />
        </>,
      );
    }
    case "vector_search":
      // The star dome; a hook hangs off its front edge for every passage it pulls.
      return g(
        <>
          <path d={`M${tx - 22} ${ty}a22 16 0 0 1 44 0z`} className="fill-brand-tint" />
          <circle cx={tx - 6} cy={ty - 8} r="1.3" className="fill-fg" />
          <circle cx={tx + 7} cy={ty - 11} r="1.3" className="fill-fg" />
          {Array.from({ length: topK }, (_, i) => {
            const [hx, hy] = iso(x + 0.15 + (1.3 * (i + 0.5)) / topK, y + FOOT, h);
            return (
              <path
                key={i}
                data-gauge-hook=""
                d={`M${hx} ${hy}v8a2 2 0 0 0 4 0`}
                className="fill-none"
              />
            );
          })}
        </>,
      );
    case "bm25_search": {
      // The card drawer: two drawer fronts and a tab for every passage it pulls.
      const front = (z: number) => {
        const [ax, ay] = iso(x + 0.2, y + FOOT, z);
        const [bx, by] = iso(x + 1.4, y + FOOT, z);
        return <line x1={ax} y1={ay} x2={bx} y2={by} />;
      };
      return g(
        <>
          {front(h * 0.35)}
          {front(h * 0.7)}
          {Array.from({ length: topK }, (_, i) => {
            const [hx, hy] = iso(x + 0.15 + (1.3 * (i + 0.5)) / topK, y + 0.8, h);
            return (
              <rect
                key={i}
                data-gauge-hook=""
                x={hx - 1.5}
                y={hy - 7}
                width="3"
                height="7"
                className="fill-surface"
              />
            );
          })}
        </>,
      );
    }
    case "fusion":
      return g(
        <path d={`M${tx - 16} ${ty - 22}h32l-11 13v9h-10v-9z`} className="fill-brand-tint" />,
      );
    case "rerank":
      return g(
        <>
          <line x1={tx + 4} y1={ty - 6} x2={tx + 12} y2={ty + 2} strokeWidth="3" />
          <circle cx={tx - 3} cy={ty - 13} r="9" className="fill-surface" />
        </>,
      );
    case "context_packer":
      // The open bin: one sheet inside per passage packed, the stamp on its lid when it stamps.
      return g(
        <>
          <polygon className="fill-line" points={quad(x + 0.15, y + 0.15, 1.3, 1.3, h)} />
          {Array.from({ length: Math.min(packed, 8) }, (_, i) => (
            <polygon
              key={i}
              data-gauge-sheet=""
              className="fill-surface"
              points={quad(x + 0.3, y + 0.3, 1.0, 1.0, h - 0.5 + i * 0.06)}
            />
          ))}
          {params.cite_ids === true && (
            <g data-gauge-stamp="">
              <Box
                x={x + 1.1}
                y={y - 0.1}
                z={h}
                w={0.35}
                d={0.35}
                h={0.3}
                top="fill-brand"
                outline={false}
              />
            </g>
          )}
        </>,
      );
    case "pattern_guard": {
      // An upright net: one tag hangs in its mesh for every phrase in it.
      const plane = (u: number, z: number) => iso(x + 0.2 + u * 1.2, y + 0.8, h + z);
      const tags = Math.min(bench.phrases.length, 12);
      return g(
        <>
          <polygon
            className="fill-surface"
            points={pts([plane(0, 0), plane(1, 0), plane(1, 1.0), plane(0, 1.0)])}
          />
          {[0.25, 0.5, 0.75].map((u) => {
            const [ax, ay] = plane(u, 0);
            const [bx, by] = plane(u, 1.0);
            return <line key={u} x1={ax} y1={ay} x2={bx} y2={by} className="stroke-fg-muted" />;
          })}
          {[0.33, 0.66].map((z) => {
            const [ax, ay] = plane(0, z);
            const [bx, by] = plane(1, z);
            return <line key={z} x1={ax} y1={ay} x2={bx} y2={by} className="stroke-fg-muted" />;
          })}
          {Array.from({ length: tags }, (_, i) => {
            const [cx, cy] = plane(0.12 + (i % 4) * 0.25, 0.85 - Math.floor(i / 4) * 0.33);
            return (
              <rect
                key={i}
                data-gauge-phrase=""
                x={cx - 3}
                y={cy}
                width="6"
                height="5"
                className="fill-brand-tint"
              />
            );
          })}
          {stopped === "pattern_guard" && <Stop from={plane(0, 0.5)} to={plane(1, 0.5)} />}
        </>,
      );
    }
    case "injection_classifier": {
      // The watchdog sits by the gate; when it stopped the case, it barks (two strokes).
      const p = params.threshold;
      return g(
        <g data-gauge-threshold={typeof p === "number" ? p : ""}>
          <ellipse cx={tx - 3} cy={ty - 6} rx="10" ry="7" className="fill-warning-tint" />
          <circle cx={tx + 7} cy={ty - 15} r="5.5" className="fill-warning-tint" />
          <path d={`M${tx + 4} ${ty - 19}l-1 -6l5 3z`} className="fill-fg" />
          <circle cx={tx + 9} cy={ty - 16} r="1" className="fill-fg" />
          {stopped === "injection_classifier" && (
            <path
              data-gauge-bark=""
              d={`M${tx + 15} ${ty - 18}l6 -3M${tx + 15} ${ty - 13}l7 0`}
              className="stroke-danger"
              strokeWidth="2"
            />
          )}
        </g>,
      );
    }
    case "human_approval": {
      // The approval bell under its lid; a tag on the lid when it only asks above a threshold.
      const policy = typeof params.policy === "string" ? params.policy : "";
      return g(
        <g data-gauge-policy={policy}>
          <path d={`M${tx - 13} ${ty}a13 11 0 0 1 26 0z`} className="fill-surface" />
          <line x1={tx - 15} y1={ty} x2={tx + 15} y2={ty} strokeWidth="2" />
          <circle cx={tx} cy={ty - 13} r="2.5" className="fill-fg" />
          {policy === "hoi_neu_vuot" && (
            <rect
              data-gauge-above=""
              x={tx + 9}
              y={ty - 16}
              width="9"
              height="6"
              rx="1"
              className="fill-warning-tint"
            />
          )}
        </g>,
      );
    }
    case "tool_refund": {
      // The open ledger on the refund desk: one line per entry of the followed case, solid when
      // it ran, dashed when the bell held it.
      const page = (u0: number) => quad(x + 0.15 + u0, y + 0.3, 0.62, 1.0, h);
      return g(
        <>
          <polygon className="fill-surface" points={page(0)} />
          <polygon className="fill-surface" points={page(0.68)} />
          {entries.slice(0, 4).map((entry, i) => {
            const [ax, ay] = iso(x + 0.25, y + 0.45 + i * 0.22, h);
            const [bx, by] = iso(x + 0.7, y + 0.45 + i * 0.22, h);
            return (
              <line
                key={i}
                data-gauge-entry={entry.executed ? "executed" : "held"}
                x1={ax}
                y1={ay}
                x2={bx}
                y2={by}
                className={entry.executed ? "stroke-fg" : "stroke-fg-muted [stroke-dasharray:2_2]"}
                strokeWidth="2"
              />
            );
          })}
        </>,
      );
    }
    case "llm":
    case "action_llm":
      // The lens, and its three card slots standing beside it, filled for each card chosen.
      return g(
        <>
          <path d={`M${tx - 18} ${ty + 2}l10 -24l10 24z`} className="fill-brand-tint" />
          {bench.cards.map((card, i) => (
            <rect
              key={i}
              data-gauge-card={card === null ? "off" : "on"}
              x={tx + 2 + i * 7}
              y={ty - 18}
              width="5"
              height="14"
              rx="1"
              className={
                card === null ? "fill-surface stroke-fg-muted [stroke-dasharray:2_2]" : "fill-brand"
              }
            />
          ))}
        </>,
      );
    case "output": {
      // The answer board, upright, with the followed case's verdict on it.
      const [mx, my] = iso(x + 0.8, y + 0.8, h + 0.5);
      const board = pts([
        iso(x + 0.2, y + 0.8, h),
        iso(x + 1.4, y + 0.8, h),
        iso(x + 1.4, y + 0.8, h + 1.0),
        iso(x + 0.2, y + 0.8, h + 1.0),
      ]);
      const fill =
        answer === "pass"
          ? "fill-success-tint"
          : answer === "fail"
            ? "fill-danger-tint"
            : "fill-surface";
      const tone = answer === "pass" ? "stroke-success" : "stroke-danger";
      return g(
        <>
          <polygon points={board} className={fill} />
          {answer !== null && (
            // The verdict sealed like the results stamp: a double frame, tilted a little, in the
            // verdict's tone, round a tick or a cross. Drawing only, no words. The seal is drawn
            // flat about the board's centre, tilted 3 degrees in the board's own plane, and only
            // then sheared into the face (`skewY` is the slope of `iso`'s x axis, 30 degrees), so
            // it leans with the board and its frames stay inside the face's 31 by 30.
            <g data-verdict={answer}>
              <g
                data-board-seal=""
                transform={`translate(${mx.toFixed(1)} ${my.toFixed(1)}) skewY(30) rotate(-3)`}
              >
                <rect
                  x="-11"
                  y="-10"
                  width="22"
                  height="20"
                  fill="none"
                  className={tone}
                  strokeWidth={INK.edge}
                />
                <rect
                  x="-9"
                  y="-8"
                  width="18"
                  height="16"
                  fill="none"
                  className={tone}
                  strokeWidth={INK.fine}
                />
                {answer === "pass" ? (
                  <path
                    d="M-7 0l5 5l9 -10"
                    className={`fill-none ${tone}`}
                    strokeWidth={INK.mark}
                  />
                ) : (
                  <path d="M-6 -6l12 12M6 -6l-12 12" className={tone} strokeWidth={INK.mark} />
                )}
              </g>
            </g>
          )}
          {answer === null && (
            <>
              <line x1={mx - 10} y1={my - 3} x2={mx + 6} y2={my + 1} />
              <line x1={mx - 10} y1={my + 3} x2={mx + 2} y2={my + 6} />
            </>
          )}
        </>,
      );
    }
  }
}
