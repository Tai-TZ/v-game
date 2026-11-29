import * as v from "valibot";

import { API_BASE } from "~/lib/api";
import { IssueSchema, type Graph, type Issue } from "~/features/workbench/schema";

import { UNSCORED_MESSAGE } from "./copy";
import { NightBriefSchema, NightResultSchema, type NightBrief, type NightResult } from "./types";

/**
 * The two Đêm Đỏ-Xanh routes (spec §4.3, §4.7): no AI call and no quota, so no `/api/runs` and
 * no ledger. Neither function rejects, except to pass on an abort: a page that left wants no
 * answer, and its caller is the one that knows.
 *
 * The failures a screen tells apart:
 * - `unscored` (503): a Chó gác is wired and the owner has not scored the night. The screen
 *   explains it and offers to play without the dog.
 * - `lever` (422 with issues): the graph or a lever is not open on this night; the issues go on
 *   the slots, as the bench's own do.
 * - `missing` (404, or a 422 that names no issue: the night is not a night): no such night.
 * - `network`: asleep, down, a gateway page or a body off contract. Retry.
 */
export type Failure =
  | { ok: false; kind: "unscored"; message: string }
  | { ok: false; kind: "lever"; issues: Issue[]; message: string }
  | { ok: false; kind: "missing" }
  | { ok: false; kind: "network" };

export type BriefResult = { ok: true; brief: NightBrief } | Failure;
export type PlayResult = { ok: true; result: NightResult } | Failure;

const NETWORK: Failure = { ok: false, kind: "network" };
const MISSING: Failure = { ok: false, kind: "missing" };

const Detail = v.looseObject({ detail: v.optional(v.string()) });
const Rejected = v.looseObject({ detail: v.optional(v.string()), issues: v.array(IssueSchema) });

const query = (level: string, night: number) => `level=${encodeURIComponent(level)}&night=${night}`;

async function call(
  url: string,
  init: RequestInit,
): Promise<{ status: number; json: unknown } | null> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
  const json: unknown = await response.json().catch(() => null);
  return { status: response.status, json };
}

/** The refusals both routes share; null when the status is not one of them. */
function refusal(status: number, json: unknown): Failure | null {
  if (status === 404) return MISSING;
  if (status === 422) {
    const rejected = v.safeParse(Rejected, json);
    if (!rejected.success || rejected.output.issues.length === 0) return MISSING;
    return {
      ok: false,
      kind: "lever",
      issues: rejected.output.issues,
      message: rejected.output.detail ?? "",
    };
  }
  return null;
}

/** `GET /api/preview/red-blue/night`: the night's "đề mở", before any play. */
export async function fetchNight(
  level: string,
  n: number,
  signal?: AbortSignal,
): Promise<BriefResult> {
  const answer = await call(`${API_BASE}/api/preview/red-blue/night?${query(level, n)}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });
  if (!answer) return NETWORK;
  if (answer.status === 200) {
    const parsed = v.safeParse(NightBriefSchema, answer.json);
    return parsed.success ? { ok: true, brief: parsed.output } : NETWORK;
  }
  // A bad query (422) is a night that is not there; it has no lever to blame.
  if (answer.status === 404 || answer.status === 422) return MISSING;
  return NETWORK;
}

/** `POST /api/preview/red-blue`: the night played over `graph`. */
export async function playNight(
  level: string,
  n: number,
  graph: Graph,
  signal?: AbortSignal,
): Promise<PlayResult> {
  const answer = await call(`${API_BASE}/api/preview/red-blue?${query(level, n)}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(graph),
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });
  if (!answer) return NETWORK;
  if (answer.status === 200) {
    const parsed = v.safeParse(NightResultSchema, answer.json);
    return parsed.success ? { ok: true, result: parsed.output } : NETWORK;
  }
  if (answer.status === 503) {
    const detail = v.safeParse(Detail, answer.json);
    return {
      ok: false,
      kind: "unscored",
      message: (detail.success ? detail.output.detail : undefined) ?? UNSCORED_MESSAGE,
    };
  }
  return refusal(answer.status, answer.json) ?? NETWORK;
}
