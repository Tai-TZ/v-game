import { beforeEach, describe, expect, it } from "vitest";

import { addGrade, emptyRecord, openHint, type OpsRecord } from "../ladder";
import { opsKey, parseRecord, readOps } from "../storage";
import { MAX_RULES, THRESHOLD_DOMAINS, type Rule } from "./config";
import { ruleSetKey } from "./controlNights";
import { CONTROL_KEY, CONTROL_LEVEL, readControl, saveControl } from "./storage";

beforeEach(() => window.localStorage.clear());

const longest: Rule = {
  metric: "so_chuoi",
  kind: "nguong",
  threshold: THRESHOLD_DOMAINS.so_chuoi.nguong.max,
  window: 1440,
  hold: 60,
};

describe("vg.ops.v1.ops-control-room", () => {
  it("is the level's own key, apart from Giờ cao điểm's", () => {
    expect(CONTROL_KEY).toBe("vg.ops.v1.ops-control-room");
    expect(CONTROL_KEY).not.toBe(opsKey("ops-rush-hour"));
  });

  it("round-trips a record whose keys are rule sets, the longest one included", () => {
    const keys = [ruleSetKey([]), ruleSetKey(Array.from({ length: MAX_RULES }, () => longest))];
    let record: OpsRecord = emptyRecord();
    keys.forEach((configKey, i) => {
      record = addGrade(record, { configKey, s1: false, s2: false, s3: false, at: i + 1 });
    });
    record = { ...openHint(record), variant: { star: 1, passed: false } };
    expect(saveControl(record)).toBe(true);
    expect(readControl()).toEqual(record);
    expect(readOps(CONTROL_LEVEL)).toEqual(record);
    // The shared parser keeps keys up to 80 characters: a rule set's key always fits.
    expect(parseRecord(JSON.parse(window.localStorage.getItem(CONTROL_KEY) ?? "null"))).toEqual(
      record,
    );
    expect(readOps("ops-rush-hour")).toEqual(emptyRecord());
  });
});
