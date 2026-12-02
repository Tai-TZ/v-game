import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addGrade, emptyRecord, GRADES_KEPT, openHint, type OpsRecord } from "./ladder";
import { opsKey, parseRecord, readOps, saveOps } from "./storage";

const LEVEL = "ops-rush-hour";
const grade = (configKey: string, at = 1) => ({ configKey, s1: false, s2: false, s3: false, at });

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("vg.ops.v1.<level>", () => {
  it("round-trips a record under the level's own key", () => {
    const record: OpsRecord = {
      ...openHint(addGrade(emptyRecord(), grade("a"))),
      lookedAfterHint1: true,
      variant: { star: 2, passed: true },
    };
    expect(saveOps(LEVEL, record)).toBe(true);
    expect(opsKey(LEVEL)).toBe("vg.ops.v1.ops-rush-hour");
    expect(JSON.parse(window.localStorage.getItem(opsKey(LEVEL)) ?? "null")).toEqual(record);
    expect(readOps(LEVEL)).toEqual(record);
  });

  it("parses record by record: a bad grade or field never wipes the good ones", () => {
    const parsed = parseRecord({
      grades: [grade("a", 1), { configKey: "b", s1: "yes" }, null, grade("c", 3)],
      hintsOpened: 7,
      lookedAfterHint1: true,
      lookedAfterHint2: "true",
      variant: { star: 4, passed: true },
    });
    expect(parsed).toEqual({
      grades: [grade("a", 1), grade("c", 3)],
      hintsOpened: 0,
      lookedAfterHint1: true,
      lookedAfterHint2: false,
      variant: null,
    });
    expect(parseRecord({ grades: "nope", hintsOpened: 2 }).hintsOpened).toBe(2);
  });

  it(`keeps one record per configuration and the last ${GRADES_KEPT}`, () => {
    const many = Array.from({ length: GRADES_KEPT + 3 }, (_, i) => grade(`k${i}`, i));
    const parsed = parseRecord({ grades: [...many, grade("k0", 99)] });
    expect(parsed.grades).toHaveLength(GRADES_KEPT);
    expect(parsed.grades.at(-1)).toEqual(grade("k0", 99));
    expect(parsed.grades.filter((g) => g.configKey === "k0")).toHaveLength(1);
  });

  it("reads blocked, missing or broken storage as an empty record", () => {
    expect(readOps(LEVEL)).toEqual(emptyRecord());
    window.localStorage.setItem(opsKey(LEVEL), "{not json");
    expect(readOps(LEVEL)).toEqual(emptyRecord());
    expect(readOps("Not A Slug")).toEqual(emptyRecord());
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readOps(LEVEL)).toEqual(emptyRecord());
  });

  it("saves best effort and never under a bad level id", () => {
    expect(saveOps("../x", emptyRecord())).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(saveOps(LEVEL, emptyRecord())).toBe(false);
  });
});
