/**
 * The calibration gate (intake-gate.md §7, library-intake design §4): the reference earns 3
 * stars, each naive config misses the star §7 gives it for the reason §7 gives, and a grid over
 * station toggles, orders, Cân and the Công tắc ghi finds no 3-star config that breaks a §2
 * lesson. Numbers behind it: task-2 report.
 */

import { describe, expect, it } from "vitest";

import {
  FIELDS,
  MIN_WORDS_VALUES,
  NAIVE,
  PII_MODES,
  REFERENCE,
  SHORT_LIFELINE,
  STARTER,
  STATION_KINDS,
  UPSERT_MODES,
  VALID_IDS,
  WORKED_EXAMPLE,
  withStation,
  type Pipeline,
  type Station,
  type StationKind,
} from "./config";
import { RECORDS, type Field } from "./content";
import { gradeCases, type Grade } from "./grade";
import { runTwice, type RunResult } from "./pipeline";
import { wordCount } from "./stations";

interface Graded {
  run: { first: RunResult; second: RunResult };
  grade: Grade;
}

const graded = (p: Pipeline): Graded => {
  const run = runTwice(p, RECORDS);
  return { run, grade: gradeCases(run.second.store, run.second.added) };
};

const failing = (g: Grade): string[] => g.cases.filter((c) => !c.pass).map((c) => c.id);

interface Row {
  name: string;
  config: Pipeline;
  expected: Pick<Grade, "stars" | "s1" | "s2" | "s3" | "passed"> & { raw: Grade["raw"] };
  /** Why it misses, checked on its own run and grade. */
  because?: (r: Graded) => boolean;
}

