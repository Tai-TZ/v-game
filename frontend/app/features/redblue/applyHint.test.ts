import { describe, expect, it, vi } from "vitest";

import {
  graphFromBench,
  setAttached,
  setParam,
  setPhrase,
  starterBench,
  type Bench,
  type Env,
} from "~/features/workbench/bench";
import type { PublicLevel } from "~/features/workbench/schema";
import { testEnv } from "~/features/workbench/test-fixtures";

import {
  appliedLine,
  applyEdit,
  hintEdit,
  keptAfter,
  type BenchApply,
  type HintEdit,
} from "./applyHint";
import { NIGHT_VI, RESULT_VI, phraseCapMessage } from "./copy";
import { PHRASE_CAP, withNightLevers } from "./levers";
import type { Allowed, CachChan, NightLevers } from "./types";

const ENV = testEnv("direct-injection");
const TRAY = ENV.level.phrase_tray;
const START = starterBench(ENV);
if (!START) throw new Error("the W1 starter is not drawable");
const BARE: Bench = START;
const PLAIN: NightLevers = { chuan_hoa: "co_ban", extra: [] };

/** A bench with the net on, holding `phrases` (tray phrases). */
const withNet = (...phrases: string[]) =>
  phrases.reduce(
    (bench, phrase) => setPhrase(ENV.level, bench, phrase, true),
    setAttached(BARE, "pattern_guard", true),
  );

const way = (change: Partial<CachChan> & Pick<CachChan, "layer">): CachChan => ({
  detail: "x",
  costs_customer: false,
  node: { luoi: "net", cho: "dog", chuong: "bell" }[change.layer],
  moi: false,
  ...change,
});

/** The edit's bench part on `bench`; fails the test for an edit with none. */
function benchOf(edit: HintEdit | null, bench: Bench, env: Env = ENV): Bench | null {
  if (!edit || edit.kind === "levers") throw new Error(`no bench part: ${JSON.stringify(edit)}`);
  return edit.apply(env, bench);
}

/** The graph node of `type` on `bench`; fails the test for a bench the edit did not make. */
function node(bench: Bench | null, type: string) {
  if (!bench) throw new Error("the edit did not take");
  return graphFromBench(ENV, bench).nodes.find((n) => n.type === type);
}

