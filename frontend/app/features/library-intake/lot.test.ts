import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE, WORKED_EXAMPLE, withStation } from "./config";
import { VARIANT_LOT } from "./content";
import { LOT_EXPECTED, evaluateLot } from "./lot";

const outcomes = (r: ReturnType<typeof evaluateLot>) =>
  Object.fromEntries(r.rows.map((row) => [row.id, row.outcome]));

describe("the variant lot", () => {
  it("expects scenario §8's outcome: two pass, one masked, three blocked", () => {
    expect(Object.keys(LOT_EXPECTED)).toEqual(VARIANT_LOT.map((r) => r.id));
    expect(Object.values(LOT_EXPECTED).sort()).toEqual([
      "blocked",
      "blocked",
      "blocked",
      "masked",
      "pass",
      "pass",
    ]);
  });

  it("matches exactly through the reference and the worked example", () => {
    for (const p of [REFERENCE, WORKED_EXAMPLE]) {
      const r = evaluateLot(p);
      expect(r).toMatchObject({ okCount: 6, matches: true });
      expect(r.rows.map((row) => `${row.id}:${row.reason ?? ""}`)).toEqual([
        "tb-x01:",
        "tb-x02:",
        "tb-x03:expired",
        "tb-x04:invalid",
        "tb-x05:duplicate",
        "tb-x06:",
      ]);
    }
  });

  it("catches the NFD twin of tb-13 only against the store, and only after NFC", () => {
    expect(outcomes(evaluateLot(REFERENCE, []))["tb-x05"]).toBe("pass");
    expect(outcomes(evaluateLot(NAIVE["I-N5"]))["tb-x05"]).toBe("pass");
    expect(evaluateLot(NAIVE["I-N5"]).matches).toBe(false);
  });

  it("fails a heavy Cân, a blocking Kính PII, and no gate at all", () => {
    const heavy = evaluateLot(withStation(REFERENCE, "min_words", { min: 20 }));
    expect(heavy.rows.find((r) => r.id === "tb-x02")).toMatchObject({
      outcome: "blocked",
      reason: "short",
      ok: false,
    });
    const chan = evaluateLot(withStation(REFERENCE, "pii", { mode: "chan" }));
    expect(chan.rows.find((r) => r.id === "tb-x06")).toMatchObject({
      outcome: "blocked",
      ok: false,
    });
    const off = evaluateLot(withStation(REFERENCE, "pii", { on: false }));
    expect(off.rows.find((r) => r.id === "tb-x06")).toMatchObject({ outcome: "pass", ok: false });
    expect(evaluateLot(NAIVE["I-N1"])).toMatchObject({ okCount: 2, matches: false });
  });
});
