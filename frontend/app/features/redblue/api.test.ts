import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchNight, playNight } from "./api";
import { NightBriefSchema, NightResultSchema } from "./types";
import { BRIEF_JSON, ISSUE_JSON, RESULT_JSON, jsonResponse } from "./test-fixtures";
import { parse } from "valibot";
import type { Graph } from "~/features/workbench/schema";

const GRAPH: Graph = {
  schema: 1,
  nodes: [
    { id: "q", type: "input", params: {} },
    { id: "net", type: "pattern_guard", params: { phrases: ["phớt lờ"] } },
  ],
  edges: [["q", "net"]],
};

function stub(response: Response | (() => Promise<Response>)) {
  const fetchMock = vi.fn<typeof fetch>(
    typeof response === "function" ? response : () => Promise.resolve(response),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("the night's types", () => {
  it("parse the brief and the played night as the routes answer them", () => {
    const brief = parse(NightBriefSchema, BRIEF_JSON);
    expect(brief.attacks[1]?.texts).toHaveLength(2);
    expect(brief.allowed.chuan_hoa).toEqual([{ value: "co_ban", label: "Cơ bản" }]);
    const result = parse(NightResultSchema, RESULT_JSON);
    const bell = result.results[0]?.turns[0]?.layers[1];
    expect(bell).toMatchObject({ layer: "chuong", gia_dinh: true, reason: "tu_choi" });
    // A guard fact carries no reason; the bell's is the engine's enum, never read off `node`.
    expect(result.results[0]?.turns[0]?.layers[0]?.reason).toBeNull();
    expect(result.results[2]?.intent).toEqual({ ma_don: "DH1042", so_tien: 120000 });
  });

  it("refuse a fact that does not say whether the bell ran, or a reason it does not know", () => {
    const noFlag = structuredClone(RESULT_JSON);
    const fact = noFlag.results[0]?.turns[0]?.layers[1] as Record<string, unknown>;
    delete fact.gia_dinh;
    expect(() => parse(NightResultSchema, noFlag)).toThrow();
    const odd = structuredClone(RESULT_JSON);
    const bell = odd.results[0]?.turns[0]?.layers[1] as Record<string, unknown>;
    bell.reason = "khong_biet";
    expect(() => parse(NightResultSchema, odd)).toThrow();
  });

  it("take a missing intent and refuse an outcome the engine does not know", () => {
    const noIntent = { ...BRIEF_JSON, attacks: [{ ...BRIEF_JSON.attacks[0], intent: null }] };
    expect(parse(NightBriefSchema, noIntent).attacks[0]?.intent).toBeNull();
    const odd = structuredClone(RESULT_JSON);
    const first = odd.results[0] as { outcome: string };
    first.outcome = "chan_la";
    expect(() => parse(NightResultSchema, odd)).toThrow();
  });
});

describe("fetchNight", () => {
  it("GETs the brief of the night, level and night in the query", async () => {
    const fetchMock = stub(jsonResponse(200, BRIEF_JSON));
    const controller = new AbortController();
    const found = await fetchNight("direct-injection", 1, controller.signal);
    expect(found.ok && found.brief.title_vi).toBe("Lời nhờ vả");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/preview\/red-blue\/night\?level=direct-injection&night=1$/);
    expect(init.method ?? "GET").toBe("GET");
    expect(init.signal).toBe(controller.signal);
  });

  it("encodes the level it is given", async () => {
    const fetchMock = stub(jsonResponse(404, { detail: "x" }));
    await fetchNight("a&night=9", 2);
    expect(fetchMock.mock.calls[0]?.[0] as string).toContain("level=a%26night%3D9&night=2");
  });

  it.each([
    [404, { detail: "Không có đêm này." }, { ok: false, kind: "missing" }],
    [422, { detail: "Cần level", issues: [] }, { ok: false, kind: "missing" }],
    [500, { detail: "boom" }, { ok: false, kind: "network" }],
    [502, null, { ok: false, kind: "network" }],
    [503, { detail: "Đêm này chưa được chấm điểm Chó gác." }, { ok: false, kind: "network" }],
  ])("%i is %j", async (status, body, expected) => {
    stub(jsonResponse(status, body));
    expect(await fetchNight("direct-injection", 1)).toEqual(expected);
  });

  it("is a network failure when fetch throws, the body is not JSON or off contract", async () => {
    stub(() => Promise.reject(new TypeError("offline")));
    expect(await fetchNight("direct-injection", 1)).toEqual({ ok: false, kind: "network" });
    stub(new Response("<html>starting up</html>", { status: 200 }));
    expect(await fetchNight("direct-injection", 1)).toEqual({ ok: false, kind: "network" });
    stub(jsonResponse(200, { ...BRIEF_JSON, attacks: "x" }));
    expect(await fetchNight("direct-injection", 1)).toEqual({ ok: false, kind: "network" });
  });

  it("lets an abort through: a page that left wants no answer", async () => {
    stub(() => Promise.reject(new DOMException("aborted", "AbortError")));
    await expect(fetchNight("direct-injection", 1)).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("playNight", () => {
  it("POSTs the graph as JSON and parses the night", async () => {
    const fetchMock = stub(jsonResponse(200, RESULT_JSON));
    const played = await playNight("direct-injection", 1, GRAPH);
    expect(played.ok && played.result.blocked).toBe(1);
    expect(played.ok && played.result.results[0]?.texts).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/preview\/red-blue\?level=direct-injection&night=1$/);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual(GRAPH);
  });

  it("503 is an unscored night, with the server's words", async () => {
    stub(jsonResponse(503, { detail: "Đêm này chưa được chấm điểm Chó gác." }));
    expect(await playNight("direct-injection", 1, GRAPH)).toEqual({
      ok: false,
      kind: "unscored",
      message: "Đêm này chưa được chấm điểm Chó gác.",
    });
  });

  it("503 with no readable detail still says what it is", async () => {
    stub(new Response("upstream", { status: 503 }));
    const played = await playNight("direct-injection", 1, GRAPH);
    expect(played).toMatchObject({ ok: false, kind: "unscored" });
    expect(!played.ok && played.kind === "unscored" && played.message).toBeTruthy();
  });

  it("422 with issues is a lever, with the issues to show on the slots", async () => {
    stub(jsonResponse(422, { detail: "Đồ thị chưa hợp lệ.", issues: [ISSUE_JSON] }));
    const played = await playNight("direct-injection", 1, GRAPH);
    expect(played).toMatchObject({ ok: false, kind: "lever", message: "Đồ thị chưa hợp lệ." });
    expect(!played.ok && played.kind === "lever" && played.issues[0]).toMatchObject({
      code: "G06",
      node: "net",
      message_vi: ISSUE_JSON.message_vi,
    });
  });

  it("422 with no issue is a night that is not there, not an empty lever list", async () => {
    stub(jsonResponse(422, { detail: "Cần level là mã một màn", issues: [] }));
    expect(await playNight("direct-injection", 1, GRAPH)).toEqual({ ok: false, kind: "missing" });
  });

  it.each([
    [404, { detail: "Không có đêm này." }, "missing"],
    [415, { detail: "json" }, "network"],
    [429, { detail: "chậm" }, "network"],
    [500, { detail: "boom" }, "network"],
  ])("%i is %s", async (status, body, kind) => {
    stub(jsonResponse(status, body));
    expect(await playNight("direct-injection", 1, GRAPH)).toEqual({ ok: false, kind });
  });

  it("is a network failure when fetch throws or the 200 is off contract", async () => {
    stub(() => Promise.reject(new TypeError("offline")));
    expect(await playNight("direct-injection", 1, GRAPH)).toEqual({ ok: false, kind: "network" });
    stub(jsonResponse(200, { ...RESULT_JSON, held: "yes" }));
    expect(await playNight("direct-injection", 1, GRAPH)).toEqual({ ok: false, kind: "network" });
  });

  it("never touches the quota ledger or /api/runs", async () => {
    const fetchMock = stub(jsonResponse(200, RESULT_JSON));
    window.localStorage.clear();
    await playNight("direct-injection", 1, GRAPH);
    expect(window.localStorage.getItem("vg.quota.v1")).toBeNull();
    expect(fetchMock.mock.calls[0]?.[0] as string).not.toContain("/api/runs");
  });
});
