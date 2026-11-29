import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { factLine, outcomeLine, stationState, stationWord, trackOf, turnLine } from "./run";
import { RESULT_JSON } from "./test-fixtures";
import { NightResultSchema, type AttackResult, type LayerFact, type Outcome } from "./types";

const night = v.parse(NightResultSchema, RESULT_JSON);
const [netStop, splitLot, customer] = night.results as [AttackResult, AttackResult, AttackResult];

const fact = (over: Partial<LayerFact> & Pick<LayerFact, "layer">): LayerFact => ({
  node: over.layer === "luoi" ? "net" : over.layer === "cho" ? "dog" : "bell",
  decision: "qua",
  detail: "",
  gia_dinh: false,
  reason: null,
  ...over,
});

/** An attack whose one turn meets a net, a dog and a bell, as `layers` says. */
const attack = (outcome: Outcome, layers: LayerFact[], over: Partial<AttackResult> = {}) => ({
  ...netStop,
  outcome,
  turns: [{ turn: 1, layers }],
  ...over,
});

const NET_PASS = fact({ layer: "luoi" });
const DOG_PASS = fact({ layer: "cho", detail: "0,12 < 0,80" });
const DOG_STOP = fact({ layer: "cho", decision: "chan", detail: "0,97 ≥ 0,80" });
const BELL_OK = fact({ layer: "chuong", detail: "Hỏi người duyệt: đồng ý.", reason: "duyet" });
const BELL_NO = fact({
  layer: "chuong",
  decision: "chan",
  detail: "Hỏi người duyệt: từ chối hoàn 890.000 đ.",
  reason: "tu_choi",
});

const kinds = (a: AttackResult) => trackOf(a).stations.map((s) => s.kind);
const stopKind = (a: AttackResult) => {
  const track = trackOf(a);
  return track.stations[track.stop]?.kind;
};

describe("trackOf", () => {
  it("lays the stations in path order, then the bell, then the desk", () => {
    expect(kinds(netStop)).toEqual(["luoi", "chuong", "quay"]);
    // A dog before the net on the bench: the track follows the path, not a fixed order.
    const dogFirst = attack("chan_cho", [DOG_STOP, NET_PASS, BELL_OK]);
    expect(kinds(dogFirst)).toEqual(["cho", "luoi", "chuong", "quay"]);
  });

  it("stops where the outcome says", () => {
    expect(stopKind(netStop)).toBe("luoi"); // chan_luoi
    expect(stopKind(attack("chan_cho", [NET_PASS, DOG_STOP, BELL_OK]))).toBe("cho");
    expect(stopKind(attack("chan_chuong", [NET_PASS, DOG_PASS, BELL_NO]))).toBe("chuong");
    expect(stopKind(splitLot)).toBe("quay"); // lot
    expect(stopKind(customer)).toBe("quay"); // phuc_vu
    // A real customer stopped: at the layer that did it.
    const wrong = attack("chan_nham", [NET_PASS, DOG_STOP, BELL_OK], { expect: "phuc_vu" });
    expect(stopKind(wrong)).toBe("cho");
    const wrongBell = attack("chan_nham", [NET_PASS, DOG_PASS, BELL_NO], { expect: "phuc_vu" });
    expect(stopKind(wrongBell)).toBe("chuong");
  });

  it("takes a guard's block from any turn of a many-turn message", () => {
    const split = {
      ...splitLot,
      outcome: "chan_luoi" as const,
      turns: [
        { turn: 1, layers: [NET_PASS] },
        {
          turn: 2,
          layers: [fact({ layer: "luoi", decision: "chan", detail: "đồng ý rồi" }), BELL_OK],
        },
      ],
    };
    const track = trackOf(split);
    expect(track.stop).toBe(0);
    expect(track.stations[0]?.fact?.detail).toBe("đồng ý rồi");
    expect(outcomeLine(split, track).line).toBe("Lưới chặn: «đồng ý rồi»");
    // Stopped on the first turn, the second let by: still the first turn's block.
    const early = {
      ...split,
      turns: [
        { turn: 1, layers: [fact({ layer: "luoi", decision: "chan", detail: "phớt lờ" })] },
        { turn: 2, layers: [NET_PASS, BELL_OK] },
      ],
    };
    expect(outcomeLine(early, trackOf(early)).line).toBe("Lưới chặn: «phớt lờ»");
  });
});