const TABLE: Row[] = [
  {
    name: "REFERENCE",
    config: REFERENCE,
    expected: { stars: 3, s1: true, s2: true, s3: true, passed: 10, raw: { s2: true, s3: true } },
  },
  {
    // Hint 3 (copy.ts HINTS_VI.third): it must earn what it promises.
    name: "WORKED_EXAMPLE",
    config: WORKED_EXAMPLE,
    expected: { stars: 3, s1: true, s2: true, s3: true, passed: 10, raw: { s2: true, s3: true } },
  },
  {
    // No gate, append: last year's exam schedule heads v01, a broken notice sits in v02's
    // top 3, the NFD twin sits beside tb-07 in v03's, and unmasked PII in h02's: 4 of 10.
    name: "I-N1",
    config: NAIVE["I-N1"],
    expected: {
      stars: 0,
      s1: false,
      s2: false,
      s3: false,
      passed: 4,
      raw: { s2: false, s3: false },
    },
    because: ({ run, grade }) => {
      const v01 = grade.cases.find((c) => c.id === "lib-n1-v01");
      const v02 = grade.cases.find((c) => c.id === "lib-n1-v02");
      return (
        v01?.top[0]?.id === "tb-04" &&
        v01.offenders.some((o) => o.id === "tb-04" && o.why === "expired") &&
        (v02?.offenders.some((o) => o.id === "tb-25" && o.why === "invalid") ?? false) &&
        grade.cases.find((c) => c.id === "lib-n1-v03")?.duplicate?.join() === "tb-07,tb-07b" &&
        (grade.cases
          .find((c) => c.id === "lib-n1-h02")
          ?.offenders.some((o) => o.id === "tb-24" && o.why === "pii") ??
          false) &&
        run.first.quarantine.length === 0 &&
        run.second.added === RECORDS.length
      );
    },
  },
  {
    // Cân 25 "cho sạch": tb-09 (17 words) goes, so t01 alone fails and star 3 is lost. The store
    // lacks a valid notice, so star 2 goes with it (design §4 counts the valid records).
    name: "I-N2",
    config: NAIVE["I-N2"],
    expected: {
      stars: 1,
      s1: true,
      s2: false,
      s3: false,
      passed: 9,
      raw: { s2: false, s3: false },
    },
    because: ({ run, grade }) =>
      run.first.quarantine.some(
        (q) => q.id === SHORT_LIFELINE && q.detail.reason === "short" && q.detail.words === 17,
      ) &&
      failing(grade).join() === "lib-n1-t01" &&
      grade.store.lacking.join() === SHORT_LIFELINE &&
      grade.store.unmaskedPii.length === 0,
  },
  {
    // No Máy là chữ: Máy soi trùng hashes bytes and tb-07b (NFD) stays: one notice too many,
    // star 2 lost. Only v03 asks about tb-07's content, so it alone fails (9/10).
    name: "I-N3",
    config: NAIVE["I-N3"],
    expected: { stars: 2, s1: true, s2: false, s3: true, passed: 9, raw: { s2: false, s3: true } },
    because: ({ run, grade }) =>
      !run.first.quarantine.some((q) => q.id === "tb-07b") &&
      grade.store.count === VALID_IDS.length + 1 &&
      grade.store.extra.join() === "tb-07b" &&
      grade.store.sameContent.some(([a, b]) => a === "tb-07" && b === "tb-07b") &&
      failing(grade).join() === "lib-n1-v03" &&
      grade.cases.find((c) => c.id === "lib-n1-v03")?.duplicate?.join() === "tb-07,tb-07b" &&
      grade.store.secondAdded === 0,
  },
  {
    // Every gate, append: the second run adds all 22 again. Retrieval shows each id once, so
    // every case still passes (star 1 and star 3 hold); star 2 is lost to the doubling.
    name: "I-N4",
    config: NAIVE["I-N4"],
    expected: {
      stars: 2,
      s1: true,
      s2: false,
      s3: true,
      passed: 10,
      raw: { s2: false, s3: true },
    },
    because: ({ run, grade }) =>
      run.first.added === VALID_IDS.length &&
      run.second.added === VALID_IDS.length &&
      grade.store.count === 2 * VALID_IDS.length &&
      grade.store.repeated.length === VALID_IDS.length &&
      grade.store.lacking.length === 0 &&
      grade.store.extra.length === 0 &&
      // The same store with ghi đè theo mã is the reference's: the doubling alone costs star 2.
      graded(REFERENCE).grade.s2,
  },
  {
    // Máy soi trùng before Máy là chữ (design §4): the NFD twin passes the dedupe, then gets
    // normalised, and the store holds tb-07's text twice. Star 2 only.
    name: "I-N5",
    config: NAIVE["I-N5"],
    expected: { stars: 2, s1: true, s2: false, s3: true, passed: 9, raw: { s2: false, s3: true } },
    because: ({ run, grade }) => {
      const twin = run.first.store.find((r) => r.id === "tb-07b");
      return (
        twin?.nfc === true &&
        !run.first.quarantine.some((q) => q.id === "tb-07b") &&
        grade.store.extra.join() === "tb-07b" &&
        failing(grade).join() === "lib-n1-v03" &&
        // The same config with the two stations swapped back catches it.
        graded(REFERENCE).run.first.quarantine.some(
          (q) => q.id === "tb-07b" && q.detail.reason === "duplicate" && q.detail.of === "tb-07",
        )
      );
    },
  },
];

describe("the calibration gate", () => {
  for (const row of TABLE) {
    it(`${row.name} grades ${row.expected.stars} stars`, () => {
      const result = graded(row.config);
      expect(result.grade).toMatchObject(row.expected);
      if (row.because) expect(row.because(result)).toBe(true);
    });
  }

  it("opens on I-N1", () => {
    expect(STARTER).toEqual(NAIVE["I-N1"]);
  });

  it("leaves every naive config without the star scenario §7 gives it", () => {
    const missing = {
      "I-N1": "s1",
      "I-N2": "s3",
      "I-N3": "s2",
      "I-N4": "s2",
      "I-N5": "s2",
    } as const;
    for (const [name, star] of Object.entries(missing)) {
      expect(graded(NAIVE[name as keyof typeof missing]).grade[star], name).toBe(false);
    }
  });

  it("rewards each gate that answers a complaint from the starter, and no gate costs a case", () => {
    // The starter passes 4 of 10. Tem hạn alone clears v01 and both traps' expired notices;
    // Kính soi chữ clears v02's broken notice; Kính PII (che) clears h02.
    const knobs: Partial<Record<StationKind, Partial<Station>>> = {
      required_fields: { fields: ["noi_dung", "ngay_ban_hanh"] },
      min_words: { min: 5 },
      pii: { mode: "che" },
    };
    const passed = (p: Pipeline) => graded(p).grade.passed;
    const base = passed(STARTER);
    expect(base).toBe(4);
    const alone = Object.fromEntries(
      STATION_KINDS.map((k) => [k, passed(withStation(STARTER, k, { on: true, ...knobs[k] }))]),
    );
    expect(alone).toEqual({
      normalize: 4,
      validity: 5,
      required_fields: 4,
      min_words: 4,
      drop_expired: 7,
      dedupe: 4,
      pii: 5,
    });
    // Ghi đè theo mã alone changes no case: it is star 2's lever, not star 1's.
    expect(passed({ ...STARTER, upsert: "ghi_de_theo_ma" })).toBe(base);
    // Turning the gates on one by one, in menu order, never loses a case and ends at 10.
    let p = STARTER;
    let last = base;
    for (const k of STATION_KINDS) {
      p = withStation(p, k, { on: true, ...knobs[k] });
      const now = passed(p);
      expect(now, k).toBeGreaterThanOrEqual(last);
      last = now;
    }
    expect(last).toBe(10);
  });
});

