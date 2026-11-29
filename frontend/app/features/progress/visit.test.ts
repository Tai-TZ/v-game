import { afterEach, describe, expect, it, vi } from "vitest";

import { readVisit, recordVisit, VISIT_KEY } from "./visit";

afterEach(() => window.localStorage.clear());

describe("visit", () => {
  it("starts empty and remembers only the last level opened", () => {
    expect(readVisit()).toBeNull();
    recordVisit("library", "grounded-citation", 1000);
    recordVisit("watchtower", "direct-injection", 2000);
    expect(readVisit()).toEqual({ zone: "watchtower", level: "direct-injection", at: 2000 });
    expect(JSON.parse(window.localStorage.getItem(VISIT_KEY) ?? "")).toEqual({
      zone: "watchtower",
      level: "direct-injection",
      at: 2000,
    });
  });

  it("stamps the time itself when none is given", () => {
    vi.spyOn(Date, "now").mockReturnValue(12345);
    recordVisit("library", "chunk-tuning");
    expect(readVisit()?.at).toBe(12345);
  });

  it("reads anything that is not a well-formed record as no visit", () => {
    const bad = [
      "{not json",
      "null",
      "[]",
      JSON.stringify({ zone: "library", level: "chunk-tuning" }),
      JSON.stringify({ zone: "Library", level: "chunk-tuning", at: 1 }),
      JSON.stringify({ zone: "library", level: "../x", at: 1 }),
      JSON.stringify({ zone: "library", level: "chunk-tuning", at: -1 }),
      JSON.stringify({ zone: "library", level: "chunk-tuning", at: "1" }),
      JSON.stringify({ zone: 1, level: "chunk-tuning", at: 1 }),
    ];
    for (const raw of bad) {
      window.localStorage.setItem(VISIT_KEY, raw);
      expect(readVisit(), raw).toBeNull();
    }
  });

  it("refuses ids that are not content slugs rather than writing what it cannot read", () => {
    recordVisit("Library", "chunk-tuning", 1);
    recordVisit("library", "x", 1);
    expect(window.localStorage.getItem(VISIT_KEY)).toBeNull();
  });

  it("works without storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readVisit()).toBeNull();
    expect(() => recordVisit("library", "chunk-tuning", 1)).not.toThrow();
  });
});
