import { describe, expect, it } from "vitest";

import {
  MIN_WORDS_VALUES,
  moveStation,
  NAIVE,
  REFERENCE,
  STARTER,
  STATION_KINDS,
  WORKED_EXAMPLE,
  withStation,
  type Pipeline,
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

/** A small deterministic generator, so the sweep is the same on every run. */
function* pipelines(count: number): Generator<Pipeline> {
  let seed = 7;
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  for (let i = 0; i < count; i += 1) {
    let p: Pipeline = { ...STARTER, upsert: next(2) === 0 ? "noi_them" : "ghi_de_theo_ma" };
    for (const kind of STATION_KINDS) {
      p = withStation(p, kind, {
        on: next(2) === 0,
        fields: (["noi_dung", "ngay_ban_hanh", "hieu_luc_den"] as const).filter(
          () => next(2) === 0,
        ),
        min: MIN_WORDS_VALUES[next(MIN_WORDS_VALUES.length)] ?? 0,
        mode: next(2) === 0 ? "che" : "chan",
      });
    }
    for (let k = 0; k < 4; k += 1) p = moveStation(p, STATION_KINDS[next(7)] ?? "pii", next(7));
    yield p;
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
    const byKey = new Map<string, string>();
    for (const p of pipelines(400)) {
      const key = pipelineKey(p);
      const seen = byKey.get(key);
      const out = outcome(p);
      if (seen !== undefined) expect(out, key).toBe(seen);
      byKey.set(key, out);
    }
    expect(byKey.size).toBeGreaterThan(100); // the sweep did reach many pipelines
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