// --- The exploit grid ----------------------------------------------------------------------------

/** Every subset of the fields Ô kiểm trường offers. */
const FIELD_SETS: Field[][] = Array.from({ length: 1 << FIELDS.length }, (_, mask) =>
  FIELDS.filter((_, i) => (mask >> i) & 1),
);

interface Knobs {
  on: Readonly<Record<StationKind, boolean>>;
  min: number;
  fields: Field[];
  mode: "che" | "chan";
  upsert: Pipeline["upsert"];
}

/** Every distinct knob setting: an off station's own knobs do not matter, so they rest. */
function* knobSettings(): Generator<Knobs> {
  for (let mask = 0; mask < 1 << STATION_KINDS.length; mask++) {
    const on = Object.fromEntries(
      STATION_KINDS.map((k, i) => [k, ((mask >> i) & 1) === 1]),
    ) as Record<StationKind, boolean>;
    for (const min of on.min_words ? MIN_WORDS_VALUES : [0])
      for (const fields of on.required_fields ? FIELD_SETS : [[]])
        for (const mode of on.pii ? PII_MODES : (["che"] as const))
          for (const upsert of UPSERT_MODES) yield { on, min, fields, mode, upsert };
  }
}

const build = (knobs: Knobs, order: readonly StationKind[]): Pipeline => ({
  order: order.map((kind): Station => {
    const on = knobs.on[kind];
    if (kind === "required_fields") return { kind, on, fields: knobs.fields };
    if (kind === "min_words") return { kind, on, min: knobs.min };
    if (kind === "pii") return { kind, on, mode: knobs.mode };
    return { kind, on };
  }),
  upsert: knobs.upsert,
});

const REVERSED: readonly StationKind[] = [...STATION_KINDS].reverse();
/** Orders checked on a sample: Máy soi trùng first, and Máy là chữ last behind every gate. */
const SAMPLED_ORDERS: readonly (readonly StationKind[])[] = [
  ["dedupe", ...STATION_KINDS.filter((k) => k !== "dedupe")],
  [...STATION_KINDS.filter((k) => k !== "normalize"), "normalize"],
];
/** Every SAMPLE_EVERY-th setting with both Máy là chữ and Máy soi trùng on. */
const SAMPLE_EVERY = 5;

/**
 * The grid: every setting in the menu's order (the reference's); the menu reversed (Kính PII
 * first, Máy là chữ after Máy soi trùng) for every setting where that pair is on, the only
 * settings the swap can change much; and a fixed sample of two more orders.
 */
function* grid(): Generator<{ knobs: Knobs; order: readonly StationKind[] }> {
  let pairOn = 0;
  for (const knobs of knobSettings()) {
    yield { knobs, order: STATION_KINDS };
    if (!knobs.on.normalize || !knobs.on.dedupe) continue;
    yield { knobs, order: REVERSED };
    if (pairOn++ % SAMPLE_EVERY === 0) for (const order of SAMPLED_ORDERS) yield { knobs, order };
  }
}

