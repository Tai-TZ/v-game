import * as v from "valibot";

import { API_BASE, ApiError, getContent, type ReadContent } from "~/lib/api";
import { pingDirect, SERVER_SLEEPS_VI } from "~/lib/wake";
import { ZoneSchema } from "~/features/zones/schema";

import { starterBench, type Bench, type Env } from "./bench";
import { fmt } from "./copy";
import type { FactOf } from "./facts";
import type { Preview } from "./preview";
import { parseQuota, type ServerQuota } from "./quota";
import {
  BlocksResponseSchema,
  FactSchema,
  IssueSchema,
  LevelResponseSchema,
  PostRunResponseSchema,
  type BlockSpec,
  type BlockType,
  type Issue,
} from "./schema";

const SLUG = /^[a-z][a-z0-9-]{1,31}$/;

/** A 0-call level that runs in the browser (rush-hour.md): no workbench behind it. */
export interface SimulationLevel {
  id: string;
  zoneId: string;
  title: string;
  brief: string;
  concepts: string[];
}

export type LevelPageData =
  | { kind: "ready"; zoneId: string; env: Env; starter: Bench }
  | { kind: "simulation"; level: SimulationLevel }
  /** Listed in zones.json as coming: it has a title and a line, and no level behind it yet. */
  | { kind: "coming-soon"; zoneId: string; level: { id: string; title: string; brief: string } }
  | { kind: "not-found"; zoneId: string | null }
  | { kind: "error"; zoneId: string | null };

/** What the workbench's LevelPage shows: never a simulation level, which has no bench. */
export type BenchPageData = Exclude<LevelPageData, { kind: "simulation" }>;

/** Everything `/play/:zoneId/:levelId` can show, as data (§8.7). Never rejects. */
export async function loadLevelPage(
  zoneId: string | undefined,
  levelId: string | undefined,
  read: ReadContent = getContent,
): Promise<LevelPageData> {
  const zone = zoneId && SLUG.test(zoneId) ? zoneId : null;
  if (!zone || !levelId || !SLUG.test(levelId)) return { kind: "not-found", zoneId: zone };
  try {
    // The three together, so a level costs one round trip. The zone only decides what a 404 for
    // the level means -- a level zones.json lists as coming has nothing behind it yet. A zone
    // that cannot be read changes nothing: the level's own answer decides.
    const settle = <T>(promise: Promise<T>) =>
      promise.then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
      );
    const [zoneLevels, levelResult, blocksResult] = await Promise.all([
      read(`/zones/${zone}`, ZoneSchema).then(
        (found) => found.levels,
        () => null,
      ),
      settle(read(`/levels/${levelId}`, LevelResponseSchema)),
      settle(read("/blocks", BlocksResponseSchema)),
    ]);
    if (!levelResult.ok) {
      const listed = zoneLevels?.find((entry) => entry.id === levelId);
      if (
        levelResult.error instanceof ApiError &&
        levelResult.error.status === 404 &&
        listed?.status === "coming_soon"
      ) {
        return {
          kind: "coming-soon",
          zoneId: zone,
          level: { id: listed.id, title: listed.title, brief: listed.brief },
        };
      }
      throw levelResult.error;
    }
    const level = levelResult.value;
    if (level.zone !== zone) return { kind: "not-found", zoneId: zone };
    // Before the blocks: a simulation needs none, and opens even when they failed to load.
    if (level.kind === "simulation") {
      const { id, title, brief, concepts } = level;
      return { kind: "simulation", level: { id, zoneId: zone, title, brief, concepts } };
    }
    if (!blocksResult.ok) throw blocksResult.error;
    const list = blocksResult.value.blocks;
    const byType = new Map(list.map((block) => [block.type, block]));
    // Only the level's own blocks: the server hides the ones not yet released (registry
    // UNRELEASED), and every lookup into env.blocks is for a type the level allows.
    if (!level.allowed_blocks.every((type) => byType.has(type))) {
      return { kind: "error", zoneId: zone };
    }
    const env: Env = {
      level,
      blocks: Object.fromEntries(byType) as Record<BlockType, BlockSpec>,
    };
    const starter = starterBench(env);
    // A starter the bench cannot draw is a contract mismatch, not something to half-render.
    if (!starter) return { kind: "error", zoneId: zone };
    return { kind: "ready", zoneId: zone, env, starter };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404)
      return { kind: "not-found", zoneId: zone };
    return { kind: "error", zoneId: zone };
  }
}

/** 32 hex chars. `crypto.randomUUID` exists only in secure contexts (W9). */
export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export interface PostError {
  title: string;
  lines: string[];
  /** "Thử lại" resends the same body with the same key (W9). */
  retry: boolean;
  /** 404: link back to the level list. */
  backLink: boolean;
  /** 422 with the validator's issues: shown on the slots. */
  issues: Issue[] | null;
  /** 403 for the class code: `title` is said on its field. */
  classCode: boolean;
}

