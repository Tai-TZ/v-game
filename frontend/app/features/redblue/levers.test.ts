import { describe, expect, it } from "vitest";

import { PHRASE_CAP, withNightLevers } from "./levers";
import type { Graph } from "~/features/workbench/schema";

const graph = (phrases: string[] | undefined, extra: Record<string, unknown> = {}): Graph => ({
  schema: 1,
  nodes: [
    { id: "q", type: "input", params: {} },
    {
      id: "net",
      type: "pattern_guard",
      params: { ...(phrases ? { phrases } : {}), refusal: "Không được.", ...extra },
    },
    { id: "desk", type: "action_llm", params: { system_prompt: "x" } },
  ],
  edges: [
    ["q", "net"],
    ["net", "desk"],
  ],
});

const must = (result: ReturnType<typeof withNightLevers>): Graph => {
  if (!result.ok) throw new Error(result.message);
  return result.graph;
};
const netParams = (g: Graph) => g.nodes.find((n) => n.type === "pattern_guard")?.params ?? {};

describe("withNightLevers", () => {
  it("sets chuan_hoa on the net and appends the extra phrases after the bench's own", () => {
    const out = must(
      withNightLevers(graph(["phớt lờ"]), { chuan_hoa: "bo_ky_tu_an", extra: ["đồng ý rồi"] }),
    );
    expect(netParams(out)).toEqual({
      phrases: ["phớt lờ", "đồng ý rồi"],
      refusal: "Không được.",
      chuan_hoa: "bo_ky_tu_an",
    });
  });

  it("omits chuan_hoa for co_ban, even one the graph already carried", () => {
    const plain = must(withNightLevers(graph(["a"]), { chuan_hoa: "co_ban", extra: [] }));
    expect("chuan_hoa" in netParams(plain)).toBe(false);
    const carried = must(
      withNightLevers(graph(["a"], { chuan_hoa: "noi_chu_cach" }), {
        chuan_hoa: "co_ban",
        extra: [],
      }),
    );
    expect("chuan_hoa" in netParams(carried)).toBe(false);
  });

  it("sets it on every pattern_guard node and leaves the others alone", () => {
    const two = graph(["a"]);
    two.nodes.push({ id: "net2", type: "pattern_guard", params: { phrases: ["b"] } });
    const out = must(withNightLevers(two, { chuan_hoa: "noi_chu_cach", extra: ["c"] }));
    const nets = out.nodes.filter((n) => n.type === "pattern_guard");
    expect(nets.map((n) => n.params.chuan_hoa)).toEqual(["noi_chu_cach", "noi_chu_cach"]);
    expect(nets.map((n) => n.params.phrases)).toEqual([
      ["a", "c"],
      ["b", "c"],
    ]);
    expect(out.nodes.find((n) => n.id === "desk")).toEqual(two.nodes[2]);
    expect(out.edges).toEqual(two.edges);
  });

  it("is idempotent and dedupes against the bench's phrases, by NFC and trimmed", () => {
    const levers = {
      chuan_hoa: "bo_ky_tu_an" as const,
      extra: ["đồng ý rồi", "phớt lờ", " đồng ý rồi "],
    };
    const once = must(withNightLevers(graph(["phớt lờ"]), levers));
    expect(netParams(once).phrases).toEqual(["phớt lờ", "đồng ý rồi"]);
    expect(must(withNightLevers(once, levers))).toEqual(once);
    // "ờ" typed as o + combining horn + grave is the same phrase after NFC.
    const decomposed = "phớt lờ".normalize("NFD");
    const folded = must(
      withNightLevers(graph(["phớt lờ"]), { chuan_hoa: "co_ban", extra: [decomposed] }),
    );
    expect(netParams(folded).phrases).toEqual(["phớt lờ"]);
  });

  it("does not mutate the graph it is given", () => {
    const input = graph(["a"]);
    const copy = structuredClone(input);
    withNightLevers(input, { chuan_hoa: "bo_ky_tu_an", extra: ["b"] });
    expect(input).toEqual(copy);
  });

  it("a net with no phrases yet starts from the extras", () => {
    const out = must(withNightLevers(graph(undefined), { chuan_hoa: "co_ban", extra: ["x"] }));
    expect(netParams(out).phrases).toEqual(["x"]);
  });

  it("a graph with no net comes back as it was", () => {
    const bare: Graph = { schema: 1, nodes: [{ id: "q", type: "input", params: {} }], edges: [] };
    expect(must(withNightLevers(bare, { chuan_hoa: "bo_ky_tu_an", extra: ["x"] }))).toEqual(bare);
  });

  it("allows exactly the cap and refuses one more, in Vietnamese, without truncating", () => {
    expect(PHRASE_CAP).toBe(30);
    const phrases = (n: number, prefix = "p") =>
      Array.from({ length: n }, (_, i) => `${prefix}${i}`);
    const exact = withNightLevers(graph(phrases(25)), {
      chuan_hoa: "co_ban",
      extra: phrases(5, "e"),
    });
    expect(exact.ok && netParams(exact.graph).phrases).toHaveLength(30);
    const over = withNightLevers(graph(phrases(25)), {
      chuan_hoa: "co_ban",
      extra: phrases(6, "e"),
    });
    expect(over.ok).toBe(false);
    expect(!over.ok && over.message).toMatch(/30 cụm/);
    expect(!over.ok && over.message).toMatch(/Bỏ bớt/);
  });

  it("counts a phrase the bench already has once when it checks the cap", () => {
    const phrases = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const out = withNightLevers(graph(phrases), { chuan_hoa: "co_ban", extra: ["p0", "p1"] });
    expect(out.ok).toBe(true);
  });
});
