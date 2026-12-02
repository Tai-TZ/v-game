import { describe, expect, it } from "vitest";

import { DAY, HOUR, at } from "./config";
import { STAR_RULES, grade, nightPassesS2, scoreNight, type NightScore } from "./grade";
import type { Incident } from "./telemetry";
import { ep, flatSeries } from "./test-fixtures";

// A 3-day night: A from day 1 06:00 to 18:00, B on day 2 08:00–12:00, C from day 3 01:00 on.
const INCIDENTS: Incident[] = [
  { id: "A", start: at(1, 6), end: at(1, 18) - 1 },
  { id: "B", start: at(2, 8), end: at(2, 12) - 1 },
  { id: "C", start: at(3, 1), end: 3 * DAY - 1 },
];
const night = flatSeries(3 * DAY, INCIDENTS);

describe("scoreNight", () => {
  it("catches an incident with an episode of its metric that starts inside it", () => {
    const s = scoreNight(night, [
      ep(at(1, 9), at(1, 10), "p95_ms"),
      ep(at(2, 8), at(2, 8), "tu_choi"), // on its first bucket
      ep(3 * DAY - 1, 3 * DAY - 1, "so_chuoi"), // on C's last bucket
    ]);
    expect(s.caught).toEqual({ A: true, B: true, C: true });
    expect(s.ttdMinutes).toEqual({ A: 180, B: 0, C: (3 * DAY - 1 - at(3, 1)) * 5 });
    expect(s.allCaught).toBe(true);
    expect(s.meanTtd).toBeCloseTo((180 + 0 + (3 * DAY - 1 - at(3, 1)) * 5) / 3, 9);
    expect(s.falseAlarms).toBe(0);
  });

  it("does not count an episode on another metric, or one that started before", () => {
    const s = scoreNight(night, [
      ep(at(1, 7), at(1, 8), "loi_5xx"), // inside A, wrong metric
      ep(at(1, 5), at(1, 20), "p95_ms"), // running already when A starts
      ep(at(2, 9), at(2, 9), "p95_ms"), // inside B, wrong metric
    ]);
    expect(s.caught).toEqual({ A: false, B: false, C: false });
    expect(s.ttdMinutes).toEqual({ A: null, B: null, C: null });
    expect(s.meanTtd).toBeNull();
    expect(s.allCaught).toBe(false);
    // All three are false (sửa 2026-12-02): the p95 one started before A, so it overlapping A
    // does not make it a detection, and the other two are on the wrong metric.
    expect(s.falseAlarms).toBe(3);
  });

  it("counts an alarm that never stops as false, though it overlaps the incident", () => {
    // One p95 episode from bucket 0 to the end: it covers A but started 6 h before it.
    const always = scoreNight(night, [ep(0, 3 * DAY - 1, "p95_ms")]);
    expect(always.caught.A).toBe(false);
    expect(always.falseAlarms).toBe(1);
    // Starting inside A, or within 2 h after it ends, is not false, however long it lasts.
    const end = INCIDENTS[0]?.end ?? 0;
    expect(scoreNight(night, [ep(at(1, 6), 3 * DAY - 1, "p95_ms")]).falseAlarms).toBe(0);
    expect(scoreNight(night, [ep(end + 2 * HOUR, 3 * DAY - 1, "p95_ms")]).falseAlarms).toBe(0);
    expect(scoreNight(night, [ep(at(1, 6) - 1, at(1, 7), "p95_ms")]).falseAlarms).toBe(1);
  });

  it("takes the first episode for the TTD", () => {
    const s = scoreNight(night, [
      ep(at(1, 12), at(1, 12), "p95_ms", 1),
      ep(at(1, 7), at(1, 7), "p95_ms", 0),
    ]);
    expect(s.ttdMinutes.A).toBe(60);
  });

  it("gives 2 h of grace after an incident ends, and no more", () => {
    const end = INCIDENTS[0]?.end ?? 0;
    const grace = STAR_RULES.graceBuckets;
    expect(grace).toBe(2 * HOUR);
    const at2h = scoreNight(night, [ep(end + grace, end + grace + 3, "p95_ms")]);
    expect(at2h.falseAlarms).toBe(0);
    const past = scoreNight(night, [ep(end + grace + 1, end + grace + 3, "p95_ms")]);
    expect(past.falseAlarms).toBe(1);
    // Grace is for the incident's own metric only.
    expect(scoreNight(night, [ep(end + 1, end + 2, "tu_choi")]).falseAlarms).toBe(1);
  });

  it("counts the false alarms that start at night", () => {
    const s = scoreNight(night, [
      ep(at(1, 23), at(1, 23), "loi_5xx"), // 23:00
      ep(at(2, 3), at(2, 4), "loi_5xx"), // 03:00
      ep(at(2, 6), at(2, 6), "loi_5xx"), // 06:00: morning
      ep(at(2, 21, 55), at(2, 22, 30), "loi_5xx"), // starts 21:55: evening
    ]);
    expect(s.falseAlarms).toBe(4);
    expect(s.nightFalse).toBe(2);
    expect(s.falseEpisodes.map((e) => e.start)).toEqual([
      at(1, 23),
      at(2, 3),
      at(2, 6),
      at(2, 21, 55),
    ]);
  });
});