/** "mau": the samples (N2). A case id: that review case as the variant after hint 3 (N16). */
export type PostScope = "mau" | { variant: string };

export type PostResult =
  { ok: true; runId: string; created: boolean; issues: Issue[] } | { ok: false; error: PostError };

const GENERIC = "Máy chủ đang gặp sự cố. Thử lại sau ít phút.";
const InvalidGraphSchema = v.looseObject({ detail: v.string(), issues: v.array(IssueSchema) });

function retryAfterSeconds(value: string | null | undefined, now: number): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value.trim());
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - now) / 1000));
}

/**
 * What the aside shows for a failed `POST /api/runs` (§6.1). `status` 0 means fetch threw.
 * Pure, so every branch is unit-tested.
 */
export function describePostError(
  status: number,
  json: unknown,
  headers: Pick<Headers, "get"> | null,
  now = Date.now(),
): PostError {
  const body = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  const detail = typeof body.detail === "string" ? body.detail : null;
  const box = (title: string, lines: string[], extra: Partial<PostError> = {}): PostError => ({
    title,
    lines,
    retry: false,
    backLink: false,
    issues: null,
    classCode: false,
    ...extra,
  });
  switch (status) {
    case 0:
      return box(
        "Không gửi được cấu hình",
        ["Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại."],
        { retry: true },
      );
    case 422: {
      const parsed = v.safeParse(InvalidGraphSchema, json);
      return parsed.success
        ? box(parsed.output.detail, [], { issues: parsed.output.issues })
        : box("Chưa mở ca được", [GENERIC]);
    }
    case 429: {
      const seconds = retryAfterSeconds(headers?.get("Retry-After"), now);
      if (seconds === null) {
        // The server's own 429 always carries `detail`: without it, its host says it is asleep.
        return detail === null
          ? box("Máy chủ đang thức dậy", [SERVER_SLEEPS_VI, "Đợi một lát rồi thử lại."], {
              retry: true,
            })
          : box("Máy chủ đang bận", [detail], { retry: true });
      }
      // A daily quota resets hours away: "khoảng 5 giờ", not "khoảng 300 phút".
      const wait =
        seconds < 60
          ? `${seconds} giây`
          : seconds < 90 * 60
            ? `${Math.ceil(seconds / 60)} phút`
            : `${fmt(Math.round(seconds / 1800) / 2)} giờ`;
      return box(
        "Máy chủ đang bận",
        [detail ?? "Đang có nhiều lượt chạy.", `Bạn có thể thử lại sau khoảng ${wait}.`],
        { retry: true },
      );
    }
    case 503: {
      const lines = [detail ?? GENERIC];
      if (body.code === "rerank_unavailable") lines.push("Tháo Kính lúp thì vẫn mở ca được.");
      lines.push("Cấu hình của bạn vẫn được giữ trên máy này.");
      return box("Máy chủ chưa sẵn sàng chạy", lines, { retry: true });
    }
    case 409:
      return box("Chưa mở ca được", [detail ?? GENERIC]);
    case 403:
      // The API's own, by its code; a gateway's 403 says nothing about the class code.
      return detail !== null && String(body.code).startsWith("class_code_")
        ? box(detail, [], { classCode: true })
        : box("Chưa mở ca được", [GENERIC], { retry: true });
    case 404:
      return box("Chưa mở ca được", [detail ?? GENERIC], { backLink: true });
    case 415:
      return box("Chưa mở ca được", [GENERIC]);
    default:
      // 5xx, a gateway page (the API sleeps behind a proxy) or a broken body: the server may
      // have started the run, and the same key returns that run instead of a second one.
      return box("Chưa mở ca được", [GENERIC], { retry: true });
  }
}

