import { describe, expect, it } from "vitest";

import { mulberry32, type Rng } from "../ops/rng";
import {
  FIELDS,
  MIN_WORDS_VALUES,
  moveStation,
  NAIVE,
  PII_MODES,
  REFERENCE,
  STARTER,
  STATION_KINDS,
  UPSERT_MODES,
  WORKED_EXAMPLE,
  withStation,
  type Pipeline,
  type Station,
} from "./config";
import { CASES, RECORDS } from "./content";
import {
  gradeIntake,
  hintCase,
  lineageOf,
  pipelineFromKey,
  pipelineKey,
  praiseOf,
  totalsOf,
} from "./graded";
import { gradeCases } from "./grade";
import { runTwice } from "./pipeline";

/** A random station setting: on or off, with knobs drawn whatever the switch says. */
function randomStation(rng: Rng, on: boolean): Partial<Station> {
  return {
    on,
    fields: FIELDS.filter(() => rng.next() < 0.5),
    min: MIN_WORDS_VALUES[rng.int(0, MIN_WORDS_VALUES.length - 1)] ?? 0,
    mode: PII_MODES[rng.int(0, PII_MODES.length - 1)] ?? "che",
  };
}

/**
 * A deterministic sweep (mulberry32, so the same pipelines on every run). Each random pipeline
 * is followed by a twin that differs only in what cannot act: the off stations' knobs and
 * places. The twins make sure the sweep meets the same key twice; the random orders make
 * sure two different orders of the same acting stations meet too.
 */
function* pipelines(count: number): Generator<Pipeline> {
  const rng = mulberry32(7);
  for (let i = 0; i < count; i += 2) {
    let p: Pipeline = { ...STARTER, upsert: UPSERT_MODES[rng.int(0, 1)] ?? "noi_them" };
    for (const kind of STATION_KINDS)
      p = withStation(p, kind, randomStation(rng, rng.next() < 0.6));
    const shuffled = [...p.order];
    for (let j = shuffled.length - 1; j > 0; j -= 1) {
      const k = rng.int(0, j);
      const a = shuffled[j];
      const b = shuffled[k];
      if (a && b) [shuffled[j], shuffled[k]] = [b, a];
    }
    p = { ...p, order: shuffled };
    yield p;
    if (i + 1 >= count) break;
    let twin = p;
    for (const s of p.order.filter((st) => !st.on)) {
      twin = withStation(twin, s.kind, randomStation(rng, false));
      twin = moveStation(twin, s.kind, rng.int(0, STATION_KINDS.length - 1));
    }
    yield twin;
  }
}

const outcome = (p: Pipeline) => {
  const runs = runTwice(p, RECORDS);
  const g = gradeCases(runs.second.store, runs.second.added);
  return JSON.stringify([runs.second.store.map((r) => [r.id, r.noi_dung]), g.stars, g.passed]);
};