const n = (patch: Partial<NightScore>): NightScore => ({
  caught: { A: true, B: true, C: true },
  ttdMinutes: { A: 300, B: 30, C: 15 },
  falseAlarms: 0,
  nightFalse: 0,
  meanTtd: 115,
  allCaught: true,
  falseEpisodes: [],
  ...patch,
});

describe("grade", () => {
  it("gives 3 stars when every night catches all, fast, with at most one false alarm", () => {
    expect(
      grade([n({}), n({ falseAlarms: 1 }), n({ meanTtd: STAR_RULES.s2MaxMeanTtdMinutes })]),
    ).toEqual({
      stars: 3,
      s1: true,
      s2: true,
      s3: true,
      raw: { s2: true, s3: true },
      meanTtd: STAR_RULES.s2MaxMeanTtdMinutes,
      maxFalse: 1,
      worstTtd: { A: 300, B: 30, C: 15 },
    });
  });

  it("holds each incident to its own cap on every night, as well as the mean", () => {
    const caps = STAR_RULES.s2MaxTtdMinutes;
    expect(caps).toEqual({ A: 16 * 60, B: 120, C: 60, D: 120 });
    for (const [id, cap] of [
      ["A", caps.A],
      ["B", caps.B],
      ["C", caps.C],
    ] as const) {
      const at = (t: number) => n({ ttdMinutes: { A: 300, B: 30, C: 15, [id]: t }, meanTtd: 100 });
      expect(nightPassesS2(at(cap)), `${id} at its cap`).toBe(true);
      expect(nightPassesS2(at(cap + 5)), `${id} past its cap`).toBe(false);
      const g = grade([n({}), at(cap + 5)]);
      expect(g).toMatchObject({ stars: 2, s2: false, s3: true });
      expect(g.worstTtd[id]).toBe(cap + 5);
    }
    // The variant's D: 2 h.
    const withD = n({ ttdMinutes: { A: 300, B: 30, C: 15, D: caps.D + 5 } });
    expect(nightPassesS2(withD)).toBe(false);
    // A missed incident is past any cap.
    expect(nightPassesS2(n({ ttdMinutes: { A: 300, B: null, C: 15 } }))).toBe(false);
    expect(grade([n({}), n({ ttdMinutes: { A: 300, B: null, C: 15 } })]).worstTtd.B).toBeNull();
  });

  it("tests star 2 on the slowest night and star 3 on the noisiest", () => {
    const slow = grade([n({}), n({ meanTtd: STAR_RULES.s2MaxMeanTtdMinutes + 5 })]);
    expect(slow).toMatchObject({ stars: 2, s2: false, s3: true });
    expect(slow.meanTtd).toBe(STAR_RULES.s2MaxMeanTtdMinutes + 5);
    const noisy = grade([n({ falseAlarms: 2 }), n({})]);
    expect(noisy).toMatchObject({ stars: 2, s2: true, s3: false, maxFalse: 2 });
  });

  it("counts stars 2 and 3 only with star 1", () => {
    const missed = grade([n({}), n({ allCaught: false, caught: { A: true, B: false, C: true } })]);
    expect(missed).toMatchObject({ stars: 0, s1: false, s2: false, s3: false });
    expect(missed.raw).toEqual({ s2: true, s3: true });
  });

  it("fails star 2 when a night caught nothing, and grades no nights as 0", () => {
    const g = grade([n({}), n({ meanTtd: null, allCaught: false })]);
    expect(g.raw.s2).toBe(false);
    expect(g.meanTtd).toBe(115);
    expect(grade([])).toMatchObject({
      stars: 0,
      s1: false,
      raw: { s2: false, s3: false },
      meanTtd: null,
      maxFalse: 0,
    });
  });
});
