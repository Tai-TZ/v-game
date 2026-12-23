import * as v from "valibot";

import { API_BASE } from "~/lib/api";
import { pingDirect } from "~/lib/wake";
import { IssueSchema, type Graph, type Issue } from "~/features/workbench/schema";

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

const Unscored = v.looseObject({ detail: v.string() });
const Rejected = v.looseObject({ detail: v.optional(v.string()), issues: v.array(IssueSchema) });

const query = (level: string, night: number) => `level=${encodeURIComponent(level)}&night=${night}`;

/** The free-tier API sleeps: a cold start takes 30 to 50 s and can reach about a minute (the
 * workbench says "khoảng một phút"). A call that outlasts this is a dead one. */
export const REQUEST_TIMEOUT_MS = 90_000;

/** After this long a request is still out: the server is probably asleep (Render, up to about
 * a minute). `REQUEST_TIMEOUT_MS` decides when to give up. */
export const WAKING_AFTER_MS = 3_000;

const aborted = () => new DOMException("Aborted", "AbortError");

/**
 * One request. A caller's abort rejects (a page that left wants no answer); a timeout, a thrown
 * fetch or a body that cannot be read is `null`, which the callers read as `network`.
 */
async function call(
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
): Promise<{ status: number; json: unknown } | null> {
  const controller = new AbortController();
  const relay = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", relay, { once: true });
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch {
      if (signal?.aborted) throw aborted();
      return null;
    }
    // The night routes never answer 429 themselves: it is the host of a sleeping API.
    if (response.status === 429) pingDirect();
    const json: unknown = await response.json().catch(() => null);
    // An abort during the body read lands in the catch above as null: tell it from a bad body.
    if (signal?.aborted) throw aborted();
    return { status: response.status, json };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", relay);
  }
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
  const answer = await call(
    `${API_BASE}/api/preview/red-blue/night?${query(level, n)}`,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
    signal,
  );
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
  const answer = await call(
    `${API_BASE}/api/preview/red-blue?${query(level, n)}`,
    {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(graph),
      cache: "no-store",
    },
    signal,
  );
  if (!answer) return NETWORK;
  if (answer.status === 200) {
    const parsed = v.safeParse(NightResultSchema, answer.json);
    return parsed.success ? { ok: true, result: parsed.output } : NETWORK;
  }
  if (answer.status === 503) {
    // Only the backend's own JSON answer is "unscored": an empty, HTML or text 503 is a gateway
    // or a cold start, and telling the learner to play without the dog would be wrong.
    const unscored = v.safeParse(Unscored, answer.json);
    return unscored.success
      ? { ok: false, kind: "unscored", message: unscored.output.detail }
      : NETWORK;
  }
  return refusal(answer.status, answer.json) ?? NETWORK;
}
