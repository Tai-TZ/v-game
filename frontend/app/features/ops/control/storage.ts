/**
 * Phòng điều khiển's record in this browser: the zone's storage pattern (`../storage.ts`) under
 * `vg.ops.v1.ops-control-room`, the same shape as Giờ cao điểm's, with `configKey` holding the
 * rule set's `ruleSetKey`. Best stars live in `vg-progress-v1` (`recordStars`), never here. The
 * projector (`?chieu=1`) never reads or writes it (`useOpsRecord`).
 */

import type { OpsRecord } from "../ladder";
import { opsKey, readOps, saveOps } from "../storage";

export const CONTROL_LEVEL = "ops-control-room";
export const CONTROL_KEY = opsKey(CONTROL_LEVEL);

export const readControl = (): OpsRecord => readOps(CONTROL_LEVEL);
export const saveControl = (record: OpsRecord): boolean => saveOps(CONTROL_LEVEL, record);
