import { LEVEL_KEY_TERMS } from "~/features/glossary/placements";
import { termById } from "~/features/glossary/terms";
import { readMicro } from "~/features/micro/lastResult";
import { warmupsBefore } from "~/features/micro/registry";
import { NOTEBOOK_VI } from "~/features/redblue/copy";
import { nightSummary, readRedBlue, type NightSummary } from "~/features/redblue/storage";
import { PRINCIPLE_VI } from "~/features/workbench/copy";
import { loadHints } from "~/features/workbench/hints";
import { loadHistory } from "~/features/workbench/storage";
import type { Zone } from "~/features/zones/schema";

import { levelStars, readProgress, type Progress, type Stars } from "./progress";
import { readVisit, type Visit } from "./visit";

/**
 * Sổ ôn: everything this browser kept about each level the player has touched, read from the
 * stores that already exist (stars, run history, the warm-up's last result, hint picks, the last
 * visit, the Đêm Đỏ–Xanh nights) and joined to the level list. Nothing is written here and nothing leaves the browser.
 */

export interface NotebookLevel {
  id: string;
  title: string;
  stars: Stars;
  /** Newest of the last run, the last visit and the last warm-up; null when none has a time. */
  lastAt: number | null;
  warmups: { title: string; score: number; total: number }[];
  /** Names of the principles the player matched to a hint, each once, in the order met. */
  principles: string[];
  /** Glossary ids of the level's key terms (`termsFor`), when it has any. */
  termIds?: string[];
  /** The level's Đêm Đỏ–Xanh nights, when one was played: the highest held, and a best play
   * (the highest held night's, else the highest played night's). */
  nights?: Omit<NightSummary, "at">;
}

export interface NotebookZone {
  id: string;
  name: string;
  levels: NotebookLevel[];
}

export interface NotebookInput {
  progress: Progress;
  visit: Visit | null;
  /** Glossary ids of a level's key terms. Passed in, so `buildNotebook` stays pure. */
  termsFor?: (zoneId: string, levelId: string) => readonly string[] | undefined;
}

/** Reads this browser's stores. Every reader already treats blocked or corrupt storage as empty. */
export const readNotebookInput = (): NotebookInput => ({
  progress: readProgress(),
  visit: readVisit(),
  // Own keys only: a level id is a server slug, and `constructor` is one.
  termsFor: (_zone, level) =>
    Object.hasOwn(LEVEL_KEY_TERMS, level) ? LEVEL_KEY_TERMS[level] : undefined,
});

const newest = (times: readonly (number | undefined)[]) => {
  const known = times.filter((time): time is number => time !== undefined);
  return known.length > 0 ? Math.max(...known) : null;
};

/** The levels of open zones the player has any record of, grouped by zone in content order. */
export function buildNotebook(zones: readonly Zone[], input: NotebookInput): NotebookZone[] {
  const result: NotebookZone[] = [];
  for (const zone of zones) {
    if (zone.status !== "open") continue;
    const levels: NotebookLevel[] = [];
    for (const level of [...zone.levels].sort((a, b) => a.order - b.order)) {
      if (level.status !== "open") continue;
      const stars = levelStars(input.progress, zone.id, level.id);
      const runs = loadHistory(level.id);
      const visited = input.visit?.zone === zone.id && input.visit.level === level.id;
      const warmups = warmupsBefore(zone.id, level.id).flatMap((lesson) => {
        const last = readMicro(lesson.id);
        return last ? [{ title: lesson.title, ...last }] : [];
      });
      const picks = loadHints(level.id).picks.filter((pick) => pick.right);
      const principles = [...new Set(picks.map((pick) => PRINCIPLE_VI[pick.pick]))];
      const nights = nightSummary(readRedBlue(level.id));
      const touched =
        stars > 0 ||
        runs.length > 0 ||
        visited ||
        warmups.length > 0 ||
        principles.length > 0 ||
        nights !== null;
      if (!touched) continue;
      const termIds = input.termsFor?.(zone.id, level.id);
      levels.push({
        id: level.id,
        title: level.title,
        stars,
        lastAt: newest([
          ...runs.map((run) => run.at),
          visited ? input.visit?.at : undefined,
          ...warmups.map((warmup) => warmup.at),
          nights ? playedAt(nights.at) : undefined,
        ]),
        warmups: warmups.map(({ title, score, total }) => ({ title, score, total })),
        principles,
        ...(termIds && termIds.length > 0 && { termIds: [...termIds] }),
        ...(nights && {
          nights: {
            held: nights.held,
            night: nights.night,
            blocked: nights.blocked,
            total: nights.total,
          },
        }),
      });
    }
    if (levels.length > 0) result.push({ id: zone.id, name: zone.name, levels });
  }
  return result;
}

/** A night record's ISO time as a timestamp; undefined when it does not parse. */
const playedAt = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? undefined : at;
};

/** "đêm cao nhất giữ vững 2, tốt nhất chặn 5/6": the Đêm Đỏ–Xanh row of a level. */
export const nightsLine = (nights: NonNullable<NotebookLevel["nights"]>) =>
  NOTEBOOK_VI.detail(nights.held, nights.night, nights.blocked, nights.total);

/** 28/11/2026, the way a Vietnamese reader writes a date. */
export const formatDay = (at: number) => new Date(at).toLocaleDateString("vi-VN");

/** The plain-text summary "Chép tóm tắt" puts on the clipboard: no markup, one fact a line. */
export function summaryText(notebook: readonly NotebookZone[], now: number): string {
  const lines = [`Sổ ôn V-Game, ${formatDay(now)}`];
  for (const zone of notebook) {
    lines.push("", zone.name);
    for (const level of zone.levels) {
      const played = level.lastAt === null ? "" : `, lần cuối ${formatDay(level.lastAt)}`;
      lines.push(`- ${level.title}: ${level.stars}/3 sao${played}`);
      for (const warmup of level.warmups) {
        lines.push(`  Khởi động ${warmup.title}: ${warmup.score}/${warmup.total}`);
      }
      if (level.principles.length > 0) {
        lines.push(`  Nguyên lý đã gặp: ${level.principles.join("; ")}`);
      }
      const names = (level.termIds ?? []).flatMap((id) => termById(id)?.term ?? []);
      if (names.length > 0) lines.push(`  Từ khóa: ${names.join(", ")}`);
      if (level.nights) lines.push(`  ${NOTEBOOK_VI.label}: ${nightsLine(level.nights)}`);
    }
  }
  return lines.join("\n");
}
