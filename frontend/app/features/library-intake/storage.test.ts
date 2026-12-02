import { beforeEach, describe, expect, it } from "vitest";

import { addGrade, emptyRecord, openHint, type OpsRecord } from "../ops/ladder";
import { opsKey, parseRecord, readOps } from "../ops/storage";
import { NAIVE, REFERENCE, STARTER } from "./config";
import { pipelineKey } from "./graded";
import { INTAKE_KEY, INTAKE_LEVEL, readIntake, saveIntake } from "./storage";

beforeEach(() => window.localStorage.clear());

describe("vg.intake.v1.library-intake", () => {
  it("is the level's own key, apart from the zone's ops keys", () => {
    expect(INTAKE_KEY).toBe("vg.intake.v1.library-intake");
    expect(INTAKE_LEVEL).toBe("library-intake");
    expect(INTAKE_KEY).not.toBe(opsKey(INTAKE_LEVEL));
  });

  it("round-trips a record whose keys are pipelines, through the shared parser", () => {
    let record: OpsRecord = emptyRecord();
    [STARTER, REFERENCE, ...Object.values(NAIVE)].forEach((p, i) => {
      record = addGrade(record, {
        configKey: pipelineKey(p),
        s1: i > 0,
        s2: false,
        s3: false,
        at: i + 1,
      });
    });
    record = { ...openHint(record), variant: { star: 2, passed: true } };
    expect(saveIntake(record)).toBe(true);
    expect(readIntake()).toEqual(record);
    expect(parseRecord(JSON.parse(window.localStorage.getItem(INTAKE_KEY) ?? "null"))).toEqual(
      record,
    );
    // Nothing under the ops prefix.
    expect(window.localStorage.getItem(opsKey(INTAKE_LEVEL))).toBeNull();
    expect(readOps(INTAKE_LEVEL)).toEqual(emptyRecord());
  });

  it("reads blocked or broken storage as an empty record", () => {
    window.localStorage.setItem(INTAKE_KEY, "{not json");
    expect(readIntake()).toEqual(emptyRecord());
  });
});