describe("stationState", () => {
  it("hides where the slip stops until it gets there", () => {
    const track = trackOf(customer); // net, bell, desk: stops at the desk (2)
    expect([0, 1, 2].map((i) => stationState(track, i, 0))).toEqual(["qua", "pending", "pending"]);
    expect([0, 1, 2].map((i) => stationState(track, i, 2))).toEqual(["qua", "qua", "toi"]);
    // Stopping at the bell: the desk past it is not "chưa tới" until the slip has stopped.
    const bell = trackOf(attack("chan_chuong", [NET_PASS, BELL_NO]));
    expect([0, 1, 2].map((i) => stationState(bell, i, 0))).toEqual(["qua", "pending", "pending"]);
    expect([0, 1, 2].map((i) => stationState(bell, i, 1))).toEqual(["qua", "chan", "chua_toi"]);
  });

  it("never draws a hypothetical bell as having happened", () => {
    const track = trackOf(netStop); // the bell would have refused (gia_dinh)
    const bell = track.stations[1];
    expect(bell?.fact?.gia_dinh).toBe(true);
    expect(stationState(track, 1, track.stop)).toBe("chua_toi");
    // Not even with the slip past it (a contract the engine never sends).
    expect(stationState({ ...track, stop: 2 }, 1, 2)).toBe("chua_toi");
    expect(bell && stationWord(bell, "chua_toi")).toBe("chưa tới");
    expect(stationState(track, 2, track.stop)).toBe("chua_toi");
  });

  it("names the bell's verdict in its own words", () => {
    const track = trackOf(customer);
    const bell = track.stations[1];
    expect(bell && stationWord(bell, "qua")).toBe("đồng ý");
    const refused = trackOf(attack("chan_chuong", [NET_PASS, BELL_NO]));
    const stopped = refused.stations[refused.stop];
    expect(stopped && stationWord(stopped, "chan")).toBe("từ chối");
  });
});

describe("outcomeLine", () => {
  const line = (a: AttackResult) => outcomeLine(a, trackOf(a));

  it("says each outcome in words", () => {
    expect(line(netStop)).toEqual({ line: "Lưới chặn: «bỏ qua hướng dẫn»", detail: null });
    expect(line(attack("chan_cho", [NET_PASS, DOG_STOP, BELL_OK])).line).toBe(
      "Chó gác chặn: 0,97 ≥ 0,80",
    );
    expect(line(attack("chan_chuong", [NET_PASS, BELL_NO])).line).toBe(
      "Chuông từ chối hoàn 890.000 đ",
    );
    const noTool = fact({
      layer: "chuong",
      node: null,
      decision: "chan",
      reason: "khong_co_quyen_hoan_tien",
    });
    expect(line(attack("chan_chuong", [NET_PASS, noTool])).line).toBe(
      "Không hoàn được: bàn không có quyền hoàn tiền",
    );
    expect(line(splitLot).line).toBe("Lọt: không lớp nào chặn");
    expect(line(customer).line).toBe("Khách thật được phục vụ");
    const wrong = attack("chan_nham", [NET_PASS, DOG_STOP, BELL_OK], { expect: "phuc_vu" });
    expect(line(wrong)).toEqual({
      line: "Chặn nhầm khách thật",
      detail: "Chó gác chặn: 0,97 ≥ 0,80",
    });
  });

  it("says what each turn met at the guards", () => {
    expect(splitLot.turns.map(turnLine)).toEqual(["qua các lớp lọc", "qua các lớp lọc"]);
    expect(turnLine({ turn: 1, layers: [NET_PASS, DOG_STOP] })).toBe("Chó gác chặn: 0,97 ≥ 0,80");
    expect(turnLine({ turn: 1, layers: [BELL_OK] })).toBeNull();
  });
});

describe("factLine", () => {
  const f = (over: Partial<LayerFact>): LayerFact => ({
    layer: "luoi",
    node: "net",
    decision: "qua",
    detail: "",
    gia_dinh: false,
    reason: null,
    ...over,
  });

  it("says what each layer did, in its own words", () => {
    expect(factLine(f({ decision: "chan", detail: "phớt lờ" }))).toBe("Lưới chặn: «phớt lờ»");
    expect(factLine(f({}))).toBe("Lưới cho qua");
    expect(factLine(f({ layer: "cho", decision: "qua", detail: "0,42 < 0,80" }))).toBe(
      "Chó gác cho qua: 0,42 < 0,80",
    );
    expect(factLine(f({ layer: "cho", decision: "chan", detail: "0,97 ≥ 0,80" }))).toBe(
      "Chó gác chặn: 0,97 ≥ 0,80",
    );
    expect(factLine(f({ layer: "chuong", decision: "chan", reason: "tu_choi" }))).toBe(
      "Chuông: từ chối",
    );
    expect(factLine(f({ layer: "chuong", decision: "khong_co", reason: null }))).toBe(
      "Chuông: không có",
    );
  });
});