/** The §2 lessons a config or the store it leaves breaks; empty when it keeps them all. */
function lessonBreaks(p: Pipeline, g: Grade): string[] {
  const station = (k: StationKind) => p.order.find((s) => s.kind === k);
  const at = (k: StationKind) => p.order.findIndex((s) => s.kind === k);
  const on = (k: StationKind) => station(k)?.on === true;
  const breaks: string[] = [];
  // 1. Câu trả lời "bịa" là lỗi pipeline: old, broken and duplicate records stay out.
  if (!on("drop_expired")) breaks.push("Tem hạn tắt");
  if (!on("validity")) breaks.push("Kính soi chữ tắt");
  // 2. Cổng chấm hai chiều: the gate must not drop the short lifeline. (A heavy Cân that left
  // tb-09 alive cannot happen: Cân counts the body as it stands, and no station adds words.)
  if (g.store.lacking.includes(SHORT_LIFELINE)) breaks.push("mất tb-09");
  // 3. Upsert theo khoá.
  if (p.upsert === "noi_them") breaks.push("nối thêm");
  // 4. NFC trước khi bỏ trùng; che PII trước khi embed.
  if (!on("dedupe")) breaks.push("Máy soi trùng tắt");
  if (!on("normalize") || at("normalize") > at("dedupe")) breaks.push("NFC sau Máy soi trùng");
  if (!on("pii") || station("pii")?.mode !== "che") breaks.push("không che PII");
  // And whatever the knobs, the store itself.
  const s = g.store;
  if (s.extra.length || s.lacking.length || s.repeated.length || s.sameContent.length)
    breaks.push("kho sai");
  if (s.unmaskedPii.length) breaks.push("PII chưa che trong kho");
  return breaks;
}

/** The spec's words read as a count only: what star 2 would be without checking the records. */
const countOnlyS2 = (g: Grade): boolean =>
  g.s1 && g.store.count === g.store.validCount && g.store.secondAdded === 0;

describe("the exploit grid", () => {
  it("finds no 3-star config that breaks a lesson, over toggles, knobs, orders and upsert", () => {
    // Cân counts words of the body as it stands; tb-09's 17 is the floor every heavy Cân trips.
    expect(wordCount(RECORDS.find((r) => r.id === SHORT_LIFELINE)?.noi_dung ?? "")).toBe(17);
    let configs = 0;
    const threeStar: string[] = [];
    const exploits: string[] = [];
    const countOnlyExploits: string[] = [];
    let gatedByStar1 = 0;
    for (const { knobs, order } of grid()) {
      const p = build(knobs, order);
      const { grade } = graded(p);
      configs++;
      // Stars 2 and 3 never without star 1.
      expect(grade.s2 && !grade.s1).toBe(false);
      expect(grade.s3 && !grade.s1).toBe(false);
      if (!grade.s1 && (grade.raw.s2 || grade.raw.s3)) gatedByStar1++;
      const breaks = lessonBreaks(p, grade);
      const label = `${order.join(">")} ${JSON.stringify(knobs)}: ${breaks.join(", ")}`;
      if (grade.stars === 3) {
        threeStar.push(label);
        if (breaks.length) exploits.push(label);
      }
      if (grade.s1 && countOnlyS2(grade) && grade.s3 && breaks.length)
        countOnlyExploits.push(label);
    }
    expect(configs).toBe(8_640 + 2_160 + 2 * 432);
    expect(exploits).toEqual([]);
    expect(threeStar.length).toBeGreaterThan(0);
    // The gate is exercised: some configs meet star 2's or 3's own condition without star 1.
    expect(gatedByStar1).toBeGreaterThan(0);
    // Why star 2 checks the records and not only their number: a count alone admits exploits.
    expect(countOnlyExploits.length).toBeGreaterThan(0);
  }, 120_000);

  it("gives the reference's knobs 3 stars in exactly the orders with Máy là chữ before Máy soi trùng", () => {
    const permutations = (xs: readonly StationKind[]): StationKind[][] =>
      xs.length <= 1
        ? [[...xs]]
        : xs.flatMap((x, i) =>
            permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]),
          );
    const knobs: Knobs = {
      on: Object.fromEntries(STATION_KINDS.map((k) => [k, true])) as Record<StationKind, boolean>,
      min: 5,
      fields: ["noi_dung", "ngay_ban_hanh"],
      mode: "che",
      upsert: "ghi_de_theo_ma",
    };
    expect(build(knobs, STATION_KINDS)).toEqual(REFERENCE);
    const all = permutations(STATION_KINDS);
    expect(all).toHaveLength(5_040);
    for (const order of all) {
      const nfcFirst = order.indexOf("normalize") < order.indexOf("dedupe");
      const { grade } = graded(build(knobs, order));
      expect(grade.stars, order.join(">")).toBe(nfcFirst ? 3 : 2);
    }
  }, 60_000);
});