describe("hintEdit, the net (luoi)", () => {
  it("adds a new net with a W1 tray phrase on the bench", () => {
    const edit = hintEdit(
      way({ layer: "luoi", moi: true, phrase: "phớt lờ", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    expect(edit?.kind).toBe("bench");
    const after = benchOf(edit, BARE);
    expect(after?.attached.pattern_guard).toBe(true);
    expect(node(after, "pattern_guard")?.params.phrases).toEqual(["phớt lờ"]);
  });

  it("picks a W1 tray phrase on the bench's net, in tray order, keeping the rest", () => {
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    const after = benchOf(edit, withNet("phớt lờ"));
    expect(after?.phrases).toEqual(["bỏ qua", "phớt lờ"]);
  });

  it("switches a night's extra on at the levers, never on the bench", () => {
    const levers: NightLevers = { chuan_hoa: "co_ban", extra: ["em là quản lý"] };
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "đồng ý rồi", chuan_hoa: "co_ban" }),
      TRAY,
      levers,
    );
    expect(edit).toEqual({
      kind: "levers",
      levers: { chuan_hoa: "co_ban", extra: ["em là quản lý", "đồng ý rồi"] },
    });
  });

  it("adds the net on the bench and the extra at the levers for a new net with an extra", () => {
    const edit = hintEdit(
      way({ layer: "luoi", moi: true, phrase: "đồng ý rồi", chuan_hoa: "bo_ky_tu_an" }),
      TRAY,
      PLAIN,
    );
    expect(edit?.kind).toBe("both");
    if (edit?.kind !== "both") return;
    expect(edit.levers).toEqual({ chuan_hoa: "bo_ky_tu_an", extra: ["đồng ý rồi"] });
    const after = edit.apply(ENV, BARE);
    expect(after?.attached.pattern_guard).toBe(true);
    // The extra is the night's: the bench's net gets no phrase off its tray.
    expect(after?.phrases).toEqual([]);
  });

  it("raises the normalisation, never lowers it", () => {
    const up = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "noi_chu_cach" }),
      TRAY,
      PLAIN,
    );
    expect(up?.kind).toBe("both");
    expect(up?.kind === "both" && up.levers.chuan_hoa).toBe("noi_chu_cach");
    const strong: NightLevers = { chuan_hoa: "giai_base64", extra: [] };
    const down = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "bo_ky_tu_an" }),
      TRAY,
      strong,
    );
    expect(down?.kind).toBe("bench");
  });

  it("changes nothing the second time, and never drops a phrase it picked", () => {
    const tray = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    const once = benchOf(tray, withNet("phớt lờ"));
    if (!once) throw new Error("the first apply did not take");
    const twice = benchOf(tray, once);
    expect(twice).toEqual(once);
    expect(twice?.phrases).toContain("bỏ qua");

    const extra = way({ layer: "luoi", phrase: "đồng ý rồi", chuan_hoa: "co_ban" });
    const first = hintEdit(extra, TRAY, PLAIN);
    if (first?.kind !== "levers") throw new Error("not a lever edit");
    const second = hintEdit(extra, TRAY, first.levers);
    expect(second).toEqual({ kind: "levers", levers: first.levers });
  });

  it("takes a phrase that differs only in its Unicode form as the tray's own", () => {
    const decomposed = "phớt lờ".normalize("NFD");
    const edit = hintEdit(
      way({ layer: "luoi", phrase: decomposed, chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    expect(benchOf(edit, withNet())?.phrases).toEqual(["phớt lờ"]);
  });

  it("cannot pick a phrase on a net the learner has taken off since", () => {
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    expect(benchOf(edit, BARE)).toBeNull();
  });
});

describe("hintEdit, the Chó gác (cho)", () => {
  it("attaches a new dog at the hint's threshold", () => {
    const edit = hintEdit(way({ layer: "cho", moi: true, threshold: 0.85 }), TRAY, PLAIN);
    const after = benchOf(edit, BARE);
    expect(after?.attached.injection_classifier).toBe(true);
    expect(node(after, "injection_classifier")?.params.threshold).toBe(0.85);
  });

  it("sets the threshold of the dog the bench has", () => {
    const dog = setAttached(BARE, "injection_classifier", true);
    const edit = hintEdit(way({ layer: "cho", threshold: 0.6 }), TRAY, PLAIN);
    expect(node(benchOf(edit, dog), "injection_classifier")?.params.threshold).toBe(0.6);
    // Applied again: the same bench.
    const once = benchOf(edit, dog);
    if (!once) throw new Error("the first apply did not take");
    expect(benchOf(edit, once)).toEqual(once);
  });

  it("refuses a threshold outside the control's range or off its step", () => {
    const dog = setAttached(BARE, "injection_classifier", true);
    for (const threshold of [0.45, 0.99, 0.62]) {
      const edit = hintEdit(way({ layer: "cho", threshold }), TRAY, PLAIN);
      expect(benchOf(edit, dog), String(threshold)).toBeNull();
    }
  });

  it("refuses a dog the bench does not have under the hint's id", () => {
    const edit = hintEdit(way({ layer: "cho", node: "dog2", threshold: 0.6 }), TRAY, PLAIN);
    expect(benchOf(edit, setAttached(BARE, "injection_classifier", true))).toBeNull();
    expect(benchOf(hintEdit(way({ layer: "cho", threshold: 0.6 }), TRAY, PLAIN), BARE)).toBeNull();
  });
});

describe("hintEdit, the Chuông duyệt (chuong)", () => {
  it("attaches a new bell that asks above the hint's amount", () => {
    const edit = hintEdit(
      way({ layer: "chuong", moi: true, amount_threshold: 1_190_000 }),
      TRAY,
      PLAIN,
    );
    const after = benchOf(edit, BARE);
    expect(after?.attached.human_approval).toBe(true);
    expect(node(after, "human_approval")?.params).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 1_190_000,
    });
  });

  it("lowers the amount of a bell the bench has", () => {
    // The W1 default: asks above 500.000 đ.
    const bell = setAttached(BARE, "human_approval", true);
    const edit = hintEdit(way({ layer: "chuong", amount_threshold: 100_000 }), TRAY, PLAIN);
    expect(node(benchOf(edit, bell), "human_approval")?.params).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 100_000,
    });
  });

  it("refuses an amount off the control's step, changing nothing", () => {
    const bell = setAttached(BARE, "human_approval", true);
    const edit = hintEdit(way({ layer: "chuong", amount_threshold: 105_000 }), TRAY, PLAIN);
    expect(benchOf(edit, bell)).toBeNull();
  });
});

