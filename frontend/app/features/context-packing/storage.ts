/**
 * Đóng thùng context's record in this browser: the ladder's shape and parser (`../ops/storage.ts`)
 * under its own key, with `configKey` holding `packingKey`. Best stars live in `vg-progress-v1`.
 * The projector (`?chieu=1`) reads and writes neither (`useLevelRecord`).
 */

import type { OpsRecord } from "../ops/ladder";
import { useLevelRecord } from "../ops/record";
import { readRecordAt, saveRecordAt } from "../ops/storage";

export const PACKING_KEY = "vg.market.v1.context-packing";

const read = (): OpsRecord => readRecordAt(PACKING_KEY);
const save = (record: OpsRecord): boolean => saveRecordAt(PACKING_KEY, record);

export const usePackingRecord = () => useLevelRecord(read, save);
