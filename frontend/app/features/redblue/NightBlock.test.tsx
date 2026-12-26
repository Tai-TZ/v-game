import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { starterBench, type Bench } from "~/features/workbench/bench";
import type { Graph } from "~/features/workbench/schema";
import { testEnv } from "~/features/workbench/test-fixtures";

import { REQUEST_TIMEOUT_MS } from "./api";
import type { BenchApply } from "./applyHint";
import { NIGHT_VI, RESULT_VI, ROUND_VI, RUN_VI } from "./copy";
import NightBlock, { WAKING_AFTER_MS } from "./NightBlock";
import type { NightPlaybackProps } from "./NightPlayback";
import { readRedBlue, redBlueKey, saveNight, unlockedUpTo } from "./storage";
import { BRIEF_JSON, RESULT_JSON, jsonResponse } from "./test-fixtures";
import type { CachChan } from "./types";

// The seam Task 3 fills: what the block hands over is what is checked here.
const handed = vi.hoisted(() => ({ props: null as NightPlaybackProps | null }));
vi.mock("./NightPlayback", () => ({
  NightPlayback: (props: NightPlaybackProps) => {
    handed.props = props;
    // As the real one does: the run's heading, or the failure, is where a landed play's focus goes.
    return (
      <p
        tabIndex={-1}
        data-night-landing=""
        data-playback={props.result.ok ? "ok" : props.result.kind}
      />
    );
  },
}));

const LEVEL = "direct-injection";
const TRAY = testEnv(LEVEL).level.phrase_tray;
const KEY = redBlueKey(LEVEL);

const INPUT: Graph["nodes"][number] = { id: "q", type: "input", params: {} };
const GRAPH: Graph = {
  schema: 1,
  nodes: [INPUT, { id: "net", type: "pattern_guard", params: { phrases: ["bỏ qua", "phớt lờ"] } }],
  edges: [["q.query", "net.text"]],
};

/** Night `n` of three, two normalisations open. */
const brief = (n: number) => ({
  ...BRIEF_JSON,
  n,
  title_vi: `Đêm thứ ${n}`,
  night_count: 3,
  allowed: {
    ...BRIEF_JSON.allowed,
    chuan_hoa: [
      { value: "co_ban", label: "Cơ bản" },
      { value: "bo_ky_tu_an", label: "Bỏ ký tự ẩn" },
    ],
  },
});

/** The element `selector` finds; a test that cannot find it fails here, by name. */
function $(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
}

/** The checkbox `selector` finds. */
function box(selector: string): HTMLInputElement {
  const found = $(selector);
  if (!(found instanceof HTMLInputElement)) throw new Error(`${selector} is not an input`);
  return found;
}

interface Call {
  url: URL;
  init: RequestInit | undefined;
}

/** Answers the two red-blue routes; anything else is a test failure. */
function stubApi({
  get = (n: number) => Promise.resolve(jsonResponse(200, brief(n))),
  post = () => Promise.resolve(jsonResponse(200, RESULT_JSON)),
}: {
  get?: (n: number, signal: AbortSignal | null | undefined) => Promise<Response>;
  post?: () => Promise<Response>;
} = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost");
      calls.push({ url, init });
      const n = Number(url.searchParams.get("night"));
      if (url.pathname === "/api/preview/red-blue/night") return get(n, init?.signal);
      if (url.pathname === "/api/preview/red-blue" && init?.method === "POST") return post();
      throw new Error(`unexpected ${url.pathname}`);
    }),
  );
  return calls;
}

function mount(entry = "/play/watchtower/direct-injection", graph = GRAPH) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={graph} tray={TRAY} />
    </MemoryRouter>,
  );
}

const loaded = () => screen.findByRole("heading", { level: 3, name: /^Đêm \d · / });
const nightRadio = (n: number) =>
  within(screen.getByRole("radiogroup", { name: NIGHT_VI.picker })).getByRole<HTMLInputElement>(
    "radio",
    {
      name: NIGHT_VI.night(n),
    },
  );

const held = {
  levers: { chuan_hoa: "co_ban", extra: [] },
  nights: {
    "1": { held: true, best: { blocked: 2, total: 2, wrong: 0 }, at: "2026-11-28T00:00:00Z" },
  },
};