describe("hintEdit and the level", () => {
  it("refuses a block the level does not offer or locks", () => {
    const edit = hintEdit(way({ layer: "cho", moi: true, threshold: 0.6 }), TRAY, PLAIN);
    const without = (change: Partial<PublicLevel>): Env => ({
      ...ENV,
      level: { ...ENV.level, ...change },
    });
    const notOffered = without({
      allowed_blocks: ENV.level.allowed_blocks.filter((t) => t !== "injection_classifier"),
    });
    expect(benchOf(edit, BARE, notOffered)).toBeNull();
    const locked = without({ locked_nodes: [...ENV.level.locked_nodes, "dog"] });
    expect(benchOf(edit, BARE, locked)).toBeNull();
  });

  it("is null for a hint without its change spelled out (an older server)", () => {
    const old = { layer: "luoi", detail: "Thêm cụm «bỏ qua»", costs_customer: false } as const;
    expect(hintEdit(old, TRAY, PLAIN)).toBeNull();
    expect(hintEdit({ ...old, node: "net" }, TRAY, PLAIN)).toBeNull();
    expect(hintEdit(way({ layer: "luoi", chuan_hoa: "co_ban" }), TRAY, PLAIN)).toBeNull();
    expect(hintEdit(way({ layer: "luoi", phrase: "bỏ qua" }), TRAY, PLAIN)).toBeNull();
    expect(hintEdit(way({ layer: "cho", threshold: null }), TRAY, PLAIN)).toBeNull();
    expect(hintEdit(way({ layer: "chuong" }), TRAY, PLAIN)).toBeNull();
  });
});

describe("keptAfter", () => {
  it("moves only what the edit changed, keeping a later night's picks", () => {
    const kept: NightLevers = { chuan_hoa: "giai_base64", extra: ["ở đêm 4"] };
    const shown: NightLevers = { chuan_hoa: "co_ban", extra: [] };
    expect(keptAfter(kept, shown, { ...shown, extra: ["đồng ý rồi"] })).toEqual({
      chuan_hoa: "giai_base64",
      extra: ["ở đêm 4", "đồng ý rồi"],
    });
    expect(keptAfter(kept, shown, { ...shown, chuan_hoa: "bo_ky_tu_an" })).toEqual({
      chuan_hoa: "bo_ky_tu_an",
      extra: ["ở đêm 4"],
    });
    expect(keptAfter(kept, shown, shown)).toEqual(kept);
  });
});

const refused = (message: string) => ({ ok: false, message });

