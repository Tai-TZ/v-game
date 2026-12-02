/** Hand-made series for the control room's unit tests (tests only). */

import { SAMPLE_NORMAL, SAMPLE_PLAN, type Metric } from "./config";
import type { Episode } from "./rules";
import type { Incident, Series } from "./telemetry";

/**
 * A flat series of `buckets` buckets: 100 lượt hỏi a bucket, P95 2 800 ms, 6 % refusals, 0,5 %
 * 5xx, 1 200 series. `set` overrides single buckets afterwards.
 */
export function flatSeries(
  buckets: number,
  incidents: Incident[] = [],
  set?: (s: Series) => void,
): Series {
  const fill = (v: number) => new Float64Array(buckets).fill(v);
  const requests = fill(100);
  const refusals = fill(6);
  const errors = fill(0.5);
  const series: Series = {
    seed: 0,
    shape: null,
    buckets,
    values: {
      luot_hoi: requests,
      p95_ms: fill(2_800),
      tu_choi: fill(6),
      loi_5xx: fill(0.5),
      so_chuoi: fill(1_200),
    },
    counts: { requests, refusals, errors },
    incidents,
    plan: SAMPLE_PLAN,
    normal: SAMPLE_NORMAL,
    blips: [],
  };
  set?.(series);
  return series;
}

export const ep = (start: number, end: number, metric: Metric, rule = 0): Episode => ({
  start,
  end,
  rule,
  metric,
});
