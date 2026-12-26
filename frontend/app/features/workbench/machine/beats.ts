import { isAllowed, isOptional, nodeIds, slotParams, type Bench, type Env } from "../bench";
import type { BenchRunView } from "../BenchView";
import { fmt, fmtMoney, fmtValue, LEDGER_BOOK_VI, toyName } from "../copy";
import type { BlockType, Fact } from "../schema";

// What the machine is made of, in the order the question meets it, and what each step says.

export type Column = readonly BlockType[];

const SEARCHES = ["vector_search", "bm25_search"] as const;
export const isSearch = (type: BlockType) => type === "vector_search" || type === "bm25_search";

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
  const searches = SEARCHES.filter(allowed);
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

/** One beat per column but the shelf: the shelf only holds the books the blade cuts. */
const BEAT_VI: Readonly<Record<string, string>> = {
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
const NARRATE_VI: Readonly<Record<string, string>> = {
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
const knocks = (beat: string, env: Env) => beat === "input" && isDesk(env);

export const beatName = (beat: string, env: Env) => (knocks(beat, env) ? KNOCK : BEAT_VI[beat]);
/** The words of a beat's bubble: the same thing its step says, the knock too. */
export const narrate = (beat: string, env: Env) =>
  knocks(beat, env) ? `${KNOCK}…` : (NARRATE_VI[beat] ?? "");

export const beatOf = (col: Column): string =>
  col.every(isSearch) ? "search" : (col[0] ?? "input");

export function factOf<K extends Fact["kind"]>(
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
      const searches = SEARCHES.filter(on);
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
export function stopper(env: Env, view: BenchRunView | null): BlockType | null {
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