describe("the pipeline's key", () => {
  it("is the reference's order and settings, and short enough for storage", () => {
    expect(pipelineKey(REFERENCE)).toBe("n.v.fcb.w5.e.d.pc|g");
    expect(pipelineKey(WORKED_EXAMPLE)).toBe("n.v.fcb.e.d.pc.w10|g");
    expect(pipelineKey(STARTER)).toBe("-|a");
    const longest = withStation(
      withStation(REFERENCE, "required_fields", {
        fields: ["noi_dung", "ngay_ban_hanh", "hieu_luc_den"],
      }),
      "min_words",
      { min: 40 },
    );
    expect(pipelineKey(longest).length).toBeLessThanOrEqual(80);
  });

  it("tells apart the order and every setting a station reads", () => {
    const keys = [
      REFERENCE,
      ...Object.values(NAIVE),
      WORKED_EXAMPLE,
      withStation(REFERENCE, "pii", { mode: "chan" }),
      withStation(REFERENCE, "required_fields", { fields: ["noi_dung"] }),
      withStation(REFERENCE, "min_words", { min: 10 }),
      moveStation(REFERENCE, "pii", 0),
      moveStation(REFERENCE, "min_words", 6),
    ].map(pipelineKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("ignores what cannot act: an off station's place and knobs, no field, Cân at 0", () => {
    const off = withStation(REFERENCE, "min_words", { on: false });
    expect(pipelineKey(withStation(off, "min_words", { min: 35 }))).toBe(pipelineKey(off));
    expect(pipelineKey(moveStation(off, "min_words", 0))).toBe(pipelineKey(off));
    expect(pipelineKey(withStation(REFERENCE, "min_words", { min: 0 }))).toBe(pipelineKey(off));
    const noFields = withStation(REFERENCE, "required_fields", { fields: [] });
    expect(pipelineKey(noFields)).toBe(
      pipelineKey(withStation(REFERENCE, "required_fields", { on: false })),
    );
  });

  it("is canonical: one key, one run and one grade, over a sweep of pipelines", () => {
    const count = 400;
    const byKey = new Map<string, string>();
    const seen = { append: 0, overwrite: 0, mask: 0, block: 0, mixed: 0, orders: 0 };
    const orderOf = new Map<string, string>();
    for (const p of pipelines(count)) {
      const key = pipelineKey(p);
      const before = byKey.get(key);
      const out = outcome(p);
      if (before !== undefined) expect(out, key).toBe(before);
      byKey.set(key, out);
      seen[p.upsert === "noi_them" ? "append" : "overwrite"] += 1;
      const pii = p.order.find((s) => s.kind === "pii");
      if (pii?.on) seen[pii.mode === "chan" ? "block" : "mask"] += 1;
      if (p.order.some((s) => s.on) && p.order.some((s) => !s.on)) seen.mixed += 1;
      // Two keys with the same acting stations in another order.
      const set = key.split("|")[0]?.split(".").sort().join(".") ?? "";
      const other = orderOf.get(set);
      if (other !== undefined && other !== key) seen.orders += 1;
      orderOf.set(set, key);
    }
    // The sweep reached many pipelines, and met keys more than once.
    expect(byKey.size).toBeGreaterThan(150);
    expect(byKey.size).toBeLessThan(count);
    // Both upsert modes, both PII modes, and conveyors mixing on and off stations.
    expect(seen.append).toBeGreaterThan(50);
    expect(seen.overwrite).toBeGreaterThan(50);
    expect(seen.mask).toBeGreaterThan(30);
    expect(seen.block).toBeGreaterThan(30);
    expect(seen.mixed).toBeGreaterThan(count / 2);
    expect(seen.orders).toBeGreaterThan(10);
  });
});

describe("a key read back", () => {
  it("is a pipeline with the same key, run and grade, over the sweep", () => {
    for (const p of [
      STARTER,
      REFERENCE,
      WORKED_EXAMPLE,
      ...Object.values(NAIVE),
      ...pipelines(200),
    ]) {
      const key = pipelineKey(p);
      const back = pipelineFromKey(key);
      expect(back, key).not.toBeNull();
      if (!back) continue;
      expect(pipelineKey(back)).toBe(key);
      expect(outcome(back), key).toBe(outcome(p));
      expect(back.order.map((s) => s.kind).sort()).toEqual([...STATION_KINDS].sort());
    }
  });

  it("refuses what pipelineKey never writes", () => {
    for (const key of [
      "",
      "-",
      "n|",
      "n|x",
      "n.n|g",
      "w7|g",
      "w0|g",
      "f|g",
      "pz|g",
      "q|a",
      "n|g|g",
      "fbc|g",
    ]) {
      expect(pipelineFromKey(key), key).toBeNull();
    }
  });
});

describe("Chấm sao's view", () => {
  it("sums the cases by kind and counts the store, nothing per hidden case", () => {
    const view = gradeIntake(STARTER);
    expect(view.totals).toEqual({
      passed: 4,
      total: 10,
      byKind: {
        visible: { passed: 0, total: 3 },
        hidden: { passed: 4, total: 5 },
        trap: { passed: 0, total: 2 },
      },
      store: {
        count: 60,
        validCount: 22,
        lacking: 0,
        extra: 7,
        repeated: 29,
        sameContent: 1,
        unmaskedPii: 1,
        secondAdded: 30,
      },
    });
    expect(totalsOf(gradeIntake(REFERENCE).grade).passed).toBe(10);
    expect(JSON.stringify(view.totals)).not.toMatch(/lib-n1|tb-/u);
  });

  it("traces each failed case to the records that broke it and the station that should catch them", () => {
    const rows = gradeIntake(STARTER).lineage;
    expect(rows.map((r) => [r.n, r.kind])).toEqual([
      [1, "visible"],
      [2, "visible"],
      [3, "visible"],
      [5, "hidden"],
      [9, "trap"],
      [10, "trap"],
    ]);
    expect(rows[0]).toMatchObject({
      sample: { no: 1 },
      items: [
        {
          kind: "offender",
          id: "tb-04",
          why: "expired",
          until: "2026-01-10",
          station: "drop_expired",
        },
      ],
    });
    expect(rows[1]?.items).toEqual([
      { kind: "offender", id: "tb-25", why: "invalid", until: null, station: "validity" },
    ]);
    expect(rows[2]?.items).toEqual([{ kind: "duplicate", a: "tb-07", b: "tb-07b", nfd: true }]);
    expect(rows[3]).toEqual({
      n: 5,
      kind: "hidden",
      sample: null,
      items: [{ kind: "offender", id: "tb-24", why: "pii", until: null, station: "pii" }],
    });
    for (const row of rows.filter((r) => r.kind !== "visible")) expect(row.sample).toBeNull();
  });

  it("says where a missing answer went, never naming it", () => {
    // I-N2: Cân 25 drops tb-09, the only answer of trap #9.
    const view = gradeIntake(NAIVE["I-N2"]);
    expect(view.lineage).toEqual([
      {
        n: 9,
        kind: "trap",
        sample: null,
        items: [
          {
            kind: "dropped",
            station: "min_words",
            detail: { reason: "short", words: 17, min: 25 },
          },
        ],
      },
    ]);
    // The trap's answer is tb-09: the lineage says which station dropped it, never its id.
    expect(CASES.find((c) => c.kind === "trap")?.answer_id).toBe("tb-09");
    expect(JSON.stringify(view.lineage)).not.toContain("tb-09");
    // A same-id NFD twin in the top 3 points at Máy là chữ before Máy soi trùng.
    for (const p of [NAIVE["I-N3"], NAIVE["I-N5"]]) {
      expect(gradeIntake(p).lineage).toEqual([
        {
          n: 3,
          kind: "visible",
          sample: expect.objectContaining({ no: 3 }) as unknown,
          items: [{ kind: "duplicate", a: "tb-07", b: "tb-07b", nfd: true }],
        },
      ]);
    }
    // An answer in the store but outside the top 3 says so.
    const runs = runTwice(REFERENCE, RECORDS);
    const g = gradeCases(runs.second.store, 0);
    const first = g.cases[0];
    if (!first) throw new Error("no case");
    const pushed = { ...g, cases: [{ ...first, pass: false, answerIn: false }] };
    expect(lineageOf(pushed, runs)[0]?.items).toEqual([{ kind: "unranked" }]);
  });

  it("reads the praise off the graded store", () => {
    expect(gradeIntake(REFERENCE).praise).toEqual({
      stored: 22,
      eachOnce: true,
      secondAdded: 0,
      passed: 10,
      shortKept: true,
      masked: 1,
    });
    expect(gradeIntake(NAIVE["I-N4"]).praise).toMatchObject({
      stored: 22,
      eachOnce: false,
      secondAdded: 22,
      masked: 1,
    });
    expect(gradeIntake(NAIVE["I-N2"]).praise).toMatchObject({ shortKept: false, stored: 21 });
    const runs = runTwice(STARTER, RECORDS);
    expect(praiseOf(gradeCases(runs.second.store, 30), runs.second.store).masked).toBe(0);
  });

  it("points hint 1 at an expired notice's case first, then any failed case, then the store", () => {
    expect(hintCase(gradeIntake(STARTER))).toEqual({ n: 1, expired: true });
    expect(hintCase(gradeIntake(NAIVE["I-N2"]))).toEqual({ n: 9, expired: false });
    expect(hintCase(gradeIntake(NAIVE["I-N4"]))).toBeNull();
  });
});
