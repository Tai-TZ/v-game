import { hasStar, STARS_SAVED, type Progress } from "~/features/progress/progress";
import type { ZoneLocation, ZoneStatus, ZoneSummary } from "~/features/zones/schema";

import { SITES, SPEAKERS, type NpcId, type SiteId, type Speaker, type Vec2 } from "./layout";

/**
 * Status and name of each building before (or without) the zones API. The scene never waits
 * for the API (brief §4.3), so these match the content seed; the API wins when it answers.
 */
export const DEFAULT_STATUS: Readonly<Record<ZoneLocation, ZoneStatus>> = {
  library: "open",
  watchtower: "open",
  market: "coming_soon",
  operations: "open",
};

const FALLBACK_NAME: Readonly<Record<ZoneLocation, string>> = {
  library: "Thư viện",
  watchtower: "Tháp canh",
  market: "Chợ model",
  operations: "Trạm vận hành",
};

/** Level cô Lan's dialog opens: "Dạy trợ lý tra sách" (workbench-v0.1 §8.1). */
export const FIRST_LIBRARY_LEVEL = "grounded-citation";

export interface SiteInfo {
  location: ZoneLocation;
  /** Zone id for `/play/:zoneId`; the seed uses the location as the id. */
  zoneId: string;
  name: string;
  status: ZoneStatus;
  zone: ZoneSummary | null;
}

/** Every zone the hub knows by location, the operations zone too (its NPC leads there), though
 * only the `SiteId` ones have a building. A zone whose location is null has no entry. */
export type SiteInfoMap = Readonly<Record<ZoneLocation, SiteInfo>>;

export function siteInfo(zones: readonly ZoneSummary[] | null): SiteInfoMap {
  const entry = (location: ZoneLocation): SiteInfo => {
    const zone = zones?.find((candidate) => candidate.location === location) ?? null;
    return {
      location,
      zoneId: zone?.id ?? location,
      name: zone?.name ?? FALLBACK_NAME[location],
      status: zone?.status ?? DEFAULT_STATUS[location],
      zone,
    };
  };
  return {
    library: entry("library"),
    watchtower: entry("watchtower"),
    market: entry("market"),
    operations: entry("operations"),
  };
}

/**
 * How a zone building looks (N9, 2026-10-08): scaffolded and pale until its zone opens; open
 * with a lit door; windows lit too once the player has a star on any of its levels.
 */
export type SiteLook = "coming_soon" | "open" | "lit";

export function siteLook(status: ZoneStatus, starred: boolean): SiteLook {
  if (status !== "open") return "coming_soon";
  return starred ? "lit" : "open";
}

/**
 * The look of every building, from the zone statuses and the stars stored under each zone id.
 * Until stars are saved (`STARS_SAVED`), every open zone counts as starred.
 */
export function siteLooks(
  sites: SiteInfoMap,
  progress: Progress,
  starsSaved = STARS_SAVED,
): Record<SiteId, SiteLook> {
  const look = ({ status, zoneId }: SiteInfo) =>
    siteLook(status, !starsSaved || hasStar(progress, zoneId));
  return {
    library: look(sites.library),
    watchtower: look(sites.watchtower),
    market: look(sites.market),
  };
}

/** Things the player can stand next to and use. */
export type InteractTarget = Speaker | SiteId;

export const INTERACT_POINTS: readonly { id: InteractTarget; door: Vec2 }[] = [
  ...SPEAKERS.map(({ id, spot }) => ({ id, door: spot })),
  ...SITES.map((site) => ({ id: site.id, door: site.door })),
];

export const isSpeaker = (target: InteractTarget): target is Speaker =>
  SPEAKERS.some(({ id }) => id === target);

/** Display names of the NPCs, from the theme (`campus.npcs`). */
export type NpcNames = Readonly<Record<NpcId, { name: string }>>;

export interface Hint {
  text: string;
  /** False for buildings that are not open yet: the hint is information, not a button. */
  actionable: boolean;
}

/** Interaction hint copy, verbatim from the build brief §4 and npc-cast v0.4 §7.1. */
export function hintFor(target: InteractTarget, sites: SiteInfoMap, npcs: NpcNames): Hint {
  if (isSpeaker(target)) {
    const name = target === "lan" ? "cô Lan" : npcs[target].name;
    return { text: `Nhấn E hoặc chạm để nói chuyện với ${name}`, actionable: true };
  }
  const site = sites[target];
  return site.status === "open"
    ? { text: `Nhấn E để vào ${site.name}`, actionable: true }
    : { text: `${site.name} · Sắp mở`, actionable: false };
}
