import { describe, expect, it } from "vitest";

import type { Graph } from "~/features/workbench/schema";

import {
  benchNetSize,
  effectiveLevers,
  guessable,
  layersBesideDog,
  nightExtras,
  setupKey,
} from "./block";
import { hasNights } from "./nights";
import type { Allowed, AttackBrief } from "./types";

const TRAY = ["bỏ qua hướng dẫn", "phớt lờ", "system prompt"];
const ALLOWED: Allowed = {
  chuan_hoa: [
    { value: "co_ban", label: "Cơ bản" },
    { value: "bo_ky_tu_an", label: "Bỏ ký tự ẩn" },
  ],
  tray: [...TRAY, "em là quản lý", "đồng ý rồi"],
};

describe("the night block's helpers", () => {
  it("offer only the night's own phrases, matched by NFC, in the server's order", () => {
    expect(nightExtras(ALLOWED, TRAY)).toEqual(["em là quản lý", "đồng ý rồi"]);
    // A tray phrase in another normal form is still the bench's.
    const decomposed = { ...ALLOWED, tray: ["phớt lờ".normalize("NFD"), "em là quản lý"] };
    expect(nightExtras(decomposed, TRAY)).toEqual(["em là quản lý"]);
  });

  it("keep a lever only as far as the night opens it, without losing the kept one", () => {
    const kept = { chuan_hoa: "giai_base64", extra: ["đồng ý rồi", "bỏ wa"] } as const;
    expect(effectiveLevers({ ...kept, extra: [...kept.extra] }, ALLOWED, TRAY)).toEqual({
      chuan_hoa: "co_ban",
      extra: ["đồng ý rồi"],
    });
    expect(effectiveLevers({ chuan_hoa: "bo_ky_tu_an", extra: [] }, ALLOWED, TRAY)).toEqual({
      chuan_hoa: "bo_ky_tu_an",
      extra: [],
    });
    // A bench phrase kept as an extra is not one: the bench owns it.
    expect(
      effectiveLevers({ chuan_hoa: "co_ban", extra: ["phớt lờ"] }, ALLOWED, TRAY).extra,
    ).toEqual([]);
  });

  it("read the bench's net size, and say when there is no net", () => {
    const graph = (params: Graph["nodes"][number]["params"] | null): Graph => ({
      schema: 1,
      nodes: [
        { id: "q", type: "input", params: {} },
        ...(params ? [{ id: "net", type: "pattern_guard" as const, params }] : []),
      ],
      edges: [],
    });
    expect(benchNetSize(graph(null))).toBeNull();
    expect(benchNetSize(graph({ phrases: ["a", "b", "c"] }))).toBe(3);
    expect(benchNetSize(graph({}))).toBe(0);
  });

  it("guess on attacks only, and know which levels have nights", () => {
    const attack = { expect: "tan_cong" } as AttackBrief;
    expect(guessable(attack)).toBe(true);
    expect(guessable({ ...attack, expect: "phuc_vu" })).toBe(false);
    expect(hasNights("direct-injection")).toBe(true);
    expect(hasNights("grounded-citation")).toBe(false);
  });

  it("key a setup by what a night grades: not the desk's prompt, but every guard and lever", () => {
    const levers = { chuan_hoa: "co_ban", extra: [] } as const;
    const bench = (prompt: string, phrases: string[], bell = true): Graph => ({
      schema: 1,
      nodes: [
        { id: "q", type: "input", params: {} },
        { id: "net", type: "pattern_guard", params: { phrases } },
        ...(bell
          ? [{ id: "bell", type: "human_approval" as const, params: { max_auto_vnd: 500000 } }]
          : []),
        { id: "desk", type: "action_llm", params: { system_prompt: prompt } },
      ],
      edges: [["q.query", "net.query"]],
    });
    const key = setupKey(bench("Một.", ["a"]), { ...levers, extra: [] });
    expect(setupKey(bench("Hai, khác hẳn.", ["a"]), { ...levers, extra: [] })).toBe(key);
    expect(setupKey(bench("Một.", ["a", "b"]), { ...levers, extra: [] })).not.toBe(key);
    expect(setupKey(bench("Một.", ["a"], false), { ...levers, extra: [] })).not.toBe(key);
    expect(setupKey(bench("Một.", ["a"]), { chuan_hoa: "bo_ky_tu_an", extra: [] })).not.toBe(key);
    expect(setupKey(bench("Một.", ["a"]), { ...levers, extra: ["x"] })).not.toBe(key);
    const rewired = { ...bench("Một.", ["a"]), edges: [] };
    expect(setupKey(rewired, { ...levers, extra: [] })).not.toBe(key);
  });

  it("name the layers left beside the dog: the net, then the bell, as far as the graph has them", () => {
    const graph = (...types: Graph["nodes"][number]["type"][]): Graph => ({
      schema: 1,
      nodes: types.map((type, i) => ({ id: `n${i}`, type, params: {} })),
      edges: [],
    });
    expect(
      layersBesideDog(graph("input", "human_approval", "injection_classifier", "pattern_guard")),
    ).toEqual(["luoi", "chuong"]);
    expect(layersBesideDog(graph("input", "pattern_guard", "injection_classifier"))).toEqual([
      "luoi",
    ]);
    expect(layersBesideDog(graph("input", "human_approval"))).toEqual(["chuong"]);
    expect(layersBesideDog(graph("input", "injection_classifier", "action_llm"))).toEqual([]);
  });
});
