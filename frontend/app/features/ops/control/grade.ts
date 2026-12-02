/**
 * Scoring a night and grading the stars (control-room.md §4 "Chấm một đêm", §5).
 *
 * - **Caught:** incident X is caught when an episode of a rule watching X's metric
 *   (INCIDENT_METRIC) starts inside [X.start, X.end]. An alarm on another metric that happens to
 *   go off during X is not a detection (task-2 report: A covers about 38 % of the 14 days, so any
 *   noisy rule would "catch" it by chance).
 * - **TTD:** the first such episode's start − X.start, in minutes.
 * - **False alarm:** an episode that overlaps no incident of its own metric, each incident
 *   stretched by 2 h of grace after its end.
 * - **Stars** on every graded night: 1, every incident caught; 2, the night's mean TTD within
 *   the target; 3, at most one false alarm. Stars 2 and 3 count only with star 1.
 */

import { BUCKET_MIN, HOUR, INCIDENT_METRIC, isNight, type IncidentId } from "./config";
import type { Episode } from "./rules";
import type { Series } from "./telemetry";

export const STAR_RULES = {
  /** Star 2: each night's mean TTD over its incidents, in minutes. The scenario's 6 h. */
  s2MaxMeanTtdMinutes: 6 * 60,
  /** Star 3: false alarms in the 14 days, per night. */
  s3MaxFalse: 1,
  /** A false alarm's grace after an incident ends: 2 h. */
  graceBuckets: 2 * HOUR,
} as const;

export interface NightScore {
  caught: Partial<Record<IncidentId, boolean>>;
  ttdMinutes: Partial<Record<IncidentId, number | null>>;
  falseAlarms: number;
  /** Of the false alarms, those that start at night (config NIGHT). */
  nightFalse: number;
  /** The mean TTD of the caught incidents, minutes; null when none was caught. */
  meanTtd: number | null;
  /** Whether every incident of the night was caught. */
  allCaught: boolean;
  falseEpisodes: Episode[];
}

export function scoreNight(series: Series, episodes: readonly Episode[]): NightScore {
  const caught: NightScore["caught"] = {};
  const ttdMinutes: NightScore["ttdMinutes"] = {};
  const ttds: number[] = [];
  for (const inc of series.incidents) {
    const metric = INCIDENT_METRIC[inc.id];
    let first: number | null = null;
    for (const e of episodes) {
      if (e.metric === metric && e.start >= inc.start && e.start <= inc.end) {
        if (first === null || e.start < first) first = e.start;
      }
    }
    caught[inc.id] = first !== null;
    const ttd = first === null ? null : (first - inc.start) * BUCKET_MIN;
    ttdMinutes[inc.id] = ttd;
    if (ttd !== null) ttds.push(ttd);
  }
  const falseEpisodes = episodes.filter(
    (e) =>
      !series.incidents.some(
        (inc) =>
          INCIDENT_METRIC[inc.id] === e.metric &&
          e.start <= inc.end + STAR_RULES.graceBuckets &&
          e.end >= inc.start,
      ),
  );
  return {
    caught,
    ttdMinutes,
    falseAlarms: falseEpisodes.length,
    nightFalse: falseEpisodes.filter((e) => isNight(e.start)).length,
    meanTtd: ttds.length > 0 ? ttds.reduce((s, x) => s + x, 0) / ttds.length : null,
    allCaught: ttds.length === series.incidents.length,
    falseEpisodes,
  };
}

export interface Grade {
  stars: 0 | 1 | 2 | 3;
  s1: boolean;
  /** Stars 2 and 3 as they count: false without star 1. */
  s2: boolean;
  s3: boolean;
  /** The bare conditions, before the star-1 gate. */
  raw: { s2: boolean; s3: boolean };
  /**
   * The slowest night's mean TTD in minutes (what star 2 tests), over the caught incidents;
   * null when no night caught anything.
   */
  meanTtd: number | null;
  /** The most false alarms on any night (what star 3 tests). */
  maxFalse: number;
}

export function grade(nights: readonly NightScore[]): Grade {
  const any = nights.length > 0;
  const s1 = any && nights.every((n) => n.allCaught);
  const means = nights.map((n) => n.meanTtd);
  const known = means.filter((m): m is number => m !== null);
  const meanTtd = known.length > 0 ? Math.max(...known) : null;
  const maxFalse = Math.max(0, ...nights.map((n) => n.falseAlarms));
  const raw = {
    s2: any && means.every((m) => m !== null && m <= STAR_RULES.s2MaxMeanTtdMinutes),
    s3: any && maxFalse <= STAR_RULES.s3MaxFalse,
  };
  const s2 = s1 && raw.s2;
  const s3 = s1 && raw.s3;
  const stars = (Number(s1) + Number(s2) + Number(s3)) as Grade["stars"];
  return { stars, s1, s2, s3, raw, meanTtd, maxFalse };
}