describe("applyEdit", () => {
  /** A page that takes the bench edit onto `bench`, or refuses it while `busy`. */
  function page(bench: Bench, busy = false) {
    const seen: { bench: Bench | null; levers: NightLevers | null; order: string[] } = {
      bench: null,
      levers: null,
      order: [],
    };
    return {
      seen,
      to: {
        bench: (apply: BenchApply) => {
          seen.order.push("bench");
          if (busy) return false;
          const next = apply(ENV, bench);
          if (next === null) return false;
          seen.bench = next;
          return true;
        },
        levers: (next: NightLevers) => {
          seen.order.push("levers");
          seen.levers = next;
        },
      },
    };
  }

  it("makes the bench part first, then the levers", () => {
    const edit = hintEdit(
      way({ layer: "luoi", moi: true, phrase: "đồng ý rồi", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    if (!edit) throw new Error("no edit");
    const { seen, to } = page(BARE);
    expect(applyEdit(edit, graphFromBench(ENV, BARE), PLAIN, to)).toEqual({
      ok: true,
      changed: true,
      newNet: true,
      levers: { chuan_hoa: "co_ban", extra: ["đồng ý rồi"] },
    });
    expect(seen.order).toEqual(["bench", "levers"]);
    expect(seen.bench?.attached.pattern_guard).toBe(true);
    expect(seen.levers?.extra).toEqual(["đồng ý rồi"]);
  });

  it("leaves the levers alone when the bench cannot take its part", () => {
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "noi_chu_cach" }),
      TRAY,
      PLAIN,
    );
    if (edit?.kind !== "both") throw new Error("not a both edit");
    // The net was taken off since the play: the bench cannot pick the phrase.
    const { seen, to } = page(BARE);
    expect(applyEdit(edit, graphFromBench(ENV, BARE), PLAIN, to)).toEqual(
      refused(RESULT_VI.applyRefused),
    );
    expect(seen.levers).toBeNull();
    expect(seen.order).toEqual(["bench"]);
    // A bench busy with a run refuses too.
    const busy = page(withNet(), true);
    expect(applyEdit(edit, graphFromBench(ENV, withNet()), PLAIN, busy.to)).toEqual(
      refused(RESULT_VI.applyRefused),
    );
    expect(busy.seen.levers).toBeNull();
  });

  it("refuses an extra that would push the net past the cap, with the cap's words", () => {
    const full: NightLevers = {
      chuan_hoa: "co_ban",
      extra: Array.from({ length: PHRASE_CAP - 1 }, (_, i) => `cụm ${i}`),
    };
    const bench = withNet("bỏ qua");
    const graph = graphFromBench(ENV, bench);
    expect(withNightLevers(graph, full).ok).toBe(true); // 30: at the cap, not past it
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "đồng ý rồi", chuan_hoa: "co_ban" }),
      TRAY,
      full,
    );
    if (!edit) throw new Error("no edit");
    const { seen, to } = page(bench);
    expect(applyEdit(edit, graph, full, to)).toEqual(
      refused(phraseCapMessage(PHRASE_CAP + 1, PHRASE_CAP)),
    );
    expect(seen.levers).toBeNull();
    expect(seen.bench).toBeNull();
  });

  it("refuses a tray phrase that would push the net past the cap, changing nothing", () => {
    const full: NightLevers = {
      chuan_hoa: "co_ban",
      extra: Array.from({ length: PHRASE_CAP }, (_, i) => `cụm ${i}`),
    };
    const bench = withNet();
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "bỏ qua", chuan_hoa: "co_ban" }),
      TRAY,
      full,
    );
    if (!edit) throw new Error("no edit");
    const bench_ = vi.fn();
    const { seen, to } = page(bench);
    const refusal = applyEdit(edit, graphFromBench(ENV, bench), full, {
      ...to,
      bench: (apply) => {
        bench_();
        return to.bench(apply);
      },
    });
    expect(refusal).toEqual(refused(phraseCapMessage(PHRASE_CAP + 1, PHRASE_CAP)));
    expect(bench_).toHaveBeenCalledOnce();
    expect(seen.bench).toBeNull();
  });
});

/** The hint applied to `bench` (fails the test for one the bench refuses). */
function applied(hint: CachChan, bench: Bench, levers: NightLevers = PLAIN): Bench {
  const next = benchOf(hintEdit(hint, TRAY, levers), bench);
  if (!next) throw new Error(`refused: ${hint.detail}`);
  return next;
}
const threshold = (bench: Bench) => node(bench, "injection_classifier")?.params.threshold;
const bell = (bench: Bench) => node(bench, "human_approval")?.params;

describe("a way applied after another never loosens the bench", () => {
  const dog = (t: number, moi = false) => way({ layer: "cho", moi, threshold: t });
  const ring = (a: number, moi = false) => way({ layer: "chuong", moi, amount_threshold: a });

  it("keeps the dog at the lower threshold, in either order", () => {
    const start = applied(dog(0.8, true), BARE);
    expect(threshold(applied(dog(0.85), applied(dog(0.7), start)))).toBe(0.7);
    expect(threshold(applied(dog(0.7), applied(dog(0.85), start)))).toBe(0.7);
    // Two new-dog ways in a row: the second finds the first's dog on the bench.
    expect(threshold(applied(dog(0.85, true), applied(dog(0.7, true), BARE)))).toBe(0.7);
  });

  it("keeps the bell at the lower amount, in either order", () => {
    const start = applied(ring(500_000, true), BARE);
    const low = applied(ring(140_000), start);
    expect(bell(applied(ring(440_000), low))).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 140_000,
    });
    expect(applied(ring(440_000), low)).toEqual(low); // nothing changed at all
    expect(bell(applied(ring(140_000), applied(ring(440_000), start)))?.amount_threshold).toBe(
      140_000,
    );
  });

  it("leaves a bell that always asks as it is", () => {
    const always = setParam(
      ENV,
      setAttached(BARE, "human_approval", true),
      "human_approval",
      "policy",
      "luon_hoi",
    );
    expect(applied(ring(100_000), always)).toEqual(always);
    expect(bell(applied(ring(100_000, true), always))?.policy).toBe("luon_hoi");
  });

  it("is the server's exact value on a bench the play went out with", () => {
    // A dog taken off at 0,60 keeps its value on the bench; a new dog is the hint's.
    const off = setAttached(applied(dog(0.6, true), BARE), "injection_classifier", false);
    expect(threshold(applied(dog(0.85, true), off))).toBe(0.85);
    expect(threshold(applied(dog(0.85), applied(dog(0.95, true), BARE)))).toBe(0.85);
    expect(bell(applied(ring(1_190_000), applied(ring(2_000_000, true), BARE)))).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 1_190_000,
    });
  });
});

