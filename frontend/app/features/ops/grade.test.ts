import { describe, expect, it } from "vitest";

import { STAR_RULES, grade, passesS1, passesS2, passesS3 } from "./grade";
import { fakeResult } from "./test-fixtures";

describe("grade", () => {
  it("gives 3 stars when every seed passes all three", () => {
    expect(grade([fakeResult(), fakeResult(), fakeResult()])).toEqual({
      stars: 3,
      s1: true,
      s2: true,
      s3: true,
      raw: { s2: true, s3: true },
    });
  });

  it("needs star 1 on every seed: one seed under 90 % fails it", () => {
    const g = grade([fakeResult(), fakeResult({ answeredIn20Pct: 89.9 }), fakeResult()]);
    expect(g.s1).toBe(false);
    expect(passesS1(fakeResult({ answeredIn20Pct: 90 }))).toBe(true);
  });

  it("counts stars 2 and 3 only with star 1", () => {
    const g = grade([fakeResult({ answeredIn20Pct: 50 })]);
    expect(g.raw).toEqual({ s2: true, s3: true });
    expect(g).toMatchObject({ stars: 0, s1: false, s2: false, s3: false });
  });

  it("fails star 2 over the call budget or on a minute with more than 5 retries", () => {
    const budget = STAR_RULES.s2MaxCallsPerAnswer;
    expect(passesS2(fakeResult({ providerCalls: budget * 100, answered: 100 }))).toBe(true);
    expect(passesS2(fakeResult({ providerCalls: budget * 100 + 1, answered: 100 }))).toBe(false);
    expect(passesS2(fakeResult({ maxRetriesPerMinute: 5 }))).toBe(true);
    expect(passesS2(fakeResult({ maxRetriesPerMinute: 6 }))).toBe(false);
    expect(grade([fakeResult({ maxRetriesPerMinute: 6 })])).toMatchObject({
      stars: 2,
      s1: true,
      s2: false,
      s3: true,
    });
  });

  it("fails star 3 when the rider gets a 4th answer in a minute or a student is turned away", () => {
    expect(passesS3(fakeResult({ riderMaxPerMinute: 4 }))).toBe(false);
    expect(passesS3(fakeResult({ regularsBlockedByLimit: 1 }))).toBe(false);
    expect(grade([fakeResult(), fakeResult({ regularsBlockedByLimit: 1 })])).toMatchObject({
      stars: 2,
      s3: false,
    });
  });

  it("gives no star for no results", () => {
    expect(grade([]).stars).toBe(0);
  });

  it("keeps the scenario thresholds, with the call budget tuned at the gate", () => {
    expect(STAR_RULES.s1MinPct).toBe(90);
    expect(STAR_RULES.s2MaxRetriesPerMinute).toBe(5);
    expect(STAR_RULES.s3RiderMaxPerMinute).toBe(3);
    expect(STAR_RULES.s2MaxCallsPerAnswer).toBe(1.5);
  });
});
