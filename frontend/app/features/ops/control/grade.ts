/**
 * Scoring a night and grading the stars (control-room.md §4 "Chấm một đêm", §5).
 *
 * - **Caught:** incident X is caught when an episode of a rule watching X's metric
 *   (INCIDENT_METRIC) starts inside [X.start, X.end]. An alarm on another metric that happens to
 *   go off during X is not a detection (task-2 report: A covers about 38 % of the 14 days, so any
 *   noisy rule would "catch" it by chance).
 * - **TTD:** the first such episode's start − X.start, in minutes.
 * - **False alarm** (sửa 2026-12-02): an episode that does not START inside an incident of its
 *   own metric, each incident stretched by 2 h of grace after its end. Judged by the start, like
 *   catching: an alarm already ringing when the incident begins did not detect it, and one that
 *   rings all 14 days is a false alarm even though it overlaps the incident.
 * - **Stars** on every graded night: 1, every incident caught; 2, the night's mean TTD within
 *   the target AND each incident within its own cap (spec §4 "bắt tốt bằng": a slow leak may
 *   take half a day, a step change must not); 3, at most one false alarm. Stars 2 and 3 count
 *   only with star 1.
 */

import { BUCKET_MIN, HOUR, INCIDENT_METRIC, isNight, type IncidentId } from "./config";
import type { Episode } from "./rules";
import type { Series } from "./telemetry";

export const STAR_RULES = {
  /** Star 2: each night's mean TTD over its incidents, in minutes. The scenario's 6 h. */
  s2MaxMeanTtdMinutes: 6 * 60,
  /**
   * Star 2 (sửa 2026-12-02): each incident's own TTD cap, in minutes, on every night. B and D
   * are 1-hour-window problems, C is a 5-minute one, A is a slow leak.
   */
  s2MaxTtdMinutes: { A: 16 * 60, B: 2 * 60, C: 60, D: 2 * 60 } as Record<IncidentId, number>,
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
          e.start >= inc.start &&
          e.start <= inc.end + STAR_RULES.graceBuckets,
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
  /** Each incident's slowest TTD over the nights (null when some night missed it). */
  worstTtd: Partial<Record<IncidentId, number | null>>;
}

/** Whether a night meets star 2: its mean within the target, every incident within its cap. */
export function nightPassesS2(n: NightScore): boolean {
  if (n.meanTtd === null || n.meanTtd > STAR_RULES.s2MaxMeanTtdMinutes) return false;
  return (Object.keys(n.ttdMinutes) as IncidentId[]).every((id) => {
    const t = n.ttdMinutes[id];
    return t != null && t <= STAR_RULES.s2MaxTtdMinutes[id];
  });
}

export function grade(nights: readonly NightScore[]): Grade {
  const any = nights.length > 0;
  const s1 = any && nights.every((n) => n.allCaught);
  const means = nights.map((n) => n.meanTtd);
  const known = means.filter((m): m is number => m !== null);
  const meanTtd = known.length > 0 ? Math.max(...known) : null;
  const maxFalse = Math.max(0, ...nights.map((n) => n.falseAlarms));
  const raw = {
    s2: any && nights.every(nightPassesS2),
    s3: any && maxFalse <= STAR_RULES.s3MaxFalse,
  };
  const s2 = s1 && raw.s2;
  const s3 = s1 && raw.s3;
  const stars = (Number(s1) + Number(s2) + Number(s3)) as Grade["stars"];
  const worstTtd: Grade["worstTtd"] = {};
  for (const n of nights)
    for (const id of Object.keys(n.ttdMinutes) as IncidentId[]) {
      const t = n.ttdMinutes[id] ?? null;
      const prev = worstTtd[id];
      worstTtd[id] = prev === null || t === null ? null : Math.max(prev ?? 0, t);
    }
  return { stars, s1, s2, s3, raw, meanTtd, maxFalse, worstTtd };
}
