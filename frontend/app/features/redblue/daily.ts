/** One UTC day, in milliseconds. */
const DAY_MS = 86_400_000;

/**
 * "Ca khó hôm nay" (spec §4.6, §4.8): the night picked out for the UTC day of `now`, the same for
 * every browser on that day, the next night on the next day, round again after the last. It
 * opens nothing and locks nothing: the nights still open one after another.
 *
 * UTC, not the browser's own day: `now / DAY_MS` counts days since the epoch, midnight UTC to
 * midnight UTC, whatever the time zone. A count below 1 (no nights) has no night to pick: 1.
 */
export function dailyNight(nightCount: number, now: number): number {
  if (!Number.isInteger(nightCount) || nightCount < 1) return 1;
  const day = Math.floor(now / DAY_MS);
  // `%` keeps the sign of a day before 1970: brought back into 0..count-1.
  return (((day % nightCount) + nightCount) % nightCount) + 1;
}
