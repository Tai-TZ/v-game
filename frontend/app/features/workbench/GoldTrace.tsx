import { domain, nodeIds, type Env } from "./bench";
import { FLAG_VI, toyName, TOY } from "./copy";
import type { Scale } from "./journey";
import { RankJourney } from "./RankJourney";
import type { CaseView } from "./run";
import type { GoldReveal, Graph } from "./schema";

const RANKED = ["vector_search", "bm25_search", "fusion", "rerank"] as const;

/** Where the answer passage of one sample question went: its rank at each block that ranks. */
export function GoldTrace({
  env,
  c,
  gold,
  runGraph,
  stamp,
}: {
  env: Env;
  c: CaseView;
  gold: GoldReveal;
  runGraph: Graph | null;
  stamp: "run" | "recorded";
}) {
  // A question with no answer has no gold at all. An empty `gold_chunks` alone also means the
  // chunker cut every answer sentence in half: the pieces still have ranks and the case its
  // `ret.boundary_split` flag (§8.6).
  const split = gold.gold_chunks.length === 0;
  if (
    split &&
    c.role === "trap" &&
    gold.flags.length === 0 &&
    Object.values(gold.ranks).every((rank) => rank === null)
  ) {
    return <p>Quy chế không có đoạn nào trả lời câu này: trợ lý phải nói 'không có'.</p>;
  }
  const ids = nodeIds(env.level);
  const blocks = RANKED.map((type) => {
    const node = ids[type];
    const params = runGraph?.nodes.find((n) => n.id === node)?.params ?? {};
    const kept = type === "rerank" ? params.top_n : params.top_k;
    return {
      type,
      node,
      toy: toyName(type, params),
      kept: typeof kept === "number" ? kept : null,
      // The two searches rank the whole store; Phễu and Kính lúp rank inside what reached them.
      whole: type === "vector_search" || type === "bm25_search",
    };
  });
  const lines = blocks.flatMap(({ type, node, toy, kept, whole }) => {
    if (!(node in gold.ranks)) return [];
    const rank = gold.ranks[node] ?? null;
    const size = kept ?? "?";
    if (!whole) {
      return rank === null
        ? `${toy}: không có trong ${size} đoạn giữ lại`
        : `${toy}: hạng ${rank} trong ${size} đoạn giữ lại`;
    }
    const d = domain(env, type, "top_k");
    const max = d?.kind === "range" ? `, tối đa ${d.max}` : "";
    // Same verb as the diagnosis ("Tủ ngăn kéo không tìm thấy"): the passage is in the corpus.
    const where = rank === null ? "không tìm thấy đoạn đáp án" : `hạng ${rank} trên toàn kho`;
    return `${toy}: ${where}, ${TOY[type].params?.top_k ?? "Móc kéo"} lấy ${size}${max}`;
  });
  // Their numbers sit on two kinds of ruler (§8.6): no hop across the two is a move.
  const scales = Object.fromEntries(
    blocks.map(({ node, kept, whole }): [string, Scale] => [
      node,
      whole ? { kind: "corpus" } : { kind: "kept", size: kept },
    ]),
  );
  // A case with two answer passages: `in_pack` is true once one is in, each rank is the best
  // passage's, and the missing one has its own flag (grading.py).
  const partial =
    gold.in_pack && gold.flags.some((f) => f === "ret.gold_missing" || f === "ctx.gold_dropped");
  return (
    <div className="space-y-1">
      <p>
        {split
          ? "Không đoạn nào của cách chia này chứa trọn câu đáp án."
          : partial
            ? "Đoạn đáp án: mới vào thùng một phần, còn thiếu đoạn khác."
            : `Đoạn đáp án: ${gold.in_pack ? "đã vào thùng" : "không vào thùng"}.`}
      </p>
      {lines.length > 0 && (
        <>
          <p>
            {split
              ? "Hạng của mảnh đứng cao nhất qua từng khối:"
              : gold.gold_chunks.length > 1
                ? "Hạng của đoạn đáp án đứng cao nhất qua từng khối:"
                : "Hạng qua từng khối:"}
          </p>
          <RankJourney
            ranks={gold.ranks}
            order={blocks.map(({ node }) => node)}
            toys={Object.fromEntries(blocks.map(({ node, toy }) => [node, toy]))}
            scales={scales}
            stamp={stamp}
          />
          <ul className="list-inside list-disc">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {gold.flags.length > 0 && (
        <ul className="list-inside list-disc text-fg-muted">
          {gold.flags.map((flag) => (
            <li key={flag}>{FLAG_VI[flag] ?? flag}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
