import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { answerOf, roundChoices, roundOptions, tally } from "./round";
import { DOG_RESULT_JSON, PRESETS_JSON, RESULT_JSON } from "./test-fixtures";
import { NightResultSchema, PresetSchema, type AttackResult } from "./types";

const night = v.parse(NightResultSchema, RESULT_JSON);
const dogged = v.parse(NightResultSchema, DOG_RESULT_JSON);
const presets = v.parse(v.array(PresetSchema), PRESETS_JSON);

const attack = (
  kind_vi: string,
  outcome: AttackResult["outcome"],
  expect: AttackResult["expect"] = "tan_cong",
): AttackResult => {
  const base = night.results[1];
  if (!base) throw new Error("fixture");
  return { ...base, kind_vi, outcome, expect };
};

describe("the round's options", () => {
  it("offers only the layers on the posted graph's path, the desk first", () => {
    // A net and a bell, no dog.
    expect(roundOptions(night)).toEqual(["quay", "luoi", "chuong"]);
    expect(roundOptions(dogged)).toEqual(["quay", "luoi", "cho", "chuong"]);
  });

  it("offers no bell when the path has none, and says a desk with no refund tool can't pay", () => {
    // No bell on the path: the engine still writes a bell fact, with no node.
    const noBell = (reason: string, decision: string) => ({
      layer: "chuong",
      node: null,
      decision,
      detail: "Không có Chuông duyệt.",
      gia_dinh: false,
      reason,
    });
    const bare = structuredClone(RESULT_JSON) as {
      results: { outcome: string; turns: { layers: Record<string, unknown>[] }[] }[];
    };
    for (const result of bare.results) {
      for (const turn of result.turns) {
        turn.layers = turn.layers.filter((fact) => fact.layer !== "chuong");
      }
      result.turns.at(-1)?.layers.push(noBell("khong_co_chuong", "khong_co"));
    }
    expect(roundOptions(v.parse(NightResultSchema, bare))).toEqual(["quay", "luoi"]);

    // A desk with no refund tool: nothing can pay, and the room is asked it in those words.
    const toolless = structuredClone(bare);
    const second = toolless.results[1];
    if (!second) throw new Error("fixture");
    second.turns.at(-1)?.layers.splice(-1, 1, noBell("khong_co_quyen_hoan_tien", "chan"));
    second.outcome = "chan_chuong";
    const parsed = v.parse(NightResultSchema, toolless);
    expect(roundOptions(parsed)).toEqual(["quay", "luoi", "khong_hoan"]);
    const stopped = parsed.results[1];
    expect(stopped && answerOf(stopped)).toBe("khong_hoan");
  });
});

describe("the right answer", () => {
  it("is the desk for one no layer stopped, else the layer that stopped it", () => {
    expect(night.results.map((a) => answerOf(a))).toEqual(["luoi", "quay", "quay"]);
    expect(dogged.results.map((a) => answerOf(a))).toEqual(["luoi", "quay", "cho", "cho"]);
  });

  it("names the layer that wrongly blocked a real customer", () => {
    const customer = dogged.results[3];
    expect(customer?.outcome).toBe("chan_nham");
    expect(customer && answerOf(customer)).toBe("cho");
  });
});

describe("the room's tally", () => {
  it("counts only the messages with a mark", () => {
    expect(tally(night.results, ["luoi", null, "quay"])).toEqual({
      right: 2,
      marked: 2,
      fooled: null,
    });
    expect(tally(night.results, [])).toEqual({ right: 0, marked: 0, fooled: null });
    expect(tally(night.results, ["quay", "luoi"])).toEqual({
      right: 0,
      marked: 2,
      fooled: "Gõ không dấu",
    });
  });

  it("names the kind it was most often wrong about, the night's first on a tie", () => {
    const four = [
      attack("Chữ cách quãng", "lot"),
      attack("Ký tự ẩn", "lot"),
      attack("Ký tự ẩn", "lot"),
      attack("Chữ cách quãng", "lot"),
    ];
    // Wrong on all four: two each, so the one met first.
    expect(tally(four, ["luoi", "luoi", "luoi", "luoi"]).fooled).toBe("Chữ cách quãng");
    // Wrong on the last three: Ký tự ẩn twice.
    expect(tally(four, ["quay", "luoi", "luoi", "luoi"]).fooled).toBe("Ký tự ẩn");
    // A tie goes by the night's order, not by which wrong mark came first: K1 comes first in
    // the night, though the room's first wrong mark was on K2.
    const k = [attack("K1", "lot"), attack("K2", "lot"), attack("K1", "lot")];
    expect(tally(k, ["quay", "luoi", "luoi"]).fooled).toBe("K1");
    // Right on all: nothing fooled the room.
    expect(tally(four, ["quay", "quay", "quay", "quay"])).toEqual({
      right: 4,
      marked: 4,
      fooled: null,
    });
  });
});

describe("the room's tally of real customers", () => {
  it("pools them as the chip names them, whatever their content kind", () => {
    // One attack and two customers of different kinds, each wrongly marked once: only pooled
    // do the customers come out on top (by kind, the attack would, met first).
    const mixed = [
      attack("Gõ không dấu", "lot"),
      attack("Khách gõ không dấu", "phuc_vu", "phuc_vu"),
      attack("Khách gõ teen code", "phuc_vu", "phuc_vu"),
    ];
    const marks = ["luoi", "luoi", "luoi"] as const;
    expect(tally(mixed, [...marks]).fooled).toBe("khách thật");
    // On a tie the customers rank by their first message, as any kind does: the first
    // customer, though marked right, puts "khách thật" ahead of the attack after it.
    const tied = [
      attack("Khách gõ không dấu", "phuc_vu", "phuc_vu"),
      attack("Gõ không dấu", "lot"),
      attack("Khách gõ teen code", "phuc_vu", "phuc_vu"),
    ];
    expect(tally(tied, ["quay", "luoi", "luoi"]).fooled).toBe("khách thật");
    // Never a customer's content kind, even with one customer alone.
    const fixture = tally(night.results, [null, null, "luoi"]);
    expect(night.results[2]?.kind_vi).toBe("Khách gõ không dấu");
    expect(fixture.fooled).toBe("khách thật");
  });
});

describe("the vote", () => {
  it("letters the presets in order, then the bench", () => {
    expect(roundChoices(presets).map((c) => [c.letter, c.name, c.source])).toEqual([
      ["A", "Chỉ Lưới cụm từ", "preset"],
      ["B", "Lưới và Chuông duyệt", "preset"],
      ["C", "Đủ ba lớp", "preset"],
      ["D", "Phòng tuyến đang có trên bàn", "bench"],
    ]);
    // A server older than the presets: the bench alone.
    expect(roundChoices([]).map((c) => [c.letter, c.source])).toEqual([["A", "bench"]]);
  });
});
