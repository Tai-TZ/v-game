/**
 * Ghi ray's record in this browser: the ladder's shape and parser (`../ops/storage.ts`) under its
 * own key, with `configKey` holding `routingKey`. Best stars live in `vg-progress-v1`. The
 * projector (`?chieu=1`) reads and writes neither (`useLevelRecord`).
 */

import type { OpsRecord } from "../ops/ladder";
import { useLevelRecord } from "../ops/record";
import { readRecordAt, saveRecordAt } from "../ops/storage";

export const ROUTING_KEY = "vg.market.v1.model-routing";

const read = (): OpsRecord => readRecordAt(ROUTING_KEY);
const save = (record: OpsRecord): boolean => saveRecordAt(ROUTING_KEY, record);

export const useRoutingRecord = () => useLevelRecord(read, save);
