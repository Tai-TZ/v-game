/**
 * Cổng nạp liệu's record in this browser (design §3.10): the zone's storage pattern
 * (`../ops/storage.ts`, same shape and parser) under its own key, `vg.intake.v1.library-intake`,
 * with `configKey` holding the pipeline's `pipelineKey`. Best stars live in `vg-progress-v1`
 * (`recordStars`), never here. The projector (`?chieu=1`) never reads or writes it
 * (`useIntakeRecord`, through `useLevelRecord`).
 */

import { useLevelRecord } from "../ops/record";
import type { OpsRecord } from "../ops/ladder";
import { readRecordAt, saveRecordAt } from "../ops/storage";

export const INTAKE_LEVEL = "library-intake";
export const INTAKE_KEY = `vg.intake.v1.${INTAKE_LEVEL}`;

export const readIntake = (): OpsRecord => readRecordAt(INTAKE_KEY);
export const saveIntake = (record: OpsRecord): boolean => saveRecordAt(INTAKE_KEY, record);

/** The page's record: from storage, saved on every change, and memory only on the projector. */
export const useIntakeRecord = () => useLevelRecord(readIntake, saveIntake);