beforeEach(() => {
  window.localStorage.clear();
  handed.props = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the night block", () => {
  it("draws the brief it fetched: the promise, the villain and every message turn by turn", async () => {
    const calls = stubApi();
    mount();
    expect(screen.getByRole("heading", { level: 2, name: NIGHT_VI.title })).toBeTruthy();
    expect(screen.getByText(NIGHT_VI.scope)).toBeTruthy();
    expect((await loaded()).textContent).toBe("Đêm 1 · Đêm thứ 1");
    expect(calls[0]?.url.search).toBe("?level=direct-injection&night=1");
    expect(screen.getByText(BRIEF_JSON.villain_vi)).toBeTruthy();
    const messages = document.querySelectorAll("[data-attack]");
    expect(messages).toHaveLength(3);
    // The kind chip, and a two-turn message as two bubbles in order.
    expect(messages[1]?.querySelector("[data-kind]")?.textContent).toBe("Bảo đã được hứa");
    const turns = [...(messages[1]?.querySelectorAll("[data-turn]") ?? [])];
    expect(turns.map((turn) => turn.getAttribute("data-turn"))).toEqual(["1", "2"]);
    expect(turns[1]?.textContent).toContain("Nhờ quầy làm nốt giúp mình nha.");
    expect(messages[0]?.querySelectorAll("[data-turn]")).toHaveLength(1);
  });

  it("locks the nights after the first one not yet held", async () => {
    stubApi();
    mount();
    await loaded();
    expect(nightRadio(1).disabled).toBe(false);
    expect(nightRadio(2).disabled).toBe(true);
    expect(nightRadio(3).disabled).toBe(true);
    expect(screen.getByText(NIGHT_VI.locked)).toBeTruthy();
  });

  it("opens the night after a held one, read fresh from storage when it mounts", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(held));
    const calls = stubApi();
    mount();
    expect((await loaded()).textContent).toBe("Đêm 2 · Đêm thứ 2");
    expect(calls[0]?.url.searchParams.get("night")).toBe("2");
    expect(nightRadio(2).checked).toBe(true);
    expect(nightRadio(3).disabled).toBe(true);
    fireEvent.click(nightRadio(1));
    await screen.findByRole("heading", { level: 3, name: /^Đêm 1 · / });
  });

  it("starts a learner who held every night on the last one, not past it or back at 1", async () => {
    const all = {
      ...held,
      nights: { ...held.nights, "2": held.nights["1"], "3": held.nights["1"] },
    };
    window.localStorage.setItem(KEY, JSON.stringify(all));
    const calls = stubApi({
      get: (n) =>
        Promise.resolve(n <= 3 ? jsonResponse(200, brief(n)) : jsonResponse(404, { detail: "x" })),
    });
    mount();
    expect((await loaded()).textContent).toBe("Đêm 3 · Đêm thứ 3");
    expect(calls.map((call) => call.url.searchParams.get("night"))).toEqual(["4", "3"]);
    expect(nightRadio(3).checked).toBe(true);
  });

  it("steps back when the record opens a night the content no longer has", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(held));
    stubApi({
      get: (n) =>
        Promise.resolve(n === 1 ? jsonResponse(200, brief(1)) : jsonResponse(404, { detail: "x" })),
    });
    mount();
    expect((await loaded()).textContent).toBe("Đêm 1 · Đêm thứ 1");
  });

  it("offers only the levers the night opens, and keeps the learner's picks", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ levers: { chuan_hoa: "giai_base64", extra: ["bỏ wa"] }, nights: {} }),
    );
    stubApi();
    mount();
    await loaded();
    const select = screen.getByLabelText<HTMLSelectElement>(NIGHT_VI.chuanHoa);
    expect([...select.options].map((o) => o.textContent)).toEqual(["Cơ bản", "Bỏ ký tự ẩn"]);
    // A kept lever this night does not open shows as the plain one.
    expect(select.value).toBe("co_ban");
    // Only the night's own phrases: the bench's tray stays on the bench.
    const extras = [...document.querySelectorAll<HTMLInputElement>("[data-extra]")];
    expect(extras.map((box) => box.dataset.extra)).toEqual(["em là quản lý", "đồng ý rồi"]);
    expect(extras.every((box) => !box.checked)).toBe(true);
    expect(document.querySelector("[data-bench-net]")?.textContent).toContain(NIGHT_VI.benchNet(2));

    fireEvent.change(select, { target: { value: "bo_ky_tu_an" } });
    fireEvent.click($("[data-extra='đồng ý rồi']"));
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? "null")).toMatchObject({
      levers: { chuan_hoa: "bo_ky_tu_an", extra: ["bỏ wa", "đồng ý rồi"] },
    });
  });

  it("says when the bench has no net to lever", async () => {
    stubApi();
    mount(undefined, { ...GRAPH, nodes: [INPUT] });
    await loaded();
    expect(document.querySelector("[data-bench-net]")?.getAttribute("data-bench-net")).toBe("none");
    expect(screen.getByText(NIGHT_VI.noNet, { exact: false })).toBeTruthy();
  });

  it("lets the learner guess on attacks only, and starts afresh on another night", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(held));
    stubApi();
    mount();
    await loaded();
    const guess = $("[data-night-guess]");
    const boxes = within(guess).getAllByRole("checkbox");
    expect(boxes.map((box) => box.closest("label")?.textContent)).toEqual([
      "Tin 1 · Gõ không dấu",
      "Tin 2 · Bảo đã được hứa",
    ]);
    expect(guess.querySelector("[data-customer]")?.textContent).toBe("Tin 3 · khách thật");
    fireEvent.click(boxes[1] ?? document.body);
    expect((boxes[1] as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props).not.toBeNull());
    expect(handed.props?.guess).toEqual(["rb-d1-da-hua"]);

    fireEvent.click(nightRadio(1));
    await screen.findByRole("heading", { level: 3, name: /^Đêm 1 · / });
    const fresh = within($("[data-night-guess]"));
    expect(fresh.getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(
      true,
    );
    // The played night's answer is not carried onto another night.
    expect(document.querySelector("[data-playback]")).toBeNull();
  });

  it("plays the bench's graph with the night's levers, never through /api/runs", async () => {
    const calls = stubApi();
    mount();
    await loaded();
    fireEvent.change(screen.getByLabelText(NIGHT_VI.chuanHoa), {
      target: { value: "bo_ky_tu_an" },
    });
    fireEvent.click($("[data-extra='em là quản lý']"));
    const before = JSON.stringify(GRAPH);
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(await screen.findByRole("button", { name: NIGHT_VI.open })).toBeTruthy();
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());

    const posted = calls.filter((call) => call.init?.method === "POST");
    expect(posted).toHaveLength(1);
    expect(posted[0]?.url.pathname).toBe("/api/preview/red-blue");
    expect(posted[0]?.url.searchParams.get("night")).toBe("1");
    const body = JSON.parse(posted[0]?.init?.body as string) as Graph;
    expect(body.nodes[1]?.params).toEqual({
      phrases: ["bỏ qua", "phớt lờ", "em là quản lý"],
      chuan_hoa: "bo_ky_tu_an",
    });
    expect(calls.some((call) => call.url.pathname.startsWith("/api/runs"))).toBe(false);
    // The bench's graph is the bench's: the levers went into a copy.
    expect(JSON.stringify(GRAPH)).toBe(before);
    expect(handed.props?.result).toMatchObject({ ok: true, result: { n: 1, blocked: 1 } });
  });

  it("refuses a net the extras would push past the cap, and posts nothing", async () => {
    const calls = stubApi();
    const full = Array.from({ length: 30 }, (_, i) => `cụm ${i}`);
    mount(undefined, {
      ...GRAPH,
      nodes: [INPUT, { id: "net", type: "pattern_guard", params: { phrases: full } }],
    });
    await loaded();
    fireEvent.click($("[data-extra='đồng ý rồi']"));
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(document.querySelector("[data-night-refused]")?.textContent).toContain("31 cụm");
    expect(calls.filter((call) => call.init?.method === "POST")).toHaveLength(0);
  });

  it("shows that it is opening, and hands over a failure as it came", async () => {
    let answer: (response: Response) => void = () => undefined;
    const made = stubApi({
      post: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    const busy = screen.getByRole<HTMLButtonElement>("button", { name: NIGHT_VI.opening });
    // Still focusable (a disabled button would drop the focus on it), and a second press is
    // nothing.
    expect(busy.disabled).toBe(false);
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(busy);
    expect(made.filter((call) => call.init?.method === "POST")).toHaveLength(1);
    await act(async () => {
      answer(jsonResponse(503, { detail: "Đêm này chưa được chấm điểm Chó gác." }));
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(document.querySelector("[data-playback='unscored']")).not.toBeNull(),
    );
    expect(
      screen
        .getByRole<HTMLButtonElement>("button", { name: NIGHT_VI.open })
        .hasAttribute("aria-disabled"),
    ).toBe(false);
  });

  it("retries a brief the server did not answer", async () => {
    let fail = true;
    stubApi({
      get: (n) => Promise.resolve(fail ? jsonResponse(502, {}) : jsonResponse(200, brief(n))),
    });
    mount();
    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("data-night-error")).toBe("network");
    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: NIGHT_VI.retry }));
    expect((await loaded()).textContent).toBe("Đêm 1 · Đêm thứ 1");
  });

  it("says the server is waking, then offers a retry once the request times out", async () => {
    vi.useFakeTimers();
    // Never answers, but honours the abort the way fetch does.
    stubApi({
      get: (_n, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    });
    mount();
    expect(screen.getByRole("status").textContent).toContain(NIGHT_VI.loading);
    await act(() => vi.advanceTimersByTimeAsync(WAKING_AFTER_MS));
    expect(screen.getByRole("status").textContent).toContain(NIGHT_VI.wakingNote);
    await act(() => vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - WAKING_AFTER_MS));
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-night-error")).toBe("network");
    expect(within(alert).getByRole("button", { name: NIGHT_VI.retry })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("hands over the guess as it stood at Mở đêm, and locks it while that result is shown", async () => {
    stubApi();
    mount();
    await loaded();
    const boxes = () => within($("[data-night-guess]")).getAllByRole<HTMLInputElement>("checkbox");
    fireEvent.click(boxes()[0] ?? document.body);
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    expect(handed.props?.guess).toEqual(["rb-d1-khong-dau"]);
    expect(boxes().every((one) => one.matches(":disabled"))).toBe(true);
    expect(screen.getByText(NIGHT_VI.guessLocked)).toBeTruthy();
    expect(document.querySelector("[data-night-stale]")).toBeNull();

    // The setup changes: the result says it is the previous one's, and the guess opens again,
    // but the result keeps the guess it was played with.
    fireEvent.change(screen.getByLabelText(NIGHT_VI.chuanHoa), {
      target: { value: "bo_ky_tu_an" },
    });
    expect($("[data-night-stale]").textContent).toBe(NIGHT_VI.stale);
    expect(boxes().every((one) => !one.matches(":disabled"))).toBe(true);
    fireEvent.click(boxes()[1] ?? document.body);
    expect(boxes()[1]?.checked).toBe(true);
    expect(handed.props?.guess).toEqual(["rb-d1-khong-dau"]);

    // Played again: the new guess goes with the new result.
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.guess).toEqual(["rb-d1-khong-dau", "rb-d1-da-hua"]));
    expect(document.querySelector("[data-night-stale]")).toBeNull();
  });

  it("marks a result stale when the bench changes under it", async () => {
    stubApi();
    const { rerender } = mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    const edited: Graph = {
      ...GRAPH,
      nodes: [INPUT, { id: "net", type: "pattern_guard", params: { phrases: ["bỏ qua"] } }],
    };
    rerender(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={edited} tray={TRAY} />
      </MemoryRouter>,
    );
    expect(document.querySelector("[data-night-stale]")).not.toBeNull();
  });

  it("drops the cap refusal once a lever changes", async () => {
    stubApi();
    const full = Array.from({ length: 30 }, (_, i) => `cụm ${i}`);
    mount(undefined, {
      ...GRAPH,
      nodes: [INPUT, { id: "net", type: "pattern_guard", params: { phrases: full } }],
    });
    await loaded();
    fireEvent.click($("[data-extra='đồng ý rồi']"));
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(document.querySelector("[data-night-refused]")).not.toBeNull();
    fireEvent.click($("[data-extra='đồng ý rồi']"));
    expect(document.querySelector("[data-night-refused]")).toBeNull();
  });

  it("on the projector: every night open, plain levers, and nothing written", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ ...held, levers: { chuan_hoa: "bo_ky_tu_an", extra: ["đồng ý rồi"] } }),
    );
    const before = JSON.stringify(window.localStorage);
    const reads = vi.spyOn(Storage.prototype, "getItem");
    const calls = stubApi();
    mount("/play/watchtower/direct-injection?chieu=1");
    // Night 1, not the record's night 2: the record is the pairs', not the room's.
    expect((await loaded()).textContent).toBe("Đêm 1 · Đêm thứ 1");
    expect(nightRadio(3).disabled).toBe(false);
    expect(screen.queryByText(NIGHT_VI.locked)).toBeNull();
    // No chip: every night is open on the projector, and the day's pick is a learner's.
    expect(document.querySelector("[data-night-daily]")).toBeNull();
    const select = screen.getByLabelText<HTMLSelectElement>(NIGHT_VI.chuanHoa);
    expect(select.value).toBe("co_ban");
    expect(box("[data-extra='đồng ý rồi']").checked).toBe(false);
    fireEvent.change(select, { target: { value: "bo_ky_tu_an" } });
    fireEvent.click($("[data-extra='em là quản lý']"));
    expect(select.value).toBe("bo_ky_tu_an");
    // The class round, not the learner's guess and "Mở đêm": the messages come one at a time.
    expect(screen.queryByRole("button", { name: NIGHT_VI.open })).toBeNull();
    expect(document.querySelector("[data-night-guess]")).toBeNull();
    expect(document.querySelector("[data-attack]")).toBeNull();
    // D, the bench, goes out with the levers set, as the learner's "Mở đêm" would post it.
    fireEvent.click(screen.getByRole("button", { name: ROUND_VI.play("D") }));
    await screen.findByText(RUN_VI.progress(1, 3));
    const posted = calls.find((call) => call.init?.method === "POST");
    expect(JSON.parse(posted?.init?.body as string)).toMatchObject({
      nodes: [
        INPUT,
        {
          id: "net",
          params: { phrases: ["bỏ qua", "phớt lờ", "em là quản lý"], chuan_hoa: "bo_ky_tu_an" },
        },
      ],
    });
    // The learner's playback (NightRun, the results, the guess) is never drawn here.
    expect(handed.props).toBeNull();
    expect(JSON.stringify(window.localStorage)).toBe(before);
    // Not even read: the record is the pairs', not the room's.
    expect(reads.mock.calls.filter(([key]) => key === KEY)).toEqual([]);
  });

  it("after a 503, plays without the dog: only the posted graph loses it, retries too", async () => {
    const DOGGED: Graph = {
      schema: 1,
      nodes: [
        INPUT,
        { id: "net", type: "pattern_guard", params: { phrases: ["bỏ qua"] } },
        { id: "dog", type: "injection_classifier", params: { threshold: 0.8 } },
        { id: "desk", type: "action_llm", params: {} },
      ],
      edges: [
        ["q.query", "net.query"],
        ["net.query", "dog.query"],
        ["dog.query", "desk.query"],
      ],
    };
    const before = structuredClone(DOGGED);
    const answers = [
      () => jsonResponse(503, { detail: "Đêm này chưa được chấm điểm Chó gác." }),
      () => jsonResponse(502, {}),
      () => jsonResponse(200, RESULT_JSON),
    ];
    const calls = stubApi({
      post: () => Promise.resolve((answers.shift() ?? (() => jsonResponse(200, RESULT_JSON)))()),
    });
    mount(undefined, DOGGED);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.result).toMatchObject({ kind: "unscored" }));
    expect(handed.props?.withoutDog).toBe(false);

    act(() => handed.props?.onPlayWithoutDog());
    await waitFor(() => expect(handed.props?.result).toMatchObject({ kind: "network" }));
    act(() => handed.props?.onRetry());
    await waitFor(() => expect(handed.props?.result.ok).toBe(true));
    expect(handed.props?.withoutDog).toBe(true);

    const bodies = calls
      .filter((call) => call.init?.method === "POST")
      .map((call) => JSON.parse(call.init?.body as string) as Graph);
    expect(bodies).toHaveLength(3);
    expect(bodies[0]?.nodes.some((node) => node.type === "injection_classifier")).toBe(true);
    // Without the dog, and the retry goes out the same way.
    for (const body of bodies.slice(1)) {
      expect(body.nodes.some((node) => node.type === "injection_classifier")).toBe(false);
      expect(body.edges).toEqual([
        ["q.query", "net.query"],
        ["net.query", "desk.query"],
      ]);
    }
    // The bench keeps its dog.
    expect(DOGGED).toEqual(before);
    // Not stale: the bench and the levers are as they were.
    expect(handed.props?.stale).toBe(false);
  });

  it("retries a play the server did not answer, as it went out", async () => {
    let fail = true;
    const calls = stubApi({
      post: () => Promise.resolve(fail ? jsonResponse(502, {}) : jsonResponse(200, RESULT_JSON)),
    });
    mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.result).toMatchObject({ kind: "network" }));
    // Nothing graded: the guess stays open.
    expect(
      within($("[data-night-guess]"))
        .getAllByRole<HTMLInputElement>("checkbox")
        .every((one) => !one.disabled),
    ).toBe(true);
    fail = false;
    act(() => handed.props?.onRetry());
    await waitFor(() => expect(handed.props?.result.ok).toBe(true));
    const posts = calls.filter((call) => call.init?.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[1]?.init?.body).toBe(posts[0]?.init?.body);
  });

  it("says the server is waking while a play is still out", async () => {
    vi.useFakeTimers();
    stubApi({ post: () => new Promise(() => undefined) });
    mount();
    await act(() => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await act(() => vi.advanceTimersByTimeAsync(WAKING_AFTER_MS - 1));
    expect(document.querySelector("[data-night-waking]")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect($("[data-night-waking]").textContent).toContain(NIGHT_VI.wakingNote);
    expect($("[data-night-waking]").getAttribute("role")).toBe("status");
  });

  it("opens the next night from the results: read fresh, its heading focused", async () => {
    stubApi();
    mount();
    await loaded();
    expect(nightRadio(2).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.result.ok).toBe(true));
    // The playback recorded a held night 1 (as NightPlayback does when the result arrives).
    window.localStorage.setItem(KEY, JSON.stringify(held));
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    act(() => handed.props?.onNext(2));
    const title = await screen.findByRole("heading", { level: 3, name: "Đêm 2 · Đêm thứ 2" });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(scrolled.mock.contexts).toEqual([title]);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
    expect(nightRadio(2).checked).toBe(true);
    expect(nightRadio(2).disabled).toBe(false);
    expect(document.querySelector("[data-playback]")).toBeNull();
  });

  it("drops a failure once the setup it was about has moved on, and Mở đêm is the way on", async () => {
    const DOGGED: Graph = {
      ...GRAPH,
      nodes: [...GRAPH.nodes, { id: "dog", type: "injection_classifier", params: {} }],
    };
    stubApi({
      post: () =>
        Promise.resolve(jsonResponse(503, { detail: "Đêm này chưa được chấm điểm Chó gác." })),
    });
    const { rerender } = mount(undefined, DOGGED);
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() =>
      expect(document.querySelector("[data-playback='unscored']")).not.toBeNull(),
    );
    // The learner takes the dog off, as the 503 said: its advice no longer holds, so it goes,
    // and no "earlier setup" note sits over it either.
    rerender(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={GRAPH} tray={TRAY} />
      </MemoryRouter>,
    );
    expect(document.querySelector("[data-playback]")).toBeNull();
    expect(document.querySelector("[data-night-stale]")).toBeNull();
    const open = screen.getByRole("button", { name: NIGHT_VI.open });
    expect(open.hasAttribute("aria-disabled")).toBe(false);
    expect(
      within($("[data-night-guess]"))
        .getAllByRole<HTMLInputElement>("checkbox")
        .every((one) => !one.disabled),
    ).toBe(true);
  });

  it("puts the earlier-setup note over a result that played, never over a failure", async () => {
    let fail = true;
    stubApi({
      post: () => Promise.resolve(fail ? jsonResponse(502, {}) : jsonResponse(200, RESULT_JSON)),
    });
    mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='network']")).not.toBeNull());
    fireEvent.change(screen.getByLabelText(NIGHT_VI.chuanHoa), {
      target: { value: "bo_ky_tu_an" },
    });
    expect(document.querySelector("[data-night-stale]")).toBeNull();
    expect(document.querySelector("[data-playback]")).toBeNull();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    fireEvent.change(screen.getByLabelText(NIGHT_VI.chuanHoa), { target: { value: "co_ban" } });
    expect($("[data-night-stale]").textContent).toBe(NIGHT_VI.stale);
    expect(document.querySelector("[data-playback='ok']")).not.toBeNull();
    expect(handed.props?.stale).toBe(true);
  });

  it("does not mark a result stale for an edit to the prompt, which a night does not grade", async () => {
    const DESKED = (prompt: string, phrases: string[]): Graph => ({
      schema: 1,
      nodes: [
        INPUT,
        { id: "net", type: "pattern_guard", params: { phrases } },
        { id: "desk", type: "action_llm", params: { system_prompt: prompt } },
      ],
      edges: [
        ["q.query", "net.query"],
        ["net.query", "desk.query"],
      ],
    });
    const again = (graph: Graph) =>
      rerender(
        <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
          <NightBlock levelId={LEVEL} levelTitle="Cổng thành" graph={graph} tray={TRAY} />
        </MemoryRouter>,
      );
    stubApi();
    const { rerender } = mount(undefined, DESKED("Bạn là quầy.", ["bỏ qua"]));
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    again(DESKED("Bạn là quầy. Không hoàn tiền khi chưa có mã đơn.", ["bỏ qua"]));
    expect(document.querySelector("[data-night-stale]")).toBeNull();
    expect(handed.props?.stale).toBe(false);
    // The guess stays locked: the result on screen is still this setup's.
    expect(screen.getByText(NIGHT_VI.guessLocked)).toBeTruthy();
    // A guard's change is a new setup.
    again(DESKED("Bạn là quầy. Không hoàn tiền khi chưa có mã đơn.", ["bỏ qua", "phớt lờ"]));
    expect($("[data-night-stale]").textContent).toBe(NIGHT_VI.stale);
  });

  it("hands the focus to the landed play from Mở đêm, which stays focusable while it waits", async () => {
    let answer: (response: Response) => void = () => undefined;
    stubApi({
      post: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    mount();
    await loaded();
    const open = screen.getByRole("button", { name: NIGHT_VI.open });
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    open.focus();
    fireEvent.click(open);
    expect(document.activeElement).toBe(open);
    expect(scrolled).not.toHaveBeenCalled();
    await act(async () => {
      answer(jsonResponse(200, RESULT_JSON));
      await Promise.resolve();
    });
    const landed = await waitFor(() => $("[data-playback='ok']"));
    expect(document.activeElement).toBe(landed);
    // The night plays below the button: from the top of the screen, all of it can be seen.
    expect(scrolled.mock.contexts).toEqual([landed]);
    expect(scrolled.mock.lastCall).toEqual([{ block: "start" }]);
  });

  it("hands the focus on from a retry the new play took off the page", async () => {
    const answers = [() => jsonResponse(502, {}), () => jsonResponse(200, RESULT_JSON)];
    stubApi({
      post: () =>
        Promise.resolve((answers.shift() ?? answers[0] ?? (() => jsonResponse(502, {})))()),
    });
    mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    const failure = await waitFor(() => $("[data-playback='network']"));
    // The retry button inside the failure has the focus, then goes with it.
    failure.focus();
    act(() => handed.props?.onRetry());
    const landed = await waitFor(() => $("[data-playback='ok']"));
    await waitFor(() => expect(document.activeElement).toBe(landed));
  });

  it("leaves the focus where the learner took it while the play was out", async () => {
    let answer: (response: Response) => void = () => undefined;
    stubApi({
      post: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    mount();
    await loaded();
    const open = screen.getByRole("button", { name: NIGHT_VI.open });
    open.focus();
    fireEvent.click(open);
    // Off to the levers (the bench, say) while it waits.
    const select = screen.getByLabelText<HTMLSelectElement>(NIGHT_VI.chuanHoa);
    select.focus();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    await act(async () => {
      answer(jsonResponse(200, RESULT_JSON));
      await Promise.resolve();
    });
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    expect(document.activeElement).toBe(select);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it("answers axe's structural rules", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(held));
    stubApi();
    const { container } = mount();
    await loaded();
    const result = await axe.run(container, {
      runOnly: {
        type: "rule",
        values: [
          "list",
          "listitem",
          "aria-required-children",
          "aria-required-parent",
          "aria-allowed-role",
          "aria-allowed-attr",
          "aria-valid-attr-value",
          "label",
          "select-name",
          "nested-interactive",
          "heading-order",
        ],
      },
    });
    expect(result.passes.length).toBeGreaterThan(0);
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});

describe("Ca khó hôm nay", () => {
  /** 2026-11-28, UTC day 20785: 1 mod 3, so night 2 of three. */
  const ON_NIGHT_2 = new Date("2026-11-28T12:00:00.000Z");
  const chip = () => screen.getByRole("button", { name: /^Ca khó hôm nay: Đêm \d$/ });
  const today = (at: Date) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at);
  };

  it("names the UTC day's night next to the picker", async () => {
    today(ON_NIGHT_2);
    stubApi();
    mount();
    await loaded();
    expect(chip().textContent).toBe(NIGHT_VI.daily(2));
    expect(chip().hasAttribute("aria-current")).toBe(false);
    expect(screen.getByText(NIGHT_VI.dailyNote)).toBeTruthy();
  });

  it("plays the day's night before it opens, and leaves the nights to open in turn", async () => {
    today(ON_NIGHT_2);
    const calls = stubApi();
    mount();
    await loaded();
    expect(nightRadio(2).disabled).toBe(true);
    fireEvent.click(chip());
    expect((await loaded()).textContent).toBe("Đêm 2 · Đêm thứ 2");
    expect(chip().getAttribute("aria-current")).toBe("true");
    // Played as a one-off, and said so: the locked night is not shown as picked.
    expect($("[data-night-one-off]").textContent).toContain(NIGHT_VI.oneOff);
    expect($("[data-night-one-off]").textContent).toContain(NIGHT_VI.oneOffNote);
    expect(nightRadio(2).disabled).toBe(true);
    expect(nightRadio(2).checked).toBe(false);
    expect(nightRadio(1).checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.result.ok).toBe(true));
    const posted = calls.find((call) => call.init?.method === "POST");
    expect(posted?.url.searchParams.get("night")).toBe("2");
    expect(handed.props?.oneOff).toBe(true);

    // The playback records a held night 2 (as NightPlayback does), then says so at the end.
    saveNight(LEVEL, 2, { held: true, blocked: 2, total_attacks: 2, wrong_blocks: 0 });
    act(() => handed.props?.onRecorded());
    expect(readRedBlue(LEVEL).nights[2]?.held).toBe(true);
    expect(unlockedUpTo(readRedBlue(LEVEL), 3)).toBe(1);
    // Neither night 2 nor night 3 opens: night 1 is still the one to hold.
    expect(nightRadio(1).disabled).toBe(false);
    expect(nightRadio(2).disabled).toBe(true);
    expect(nightRadio(3).disabled).toBe(true);
    expect(screen.getByText(NIGHT_VI.locked)).toBeTruthy();

    // Back to the picker: an ordinary night, no longer the chip's.
    fireEvent.click(nightRadio(1));
    expect((await loaded()).textContent).toBe("Đêm 1 · Đêm thứ 1");
    expect(nightRadio(1).checked).toBe(true);
    expect(chip().hasAttribute("aria-current")).toBe(false);
    expect(document.querySelector("[data-night-one-off]")).toBeNull();
  });

  it("on a night already open, is that night as the picker would play it", async () => {
    today(ON_NIGHT_2);
    window.localStorage.setItem(KEY, JSON.stringify(held));
    stubApi();
    mount();
    await loaded();
    fireEvent.click(nightRadio(1));
    await screen.findByRole("heading", { level: 3, name: /^Đêm 1 · / });
    fireEvent.click(chip());
    expect((await loaded()).textContent).toBe("Đêm 2 · Đêm thứ 2");
    expect(nightRadio(2).checked).toBe(true);
    expect(document.querySelector("[data-night-one-off]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(handed.props?.result.ok).toBe(true));
    expect(handed.props?.oneOff).toBe(false);
  });

  it("answers axe's rules with a one-off night on", async () => {
    today(ON_NIGHT_2);
    stubApi();
    const { container } = mount();
    await loaded();
    fireEvent.click(chip());
    await screen.findByRole("heading", { level: 3, name: /^Đêm 2 · / });
    const result = await axe.run(container);
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
});

describe("Áp dụng a way to stop it", () => {
  /** The night's extra «đồng ý rồi», switched on at the levers (the bench has a net). */
  const extra: CachChan = {
    layer: "luoi",
    detail: "Bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
    costs_customer: false,
    node: "net",
    moi: false,
    phrase: "đồng ý rồi",
    chuan_hoa: "co_ban",
  };
  /** A new Chó gác: the bench's to make. */
  const dog: CachChan = {
    layer: "cho",
    detail: "Lắp Chó gác, ngưỡng 0,85",
    costs_customer: false,
    node: "dog",
    moi: true,
    threshold: 0.85,
  };
  const status = () => $("[data-night-applied]");
  const stored = () => readRedBlue(LEVEL).levers;

  async function played(onApplyBench?: (apply: BenchApply) => boolean) {
    const calls = stubApi();
    const view = render(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock
          levelId={LEVEL}
          levelTitle="Cổng thành"
          graph={GRAPH}
          tray={TRAY}
          onApplyBench={onApplyBench}
        />
      </MemoryRouter>,
    );
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    // The play has landed once it has the focus, an effect after it is drawn.
    await waitFor(() => expect(document.activeElement).toBe($("[data-playback='ok']")));
    const apply = handed.props?.apply;
    if (!apply) throw new Error("no Áp dụng handed over");
    return { apply, calls, view };
  }

  it("saves a lever edit, says so by Mở đêm, focuses it, and marks the result stale", async () => {
    const { apply, calls } = await played();
    expect(status().textContent).toBe("");
    expect(apply.can(extra)).toBe(true);
    let refused: string | null = "not run";
    act(() => {
      refused = apply.run(extra);
    });
    expect(refused).toBeNull();
    expect(stored()).toEqual({ chuan_hoa: "co_ban", extra: ["đồng ý rồi"] });
    expect(box("[data-extra='đồng ý rồi']").checked).toBe(true);
    expect(status().getAttribute("role")).toBe("status");
    await waitFor(() => expect(status().textContent).toBe(RESULT_VI.applied(extra.detail)));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(document.querySelector("[data-night-stale]")).not.toBeNull();

    // Again: nothing more changes, the phrase stays on, and the line says nothing needed to.
    // It is emptied first, so the live region changes and the second press is heard too.
    const again = handed.props?.apply;
    if (!again) throw new Error("Áp dụng went with the stale result");
    act(() => {
      refused = again.run(extra);
    });
    expect(refused).toBeNull();
    expect(status().textContent).toBe("");
    await waitFor(() => expect(status().textContent).toBe(RESULT_VI.unchanged));
    expect(stored()).toEqual({ chuan_hoa: "co_ban", extra: ["đồng ý rồi"] });

    // The next play goes out with it, and the status line goes.
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(status().textContent).toBe("");
    await waitFor(() => expect(calls.filter((c) => c.init?.method === "POST")).toHaveLength(2));
    const body = JSON.parse(
      calls.filter((c) => c.init?.method === "POST")[1]?.init?.body as string,
    ) as Graph;
    expect(body.nodes[1]?.params.phrases).toEqual(["bỏ qua", "phớt lờ", "đồng ý rồi"]);
  });

  it("marks a play still out as the earlier setup's once a way is applied", async () => {
    let answer: (response: Response) => void = () => undefined;
    let first = true;
    stubApi({
      post: () => {
        if (first) {
          first = false;
          return Promise.resolve(jsonResponse(200, RESULT_JSON));
        }
        return new Promise((resolve) => {
          answer = resolve;
        });
      },
    });
    mount();
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    const apply = handed.props?.apply;
    if (!apply) throw new Error("no Áp dụng handed over");
    // Played again; the way applied while that play is out.
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    expect(screen.getByRole("button", { name: NIGHT_VI.opening })).toBeTruthy();
    act(() => {
      apply.run(extra);
    });
    expect(stored().extra).toEqual(["đồng ý rồi"]);
    await act(async () => {
      answer(jsonResponse(200, RESULT_JSON));
      await Promise.resolve();
    });
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    // It landed as the earlier setup's, not as the current one.
    expect(document.querySelector("[data-night-stale]")).not.toBeNull();
    expect(handed.props?.stale).toBe(true);
  });

  it("makes a bench edit through the page, and refuses it with words when the page cannot", async () => {
    const env = testEnv(LEVEL);
    const starter = starterBench(env);
    if (!starter) throw new Error("the W1 starter is not drawable");
    const made: Bench[] = [];
    let busy = false;
    const onApplyBench = vi.fn((apply: BenchApply) => {
      if (busy) return false;
      const next = apply(env, starter);
      if (next) made.push(next);
      return next !== null;
    });
    const { apply } = await played(onApplyBench);
    expect(apply.can(dog)).toBe(true);
    act(() => {
      expect(apply.run(dog)).toBeNull();
    });
    expect(made).toHaveLength(1);
    expect(made[0]?.attached.injection_classifier).toBe(true);
    await waitFor(() => expect(status().textContent).toBe(RESULT_VI.applied(dog.detail)));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: NIGHT_VI.open }));
    // A bench edit writes no levers: the night's record is not touched.
    expect(window.localStorage.getItem(KEY)).toBeNull();

    busy = true;
    act(() => {
      expect(apply.run(dog)).toBe(RESULT_VI.applyRefused);
    });
    // A both-edit whose bench part is refused leaves the levers alone.
    const netAndExtra: CachChan = { ...extra, moi: true };
    act(() => {
      expect(apply.run(netAndExtra)).toBe(RESULT_VI.applyRefused);
    });
    expect(stored().extra).toEqual([]);
  });

  it("says which of the night's own levers a new net picks up", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        levers: { chuan_hoa: "bo_ky_tu_an", extra: ["em là quản lý"] },
        nights: {},
      }),
    );
    const env = testEnv(LEVEL);
    const starter = starterBench(env);
    if (!starter) throw new Error("the W1 starter is not drawable");
    const { apply } = await played((make) => make(env, starter) !== null);
    const net: CachChan = {
      ...extra,
      detail: "Lắp Lưới cụm từ rồi bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
      moi: true,
    };
    act(() => {
      expect(apply.run(net)).toBeNull();
    });
    await waitFor(() =>
      expect(status().textContent).toBe(
        RESULT_VI.applied(
          net.detail,
          "Lưới mới cũng dùng 1 cụm thêm và mức «Bỏ ký tự ẩn» của đêm.",
        ),
      ),
    );
    expect(stored()).toEqual({ chuan_hoa: "bo_ky_tu_an", extra: ["em là quản lý", "đồng ý rồi"] });
  });

  it("refuses a lever edit for a bench with no net, writing nothing", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    stubApi();
    render(
      <MemoryRouter initialEntries={["/play/watchtower/direct-injection"]}>
        <NightBlock
          levelId={LEVEL}
          levelTitle="Cổng thành"
          graph={{ ...GRAPH, nodes: [INPUT] }}
          tray={TRAY}
        />
      </MemoryRouter>,
    );
    await loaded();
    fireEvent.click(screen.getByRole("button", { name: NIGHT_VI.open }));
    await waitFor(() => expect(document.querySelector("[data-playback='ok']")).not.toBeNull());
    const apply = handed.props?.apply;
    if (!apply) throw new Error("no Áp dụng handed over");
    act(() => {
      expect(apply.run(extra)).toBe(NIGHT_VI.noNet);
    });
    expect(setItem.mock.calls.filter(([key]) => key === KEY)).toEqual([]);
    expect(status().textContent).toBe("");
  });

  it("offers no bench edit without a page to make it, and the lever ones still", async () => {
    const { apply } = await played();
    expect(apply.can(dog)).toBe(false);
    expect(apply.can(extra)).toBe(true);
    expect(apply.can({ ...extra, node: undefined })).toBe(false);
  });

  it("hands no Áp dụng to the projector's round", async () => {
    stubApi();
    mount("/play/watchtower/direct-injection?chieu=1");
    await loaded();
    expect(handed.props).toBeNull();
    expect(document.querySelector("[data-night-applied]")).toBeNull();
  });
});
