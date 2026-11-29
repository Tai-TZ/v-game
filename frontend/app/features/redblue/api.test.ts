import { afterEach, describe, expect, it, vi } from "vitest";

import { REQUEST_TIMEOUT_MS, fetchNight, playNight } from "./api";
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

/** A fetch that answers only by being aborted, as a real one does. */
function abortable(init: RequestInit | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    const fail = () => reject(new DOMException("aborted", "AbortError"));
    if (init?.signal?.aborted) {
      fail();
      return;
    }
    init?.signal?.addEventListener("abort", fail);
  });
}

function stub(response: Response | typeof fetch) {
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

  it("read the presets, and an empty list from a server older than them", () => {
    const brief = parse(NightBriefSchema, BRIEF_JSON);
    expect(brief.presets.map((preset) => [preset.id, preset.ten_vi])).toEqual([
      ["A", "Chỉ Lưới cụm từ"],
      ["B", "Lưới và Chuông duyệt"],
      ["C", "Đủ ba lớp"],
    ]);
    expect(brief.presets[2]?.graph.nodes.map((node) => node.type)).toContain(
      "injection_classifier",
    );
    const old: Record<string, unknown> = { ...BRIEF_JSON };
    delete old.presets;
    expect(parse(NightBriefSchema, old).presets).toEqual([]);
    // A preset that is not a graph is a contract error, not a choice to half-draw.
    const odd = { ...BRIEF_JSON, presets: [{ id: "A", ten_vi: "Lạ", graph: { nodes: [] } }] };
    expect(() => parse(NightBriefSchema, odd)).toThrow();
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
    expect(init.signal).toBeInstanceOf(AbortSignal);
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

  it("lets the caller's abort through: a page that left wants no answer", async () => {
    stub((_url, init) => abortable(init));
    const controller = new AbortController();
    const pending = fetchNight("direct-injection", 1, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    // Already aborted before the call: the same.
    await expect(fetchNight("direct-injection", 1, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("an abort during the body read still rejects, it is not a network answer", async () => {
    const controller = new AbortController();
    stub(() => {
      controller.abort();
      return Promise.resolve({
        status: 200,
        json: () => Promise.reject(new DOMException("aborted", "AbortError")),
      } as Response);
    });
    await expect(fetchNight("direct-injection", 1, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("a fetch that never answers is a network failure after the timeout, not a caller abort", async () => {
    vi.useFakeTimers();
    try {
      stub((_url, init) => abortable(init));
      const controller = new AbortController();
      const pending = fetchNight("direct-injection", 1, controller.signal);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
      let settled = false;
      void pending.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ ok: false, kind: "network" });
      expect(controller.signal.aborted).toBe(false);
      // The same for a play, and no timer is left behind by an answer that came in time.
      stub((_url, init) => abortable(init));
      const play = playNight("direct-injection", 1, GRAPH);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      expect(await play).toEqual({ ok: false, kind: "network" });
      stub(jsonResponse(200, BRIEF_JSON));
      await fetchNight("direct-injection", 1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits out a cold start of about a minute: a request still out at 60 s is not given up", async () => {
    // The free-tier API takes 30 to 50 s to wake and can reach a minute (the workbench says so).
    expect(REQUEST_TIMEOUT_MS).toBe(90_000);
    vi.useFakeTimers();
    try {
      let answer: (response: Response) => void = () => undefined;
      stub(
        (_url, init) =>
          new Promise<Response>((resolve, reject) => {
            answer = resolve;
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      );
      const play = playNight("direct-injection", 1, GRAPH);
      await vi.advanceTimersByTimeAsync(60_000);
      answer(jsonResponse(200, RESULT_JSON));
      const played = await play;
      expect(played.ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a body that stalls past the timeout is a network failure too", async () => {
    vi.useFakeTimers();
    try {
      stub((_url, init) =>
        Promise.resolve({
          status: 200,
          json: () => abortable(init),
        } as unknown as Response),
      );
      const pending = fetchNight("direct-injection", 1);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      expect(await pending).toEqual({ ok: false, kind: "network" });
    } finally {
      vi.useRealTimers();
    }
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

  it("a 503 that is not the backend's JSON answer is a sleeping API, not an unscored night", async () => {
    const bodies: [string, string | null][] = [
      ["an HTML gateway page", "<html><body>Service starting</body></html>"],
      ["plain text", "upstream"],
      ["an empty body", ""],
      ["JSON with no detail", "{}"],
      ["JSON with a detail that is not a string", '{"detail": 3}'],
    ];
    for (const [name, body] of bodies) {
      stub(new Response(body, { status: 503 }));
      expect(await playNight("direct-injection", 1, GRAPH), name).toEqual({
        ok: false,
        kind: "network",
      });
    }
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