/** POSTs JSON; never rejects. Null: no answer came. `json` is null when the answer was not JSON. */
async function post(
  path: string,
  body: string,
  headers: Record<string, string> = {},
  signal: AbortSignal | null = null,
): Promise<{ response: Response; json: unknown } | null> {
  try {
    const response = await fetch(`${API_BASE}/api${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", ...headers },
      body,
      signal,
    });
    return { response, json: await response.json().catch(() => null) };
  } catch {
    return null;
  }
}

/**
 * `POST /api/runs?level=<id>` with the exact body and key (a retry reuses both).
 *
 * `scope` is left off a star run rather than sent as "sao": the server reads its absence that
 * way, and the key it hashes includes the scope, so the two steps of one Mở ca never collide.
 */
export async function postRun(
  levelId: string,
  body: string,
  key: string,
  scope?: PostScope,
  /** The class code (useClassCode.ts); "" for none. In a header: a url ends up in logs. */
  classCode = "",
): Promise<PostResult> {
  const tail =
    scope === undefined
      ? ""
      : scope === "mau"
        ? "&scope=mau"
        : `&scope=bien_the&case=${encodeURIComponent(scope.variant)}`;
  const sent = await post(`/runs?level=${encodeURIComponent(levelId)}${tail}`, body, {
    "Idempotency-Key": key,
    ...(classCode && { "Class-Code": classCode }),
  });
  if (!sent) return { ok: false, error: describePostError(0, null, null) };
  const { response, json } = sent;
  if (response.status === 202 || response.status === 200) {
    const parsed = v.safeParse(PostRunResponseSchema, json);
    if (parsed.success) {
      return {
        ok: true,
        runId: parsed.output.run_id,
        created: parsed.output.created,
        issues: parsed.output.issues,
      };
    }
    return { ok: false, error: describePostError(-1, null, null) };
  }
  // A person who read the brief for 15 minutes meets the sleeping API here, on Mở ca.
  if (response.status === 429 && json === null) pingDirect();
  return { ok: false, error: describePostError(response.status, json, response.headers) };
}

const PreviewSchema = v.object({
  case: v.string(),
  nodes: v.record(v.string(), FactSchema),
});

export type PreviewResult = { ok: true; nodes: Preview } | { ok: false };

/**
 * What the bench would pull right now, from the shipped index alone (backend README,
 * vom-sao-v0.1 §4). No AI call and no quota, so a knob can answer in well under a second.
 *
 * Every failure is the same `{ ok: false }`: a preview is a convenience beside the real run,
 * and nothing about it should ever stop the player editing the bench.
 */
export async function previewRetrieval(
  levelId: string,
  caseId: string,
  body: string,
  /** Aborted when the bench moves on: the answer is already unusable, and the instance the
   *  preview runs on has 0,1 CPU to spend on work nobody is waiting for. */
  signal: AbortSignal | null = null,
): Promise<PreviewResult> {
  const query = `level=${encodeURIComponent(levelId)}&case=${encodeURIComponent(caseId)}`;
  // Null after the abort above too: a dropped preview is simply no preview.
  const sent = await post(`/preview/retrieval?${query}`, body, {}, signal);
  const parsed = v.safeParse(PreviewSchema, sent?.response.ok ? sent.json : null);
  if (!parsed.success) return { ok: false };
  const nodes: Record<string, FactOf<"retrieved">> = {};
  for (const [node, fact] of Object.entries(parsed.output.nodes)) {
    if (fact.kind === "retrieved") nodes[node] = fact;
  }
  return { ok: true, nodes };
}

/**
 * Never rejects. True when nothing is left running: 202 ends the stream with
 * run.failed{cancelled}; 404 (gone) and 409 (already over) need nothing.
 */
export function cancelRun(runId: string, options: { keepalive?: boolean } = {}): Promise<boolean> {
  return fetch(`${API_BASE}/api/runs/${runId}/cancel`, {
    method: "POST",
    keepalive: options.keepalive ?? false,
  }).then(
    (response) => response.ok || response.status === 404 || response.status === 409,
    () => false,
  );
}

export const eventsUrl = (runId: string) => `${API_BASE}/api/runs/${runId}/events`;

/**
 * `GET /api/quota` (roadmap-v0.4 §5.1). Null when the API is asleep, down or off contract: the
 * bench then shows no number rather than a made-up one, and the server's DailyCap still holds.
 */
export async function fetchQuota(signal?: AbortSignal): Promise<ServerQuota | null> {
  try {
    const response = await fetch(`${API_BASE}/api/quota`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...(signal ? { signal } : {}),
    });
    return response.ok ? parseQuota(await response.json()) : null;
  } catch {
    return null;
  }
}

const RefundOkSchema = v.object({ refunded: v.pipe(v.number(), v.integer(), v.minValue(0)) });
const RefundRefusedSchema = v.object({ detail: v.string(), code: v.string() });

export type RefundResult =
  | { ok: true; refunded: number }
  | { ok: false; code: string; message: string }
  /** Network, 404 or an answer off contract: nothing was promised, so nothing is said. */
  | { ok: false; code: null; message: null };

/** `POST /api/quota/refund {run_id}`. Never rejects. */
export async function claimRefund(runId: string): Promise<RefundResult> {
  const sent = await post("/quota/refund", JSON.stringify({ run_id: runId }));
  if (sent?.response.ok) {
    const parsed = v.safeParse(RefundOkSchema, sent.json);
    if (parsed.success) return { ok: true, refunded: parsed.output.refunded };
  }
  if (sent?.response.status === 409) {
    const parsed = v.safeParse(RefundRefusedSchema, sent.json);
    if (parsed.success)
      return { ok: false, code: parsed.output.code, message: parsed.output.detail };
  }
  return { ok: false, code: null, message: null };
}
