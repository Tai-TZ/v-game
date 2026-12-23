/**
 * Lịch sử phình to's record in this browser: the ladder's shape and parser (`../ops/storage.ts`)
 * under its own key, with `configKey` holding `historyKey`. Best stars live in `vg-progress-v1`.
 * The projector (`?chieu=1`) reads and writes neither (`useLevelRecord`).
 */

import type { OpsRecord } from "../ops/ladder";
import { useLevelRecord } from "../ops/record";
import { readRecordAt, saveRecordAt } from "../ops/storage";

export const HISTORY_KEY = "vg.market.v1.history-compaction";

const read = (): OpsRecord => readRecordAt(HISTORY_KEY);
const save = (record: OpsRecord): boolean => saveRecordAt(HISTORY_KEY, record);

export const useHistoryRecord = () => useLevelRecord(read, save);