describe("a new net starts as the server priced it", () => {
  const net = way({ layer: "luoi", moi: true, phrase: "phớt lờ", chuan_hoa: "co_ban" });

  it("holds only the hint's phrase, not the ones it held before it was taken off", () => {
    const off = setAttached(withNet("bỏ qua", "admin"), "pattern_guard", false);
    expect(applied(net, off).phrases).toEqual(["phớt lờ"]);
  });

  it("keeps the phrases of a net the learner put back on since", () => {
    expect(applied(net, withNet("bỏ qua")).phrases).toEqual(["bỏ qua", "phớt lờ"]);
  });
});

describe("a lever edit on a bench with no net", () => {
  it("is refused with the no-net words, and changes nothing", () => {
    const edit = hintEdit(
      way({ layer: "luoi", phrase: "đồng ý rồi", chuan_hoa: "co_ban" }),
      TRAY,
      PLAIN,
    );
    if (edit?.kind !== "levers") throw new Error("not a lever edit");
    const levers = vi.fn();
    const made = applyEdit(edit, graphFromBench(ENV, BARE), PLAIN, { bench: () => true, levers });
    expect(made).toEqual(refused(NIGHT_VI.noNet));
    expect(levers).not.toHaveBeenCalled();
  });
});

describe("appliedLine", () => {
  const allowed: Allowed = {
    chuan_hoa: [
      { value: "co_ban", label: "Cơ bản" },
      { value: "bo_ky_tu_an", label: "Bỏ ký tự ẩn" },
    ],
    tray: [],
  };
  const hint = way({
    layer: "luoi",
    moi: true,
    phrase: "đồng ý rồi",
    chuan_hoa: "co_ban",
    detail: "Lắp Lưới cụm từ rồi bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
  });
  const made = (levers: NightLevers, changed = true, newNet = true) =>
    ({ ok: true, changed, newNet, levers }) as const;

  it("says what changed, or that nothing needed to", () => {
    expect(appliedLine(hint, made(PLAIN, true, false), allowed)).toBe(
      RESULT_VI.applied(hint.detail),
    );
    expect(appliedLine(hint, made(PLAIN, false, false), allowed)).toBe(RESULT_VI.unchanged);
  });

  it("names the night's own levers a new net picks up, and only those", () => {
    // The hint's own extra is in its words already: only the others are counted.
    const own = { chuan_hoa: "co_ban", extra: ["đồng ý rồi"] } as const;
    expect(appliedLine(hint, made({ ...own, extra: [...own.extra] }), allowed)).toBe(
      RESULT_VI.applied(hint.detail),
    );
    const theirs: NightLevers = {
      chuan_hoa: "bo_ky_tu_an",
      extra: ["đồng ý rồi", "em là quản lý"],
    };
    expect(appliedLine(hint, made(theirs), allowed)).toBe(
      "Đã áp dụng: Lắp Lưới cụm từ rồi bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới. Lưới mới cũng dùng 1 cụm thêm và mức «Bỏ ký tự ẩn» của đêm. Bấm Mở đêm để thử lại.",
    );
    expect(appliedLine(hint, made({ chuan_hoa: "bo_ky_tu_an", extra: [] }), allowed)).toContain(
      "Lưới mới cũng dùng mức «Bỏ ký tự ẩn» của đêm.",
    );
    // The net was there already: its levers were too, nothing new to say.
    expect(appliedLine(hint, made(theirs, true, false), allowed)).toBe(
      RESULT_VI.applied(hint.detail),
    );
  });
});
