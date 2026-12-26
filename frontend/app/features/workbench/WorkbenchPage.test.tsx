import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as progress from "~/features/progress/progress";
import { PROGRESS_KEY, readProgress, recordStars } from "~/features/progress/progress";

import { graphFromBench, setAttached, setParam, starterBench } from "./bench";
import { runReducer, type RunView } from "./run";
import { parseSse, readText, replay, RUN, testEnv } from "./test-fixtures";
import { loadHistory, recordRun, type RunMark } from "./storage";
import {
  revealable,
  useRecordHistory,
  usePreview,
  useLastSample,
  useRecordedRun,
  useRecordStars,
  useStaticViz,
  useStarRunAfterSample,
  WorkbenchPage,
} from "./WorkbenchPage";

vi.mock("~/features/progress/progress", async (importOriginal) => {
  const actual = await importOriginal<typeof progress>();
  return { ...actual, recordStars: vi.fn(actual.recordStars) };
});

const l1 = testEnv("grounded-citation");
const DISCARDED = "Cấu hình đã lưu không còn hợp với màn này";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(recordStars).mockClear();
  window.localStorage.clear();
});

describe("WorkbenchPage", () => {
  it("drops the discarded-config notice once the bench saves again", () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    window.localStorage.setItem("vg.bench.v1.grounded-citation", "{broken");
    render(
      <MemoryRouter>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    expect(screen.getByText(DISCARDED, { exact: false })).toBeDefined();
    fireEvent.click(screen.getByRole("switch", { name: /Vòm Sao/ }));
    expect(screen.getByText("Đã lưu cấu hình trên máy này.")).toBeDefined();
    expect(screen.queryByText(DISCARDED, { exact: false })).toBeNull();
  });
});

/**
 * Production gives a learner 4 AI calls a day, so most of them only ever see the recorded run of
 * the level's starter. Their guess slip has to be graded against it all the same.
 */
describe("the recorded run on the page", () => {
  const L1 = "grounded-citation";
  const recordedFile = readText("public", "runs", `${L1}.json`);
  const draft = (slip: object) =>
    window.localStorage.setItem(`vg.guess.v1.${L1}`, JSON.stringify(slip));

  /** The page with the API down: only the static recorded log answers. */
  async function openRecorded(entry = "/play/library/grounded-citation") {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url.startsWith("/runs/")
            ? new Response(recordedFile, { status: 200 })
            : new Response("", { status: 503 }),
        ),
      ),
    );
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    render(
      <MemoryRouter initialEntries={[entry]}>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Xem lượt đã ghi" }));
    if (entry.includes("chieu=1"))
      fireEvent.click(await screen.findByRole("button", { name: "Mở kết quả" }));
    await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
  }

  // jsdom draws nothing: `focusOn` scrolls the results into view, which it does not implement.
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("grades the slip draft against it like a live run, with the surprise of a sure call", async () => {
    // Three of ten passing, and a sure "đạt" on a sample that fails: the recorded run is 0/10.
    draft({ passed: 3, failing: [9], bets: { "lib-l1-v01": { pass: true, confidence: "high" } } });
    await openRecorded();

    const result = screen.getByRole("region", { name: "Phiếu đoán của bạn" });
    expect(result.textContent).toContain("Bạn đoán 3 câu đạt; thực tế 0/10 câu đạt. Lệch 3 câu.");
    expect(result.textContent).toContain("Đoán sai");
    expect(result.textContent).toContain("Bất ngờ ở câu #1");
    // The debrief's own line reads the same grade.
    expect(document.body.textContent).toContain("Bạn đoán 3 câu đạt; thực tế 0/10 câu đạt.");
    // The slip left with the run, as it does for a live one.
    expect(window.localStorage.getItem(`vg.guess.v1.${L1}`)).toBeNull();
  });

  it("is still nobody's attempt: no stars, no history row, no hints", async () => {
    draft({ passed: 3, failing: [], bets: { "lib-l1-v01": { pass: true, confidence: "high" } } });
    await openRecorded();
    await screen.findByRole("region", { name: "Phiếu đoán của bạn" });

    expect(window.localStorage.getItem("vg-progress-v1")).toBeNull();
    expect(window.localStorage.getItem(`vg.history.v1.${L1}`)).toBeNull();
    expect(document.getElementById("wb-hints")).toBeNull();
  });

  it("does not put the debrief's pick on the player's last real run", async () => {
    // One run of their own in the strip; the recorded run's debrief is not about that run.
    recordRun(L1, {
      body: "{}",
      at: 1,
      stars: 1,
      tokens: 100,
      budget: 200,
      cases: [{ n: 1, role: "visible", passed: true }],
    });
    await openRecorded();
    const next = document.querySelector<HTMLInputElement>('input[name="debrief-next"]');
    if (!next) throw new Error("the debrief offers no next pick");
    fireEvent.click(next);
    expect(loadHistory(L1)).toHaveLength(1);
    expect(loadHistory(L1)[0]?.next).toBeUndefined();
  });

  it("does not announce the recorded log's 0/3 as the player's own result to a screen reader", async () => {
    await openRecorded();
    const live = [...document.querySelectorAll('[aria-live="polite"]')].map((el) => el.textContent);
    expect(live).toContain("Lượt ghi sẵn của cấu hình khởi đầu: 0/3 sao, chưa phải lượt của bạn.");
    expect(live.join(" ")).not.toContain("Kết quả ca tối nay");
  });

  it("does not put the debrief's why-pick on the player's last real run either", async () => {
    recordRun(L1, {
      body: "{}",
      at: 1,
      stars: 1,
      tokens: 100,
      budget: 200,
      cases: [{ n: 1, role: "visible", passed: true }],
    });
    await openRecorded();
    const group = await screen.findByRole("group", { name: /Vì sao câu #\d+ sai\?/ });
    const [first, second] = within(group).getAllByRole("radio");
    if (!first || !second) throw new Error("the why menu offers fewer than two reasons");
    fireEvent.click(first);
    expect(loadHistory(L1)).toHaveLength(1);
    expect(loadHistory(L1)[0]?.why).toBeUndefined();
  });

  it("says whose configuration it is: the starter's, and when the bench has moved off it", async () => {
    await openRecorded();
    const notice = () => document.querySelector("[data-recorded-notice]")?.textContent ?? "";
    expect(notice()).toContain("chưa phải lượt của bạn");
    expect(notice()).not.toContain("đã khác lượt ghi này");
    fireEvent.click(screen.getByRole("switch", { name: /Vòm Sao/ }));
    expect(notice()).toContain("Cấu hình trên bàn thợ của bạn đã khác lượt ghi này.");
  });

  it("shows no slip result when the learner filled no slip", async () => {
    await openRecorded();
    expect(screen.queryByRole("region", { name: "Phiếu đoán của bạn" })).toBeNull();
  });

  it("leaves the slip off the projector's recorded run, and the draft where it was (R3, R8)", async () => {
    const saved = { passed: 3, failing: [], bets: {} };
    draft(saved);
    await openRecorded("/play/library/grounded-citation?chieu=1");
    expect(screen.queryByRole("region", { name: "Phiếu đoán của bạn" })).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(`vg.guess.v1.${L1}`) ?? "null")).toEqual(saved);
  });

  it("keeps the draft when the log never came", async () => {
    draft({ passed: 3, failing: [], bets: {} });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("", { status: 503 }))),
    );
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    render(
      <MemoryRouter>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    const panel = within(screen.getByRole("complementary"));
    fireEvent.click(panel.getByRole("button", { name: "Xem lượt đã ghi" }));
    await waitFor(() => expect(panel.getByText(/Chưa xem được lượt đã ghi/)).toBeDefined());
    expect(window.localStorage.getItem(`vg.guess.v1.${L1}`)).not.toBeNull();
  });
});

/**
 * The recorded run beside a run of the player's own. Mở ca is a real POST and a real stream here:
 * only the network is faked, so what the page does between the two runs is the page's own.
 */
describe("the recorded run next to the player's own run", () => {
  const L1 = "grounded-citation";
  const recordedFile = readText("public", "runs", `${L1}.json`);
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const done = short.findIndex((f) => f.event === "run.finished");
  /** The short L1 run, with a (trap-only) gold reveal so it finishes the way a live one does. */
  const liveFrames = [
    ...short.slice(0, done),
    {
      id: 99,
      event: "run.finished",
      data: JSON.stringify({
        type: "run.finished",
        run: RUN,
        report: { gold: {}, diagnosis: [] },
        models: {},
      }),
    },
  ];

  class FakeEventSource {
    static CLOSED = 2;
    static instances: FakeEventSource[] = [];
    readyState = 0;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private listeners = new Map<string, ((message: MessageEvent<string>) => void)[]>();
    constructor(readonly url: string) {
      FakeEventSource.instances.push(this);
    }
    addEventListener(type: string, listener: (message: MessageEvent<string>) => void) {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }
    close() {
      this.readyState = FakeEventSource.CLOSED;
    }
    emit(frames: readonly { id: number; event: string; data: string }[]) {
      for (const f of frames)
        for (const listener of this.listeners.get(f.event) ?? [])
          listener({ data: f.data, lastEventId: String(f.id) } as MessageEvent<string>);
    }
  }

  /** What the network answers: the log from a promise the test holds, the POST at once. */
  let releaseLog: (() => void) | null = null;
  let quotaAsks = 0;
  function network(options: { holdLog?: boolean } = {}) {
    quotaAsks = 0;
    releaseLog = null;
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.startsWith("/runs/")) {
          const log = () => new Response(recordedFile, { status: 200 });
          return options.holdLog
            ? new Promise<Response>((resolve) => {
                releaseLog = () => resolve(log());
              })
            : Promise.resolve(log());
        }
        if (url.includes("/api/quota") && !url.includes("refund")) {
          // Plenty of calls at first; the player's own run then spends the day's pool.
          quotaAsks += 1;
          return Promise.resolve(
            Response.json({
              remaining: quotaAsks === 1 ? 500 : 0,
              resets_at: "2026-11-02T00:00:00+00:00",
              learner_daily: 999,
            }),
          );
        }
        if (url.includes("/api/runs") && init?.method === "POST")
          return Promise.resolve(
            Response.json({ run_id: RUN, created: true, issues: [] }, { status: 202 }),
          );
        return Promise.resolve(new Response("", { status: 503 }));
      }),
    );
  }
  function open() {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    render(
      <MemoryRouter>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    return starter;
  }
  /** Mở ca, and the stream of the player's own run to its end. */
  async function runOwn() {
    fireEvent.click(screen.getByRole("button", { name: "Mở ca" }));
    await waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));
    act(() => FakeEventSource.instances[0]?.emit(liveFrames));
  }
  const chips = () =>
    new Set(
      [...document.querySelectorAll("[data-state]")].map((el) => el.getAttribute("data-state")),
    );
  const notice = () => document.querySelector("[data-recorded-notice]")?.textContent ?? "";
  const before = "Kết quả của cấu hình trước khi bạn chỉnh.";

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    FakeEventSource.instances = [];
    vi.unstubAllGlobals();
  });

  it("shows the bench as changed, like the notice says, when it is not the starter's", async () => {
    network();
    open();
    // Not the starter: Vòm Sao attached. It ran, and then the player asks for the log.
    fireEvent.click(screen.getByRole("switch", { name: /Vòm Sao/ }));
    await runOwn();
    await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    expect(chips()).toEqual(new Set(["passed"]));
    fireEvent.click(await screen.findByRole("button", { name: "Xem lượt đã ghi" }));
    await waitFor(() => expect(document.querySelector("[data-recorded-notice]")).not.toBeNull());

    // The log is the starter's; the bench still holds the run before it, which is not the
    // starter: the bench says so, as the notice does, and does not draw the log's steps on it.
    expect(notice()).toContain("Cấu hình trên bàn thợ của bạn đã khác lượt ghi này.");
    expect(chips()).toEqual(new Set(["stale"]));
    expect(screen.getByText(before)).toBeDefined();
  });

  it("does not call the bench changed when it is the starter's, whatever ran before", async () => {
    network();
    open();
    fireEvent.click(screen.getByRole("switch", { name: /Vòm Sao/ }));
    await runOwn();
    await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    // Back to the starter, then the log: both say the same thing now.
    fireEvent.click(screen.getByRole("switch", { name: /Vòm Sao/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Xem lượt đã ghi" }));
    await waitFor(() => expect(document.querySelector("[data-recorded-notice]")).not.toBeNull());

    expect(notice()).not.toContain("đã khác lượt ghi này");
    expect(screen.queryByText(before)).toBeNull();
    expect(chips()).not.toContain("stale");
  });

  it("still grades a slip written after the player's own run against the log", async () => {
    network();
    open();
    await runOwn();
    await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    fireEvent.click(
      within(screen.getByRole("group", { name: "Đạt mấy/10?" })).getByText("3", { exact: true }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Xem lượt đã ghi" }));
    const result = await screen.findByRole("region", { name: "Phiếu đoán của bạn" });
    expect(result.textContent).toContain("thực tế 0/10 câu đạt");
  });

  it("keeps the player's own run's slip when the log arrives after Mở ca", async () => {
    network({ holdLog: true });
    window.localStorage.setItem(
      `vg.guess.v1.${L1}`,
      JSON.stringify({
        passed: 3,
        failing: [],
        bets: { "lib-l1-v01": { pass: true, confidence: "high" } },
      }),
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Xem lượt đã ghi" }));
    await waitFor(() => expect(releaseLog).not.toBeNull());
    // While the log is still on its way, the player opens a shift: the slip goes with it.
    await runOwn();
    await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    expect(screen.getByRole("region", { name: "Phiếu đoán của bạn" })).toBeDefined();
    // And the player starts the next draft before the log lands.
    fireEvent.click(
      within(screen.getByRole("group", { name: "Đạt mấy/10?" })).getByText("4", { exact: true }),
    );

    await act(async () => {
      releaseLog?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The run on screen is still the player's own, with the slip they filled for it.
    expect(document.querySelector("[data-recorded-notice]")).toBeNull();
    expect(screen.getByRole("region", { name: "Phiếu đoán của bạn" }).textContent).toContain(
      "Bạn đoán 3 câu đạt",
    );
    // The next draft is theirs still: the log's arrival did not grade it or clear it.
    expect(JSON.parse(window.localStorage.getItem(`vg.guess.v1.${L1}`) ?? "null")).toMatchObject({
      passed: 4,
    });
  });

  it("grades the slip as it stands when the log arrives, not as it stood at the click", async () => {
    network({ holdLog: true });
    window.localStorage.setItem(
      `vg.guess.v1.${L1}`,
      JSON.stringify({ passed: 3, failing: [], bets: {} }),
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Xem lượt đã ghi" }));
    await waitFor(() => expect(releaseLog).not.toBeNull());
    fireEvent.click(
      within(screen.getByRole("group", { name: "Đạt mấy/10?" })).getByText("5", { exact: true }),
    );
    await act(async () => {
      releaseLog?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const result = await screen.findByRole("region", { name: "Phiếu đoán của bạn" });
    expect(result.textContent).toContain("Bạn đoán 5 câu đạt");
  });
});

/**
 * Plan v0.7 3.1: the phone's floating "Tới Mở ca" link covers text, and once the results are on
 * screen it points the wrong way. It steps aside while they are in view, as it does for Mở ca.
 */
describe("the floating link to Mở ca", () => {
  const L1 = "grounded-citation";
  /** jsdom has no IntersectionObserver: this one reports only what a test tells it. */
  const watchers: { callback: IntersectionObserverCallback; targets: Set<Element> }[] = [];
  class FakeObserver {
    readonly targets = new Set<Element>();
    constructor(readonly callback: IntersectionObserverCallback) {
      watchers.push(this);
    }
    observe = (el: Element) => void this.targets.add(el);
    unobserve = (el: Element) => void this.targets.delete(el);
    disconnect = () => this.targets.clear();
    takeRecords = () => [];
  }
  /** Scrolls `el` into or out of view for everyone watching it. */
  const see = (el: Element | null | undefined, isIntersecting: boolean) => {
    if (!el) throw new Error("nothing to scroll to");
    act(() => {
      for (const w of watchers.filter((w) => w.targets.has(el)))
        w.callback([{ target: el, isIntersecting } as IntersectionObserverEntry], w as never);
    });
  };
  const link = () => document.querySelector("[data-jump-open]");

  beforeEach(() => {
    watchers.length = 0;
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url.startsWith("/runs/")
            ? new Response(readText("public", "runs", `${L1}.json`), { status: 200 })
            : new Response("", { status: 503 }),
        ),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const open = () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    render(
      <MemoryRouter>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
  };

  it("still goes away once Mở ca itself is in view", () => {
    open();
    expect(link()).not.toBeNull();
    see(document.getElementById("wb-aside"), true);
    expect(link()).toBeNull();
    see(document.getElementById("wb-aside"), false);
    expect(link()).not.toBeNull();
  });

  it("goes away while the results are in view, and comes back when they are not", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Xem lượt đã ghi" }));
    const heading = await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    const results = heading.closest("section");
    expect(link()).not.toBeNull();
    see(results, true);
    expect(link()).toBeNull();
    see(results, false);
    expect(link()).not.toBeNull();
  });

  it("stays away while either Mở ca or the results are still in view", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Xem lượt đã ghi" }));
    const heading = await screen.findByRole("heading", { level: 2, name: "Kết quả ca tối nay" });
    const results = heading.closest("section");
    see(document.getElementById("wb-aside"), true);
    see(results, true);
    see(results, false);
    expect(link()).toBeNull();
    see(document.getElementById("wb-aside"), false);
    expect(link()).not.toBeNull();
  });
});

describe("useRecordStars", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");
  const record = (run: RunView | null, level = l1.level) =>
    renderHook((props: { run: RunView | null }) => useRecordStars(level, props.run), {
      initialProps: { run },
    });

  it("records the stars once per scored run, under the level's zone and id", () => {
    const hook = record(replay(short.slice(0, scored)));
    expect(recordStars).not.toHaveBeenCalled();
    hook.rerender({ run: replay(short.slice(0, scored + 1)) });
    hook.rerender({ run: replay(short) }); // run.finished: same run, no second call
    expect(recordStars).toHaveBeenCalledExactlyOnceWith("library", "grounded-citation", 1);
    expect(readProgress()).toEqual({ library: { "grounded-citation": 1 } });

    const next = runReducer(null, { kind: "reset", runId: "f".repeat(32) });
    hook.rerender({ run: next });
    hook.rerender({ run: replay(short, next) });
    expect(recordStars).toHaveBeenCalledTimes(2);
  });

  it("keeps going when the storage fails", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => record(replay(short))).not.toThrow();
    expect(recordStars).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
    expect(window.localStorage.getItem(PROGRESS_KEY)).toBeNull();
  });

  it("warns instead of throwing when the entry is invalid", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(() => record(replay(short), { ...l1.level, zone: "Thư viện" })).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("usePreview", () => {
  /** One retrieved item in the shape the route really sends, so the parser is exercised too. */
  const item = (chunkId: string) => ({
    chunk_id: chunkId,
    rank: 1,
    score: 0.88,
    doc_id: "quy-che",
    dieu: 12,
    khoan: [1],
    hieu_luc: true,
  });

  /** Answers every preview POST with a chunk id naming the body it was asked about. */
  function serveByBody(fail = false) {
    return vi.fn((_url: string, init?: RequestInit) => {
      if (fail) return Promise.resolve(new Response("", { status: 503 }));
      // previewRetrieval always sends the graph as a JSON string, never a Blob or a stream.
      const body = typeof init?.body === "string" ? init.body : "";
      const payload = {
        case: "lib-l1-v01",
        nodes: { vs: { kind: "retrieved", items: [item(`chunk-for-${body}`)] } },
      };
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
  }

  const pulled = (nodes: ReturnType<typeof usePreview>) => nodes?.vs?.items[0]?.chunk_id;

  it("draws no dome for a bench whose preview has not come back yet", async () => {
    vi.useFakeTimers();
    const fetchMock = serveByBody();
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "top_k=3" } },
    );

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-top_k=3");

    // The player drags the knob: a different variant, so different chunks and different scores.
    rerender({ body: "top_k=9" });
    // Before: the dome went on drawing the 3-pull and printing its cosines beside a slot that
    // already read 9 -- a quarter of a second on a warm API, 33 s on a cold Render free one.
    expect(result.current).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-top_k=9");
    vi.useRealTimers();
  });

  it("hides a failed preview, and has the old bench's picture ready if the knob goes back", async () => {
    vi.useFakeTimers();
    const good = serveByBody();
    vi.stubGlobal("fetch", good);
    const { result, rerender } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "a" } },
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-a");

    const bad = serveByBody(true);
    vi.stubGlobal("fetch", bad);
    rerender({ body: "b" });
    await act(() => vi.advanceTimersByTimeAsync(400));
    // A failed preview is no preview -- and never the previous bench's, which is what the key
    // is for; nothing here needs clearing.
    expect(result.current).toBeNull();

    // Undo the knob: the picture for this exact bench is the one already measured.
    vi.stubGlobal("fetch", serveByBody(true));
    rerender({ body: "a" });
    expect(pulled(result.current)).toBe("chunk-for-a");
    vi.useRealTimers();
  });

  it("asks for nothing while the run on screen still matches the bench", async () => {
    vi.useFakeTimers();
    const fetchMock = serveByBody();
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => usePreview("grounded-citation", "lib-l1-v01", "top_k=3", false));
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(fetchMock).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe("usePreview stops work the bench no longer needs", () => {
  it("aborts a request already in flight when the knob moves again", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.signal) signals.push(init.signal);
        return new Promise<Response>(() => {
          /* never settles: the instance is still working on it */
        });
      }),
    );
    const { rerender, unmount } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "top_k=3" } },
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);

    rerender({ body: "top_k=9" });
    // The answer to the old question is already unusable; the 0,1-CPU instance should not
    // finish computing it.
    expect(signals[0]?.aborted).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(signals).toHaveLength(2);
    unmount();
    expect(signals[1]?.aborted).toBe(true);
    vi.useRealTimers();
  });
});

describe("useRecordHistory", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");
  const BODY = '{"schema":1,"nodes":[],"edges":[]}';
  const record = (run: RunView | null, body: string | null = BODY) =>
    renderHook((props: { run: RunView | null }) => useRecordHistory(l1.level.id, props.run, body), {
      initialProps: { run },
    });

  it("keeps the run once it is scored, with the graph that ran and each case's verdict", () => {
    const hook = record(replay(short.slice(0, scored)));
    // Nothing yet: a run still going has no result to remember.
    expect(loadHistory(l1.level.id)).toEqual([]);

    hook.rerender({ run: replay(short.slice(0, scored + 1)) });
    const kept = loadHistory(l1.level.id);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.body).toBe(BODY);
    expect(kept[0]?.stars).toBe(1);
    expect(kept[0]?.cases.map((c) => [c.n, c.passed])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it("keeps the slip's bets with the run: how sure, and whether the call was right", () => {
    const run = replay(short.slice(0, scored + 1));
    if (!run) throw new Error("no run");
    const [first, second] = run.cases;
    if (!first || !second) throw new Error("the short run has two cases");
    const slip = {
      passed: null,
      failing: [],
      bets: {
        // Both cases passed: a "pass" bet is right, a "fail" bet is wrong.
        [first.id]: { pass: true, confidence: "high" as const },
        [second.id]: { pass: false, confidence: "low" as const },
      },
    };
    renderHook(() => useRecordHistory(l1.level.id, run, BODY, undefined, slip));
    expect(loadHistory(l1.level.id)[0]?.bets).toEqual([
      { confidence: "high", right: true },
      { confidence: "low", right: false },
    ]);
  });

  it("remembers which case failed, which is the whole point of the strip", () => {
    // The committed short run passes both cases, so a fixture that cannot fail would let
    // `passed: true` for everything through.
    const run = replay(short.slice(0, scored + 1));
    if (!run) throw new Error("no run");
    const withFailure: RunView = {
      ...run,
      cases: run.cases.map((c, i) =>
        i !== 1 || !c.graded ? c : { ...c, graded: { ...c.graded, passed: false } },
      ),
    };
    record(withFailure);
    expect(loadHistory(l1.level.id)[0]?.cases.map((c) => c.passed)).toEqual([true, false]);
  });

  it("writes one entry per run, however many events arrive after the score", () => {
    const hook = record(replay(short.slice(0, scored + 1)));
    hook.rerender({ run: replay(short) }); // run.finished: the same run
    expect(loadHistory(l1.level.id)).toHaveLength(1);

    const next = runReducer(null, { kind: "reset", runId: "f".repeat(32) });
    hook.rerender({ run: next });
    hook.rerender({ run: replay(short, next) });
    expect(loadHistory(l1.level.id)).toHaveLength(2);
  });

  it("never persists a fact or a gold reveal, which the server hands over per role", () => {
    // A localStorage copy would outlive the role gate the server and Results both apply.
    record(replay(short.slice(0, scored + 1)));
    const raw = window.localStorage.getItem(`vg.history.v1.${l1.level.id}`) ?? "";
    expect(raw).not.toContain("gold");
    expect(raw).not.toContain("facts");
    expect(raw).not.toContain("question");
  });

  it("remembers nothing when it does not know which graph ran", () => {
    record(replay(short.slice(0, scored + 1)), null);
    expect(loadHistory(l1.level.id)).toEqual([]);
  });
});

describe("useRecordHistory and the live bench", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");

  it("writes nothing more when the player edits the bench after a scored run", () => {
    // The hook takes the graph that RAN. Watching the live body would add an entry on every
    // knob turn, filling the five slots with one run.
    const run = replay(short.slice(0, scored + 1));
    const hook = renderHook(
      (props: { body: string }) => useRecordHistory(l1.level.id, run, props.body),
      { initialProps: { body: '{"ran":1}' } },
    );
    expect(loadHistory(l1.level.id)).toHaveLength(1);
    hook.rerender({ body: '{"ran":1,"edited":true}' });
    hook.rerender({ body: '{"ran":1,"edited":2}' });
    expect(loadHistory(l1.level.id)).toHaveLength(1);
  });
});

describe("a run the daily cap cut short is not a star attempt", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const capped = short.map((f) => {
    if (f.event !== "case.graded") return f;
    const data = JSON.parse(f.data) as Record<string, unknown>;
    return {
      ...f,
      data: JSON.stringify({ ...data, status: "skipped_budget", reason: "daily_cap" }),
    };
  });

  it("does not overwrite the stored stars, and does not join the history", () => {
    // §3.3: "không tính là một lần thử sao (… không ghi đè kết quả sao)". The run is still
    // graded and still on screen; it just is not a result.
    const run = replay(capped);
    renderHook(() => {
      useRecordStars(l1.level, run);
      useRecordHistory(l1.level.id, run, '{"ran":1}');
    });
    expect(recordStars).not.toHaveBeenCalled();
    expect(readProgress()).toEqual({});
    expect(loadHistory(l1.level.id)).toEqual([]);
  });

  it("still records a run whose cases the player's own budget skipped", () => {
    // The paired positive: an ordinary failure must still be a result, or "never record"
    // would pass the test above.
    const ownBudget = short.map((f) => {
      if (f.event !== "case.graded") return f;
      const data = JSON.parse(f.data) as Record<string, unknown>;
      return { ...f, data: JSON.stringify({ ...data, status: "skipped_budget" }) };
    });
    const run = replay(ownBudget);
    renderHook(() => {
      useRecordStars(l1.level, run);
      useRecordHistory(l1.level.id, run, '{"ran":1}');
    });
    expect(recordStars).toHaveBeenCalledOnce();
    expect(loadHistory(l1.level.id)).toHaveLength(1);
  });

  it("leaves a case that never ran out of the strip instead of calling it a failure", () => {
    // `passed: c.graded?.passed ?? false` labelled an ungraded case as broken, which is a
    // verdict the run never reached.
    const run = replay(
      short.slice(
        0,
        short.findIndex((f) => f.event === "case.graded"),
      ),
    );
    const scoredWithUngraded: RunView | null =
      run === null ? null : { ...run, score: { stars: 1, tokens: 1, budget: 2 } as never };
    renderHook(() => useRecordHistory(l1.level.id, scoredWithUngraded, '{"ran":1}'));
    expect(loadHistory(l1.level.id)[0]?.cases).toEqual([]);
  });
});

describe("useRecordHistory reports what it wrote", () => {
  const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
  const scored = short.findIndex((f) => f.event === "run.scored");

  it("hands the fresh list back, because the store is otherwise write-only", () => {
    // Without this the strip would show nothing until the next page load: loadHistory has no
    // other caller on the page.
    const seen: RunMark[][] = [];
    renderHook(() =>
      useRecordHistory(l1.level.id, replay(short.slice(0, scored + 1)), '{"ran":1}', (runs) =>
        seen.push(runs),
      ),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]?.[0]?.body).toBe('{"ran":1}');
  });
});

describe("going back to a remembered configuration", () => {
  const seed = (body: string, stars: 0 | 1 | 2 | 3 = 1) =>
    window.localStorage.setItem(
      `vg.history.v1.${l1.level.id}`,
      JSON.stringify({
        runs: [
          {
            body,
            at: 1,
            stars,
            tokens: 10,
            budget: 20,
            cases: [{ n: 1, role: "visible", passed: true }],
          },
        ],
      }),
    );

  const page = () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    return render(
      <MemoryRouter>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
  };

  it("puts the starred run's values back on the bench, and saves them", () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("no starter");
    const seven = setParam(
      l1,
      setAttached(starter, "vector_search", true),
      "vector_search",
      "top_k",
      7,
    );
    seed(JSON.stringify(graphFromBench(l1, seven)));
    page();
    // L1 starts with no search block, so the knob is not even on the bench yet.
    expect(screen.queryByRole("slider", { name: /Móc kéo/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Quay về bản đạt gần nhất" }));
    fireEvent.click(screen.getByRole("button", { name: "Quay về" }));

    // The drawn control, not a handler call: this is what the player sees.
    expect(screen.getByRole("slider", { name: /Móc kéo/ })).toHaveProperty("value", "7");
    expect(window.localStorage.getItem(`vg.bench.v1.${l1.level.id}`)).toContain('"top_k":7');
  });

  it("leaves the bench alone and says so when that configuration no longer fits", () => {
    // A value outside today's domain, the same case a discarded saved config hits (W8).
    seed(
      '{"schema":1,"nodes":[{"id":"vs","type":"vector_search","params":{"top_k":99}}],"edges":[]}',
    );
    page();
    fireEvent.click(screen.getByRole("button", { name: "Quay về bản đạt gần nhất" }));
    fireEvent.click(screen.getByRole("button", { name: "Quay về" }));
    // Untouched: still the starter, with no search block and so no knob.
    expect(screen.queryByRole("slider", { name: /Móc kéo/ })).toBeNull();
    expect(screen.getByRole("switch", { name: /Vòm Sao/ })).toHaveProperty("checked", false);
    expect(screen.getByText(/không còn vẽ được trên bàn thợ/)).toBeDefined();
  });

  it("offers nothing to go back to when no remembered run earned a star", () => {
    seed('{"schema":1,"nodes":[],"edges":[]}', 0);
    page();
    expect(screen.queryByRole("button", { name: /Quay về bản đạt/ })).toBeNull();
  });

  // The way back reads the history, which the projector hides (R3). It also turned up the moment
  // a covered run earned a star, so the room saw the result before "Mở kết quả" (R4).
  it("offers no way back on the projector", () => {
    seed('{"schema":1,"nodes":[],"edges":[]}');
    page();
    expect(screen.getByRole("button", { name: "Quay về bản đạt gần nhất" })).toBeDefined();
    cleanup();
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    render(
      <MemoryRouter initialEntries={["/play/library/grounded-citation?chieu=1"]}>
        <WorkbenchPage env={l1} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("region", { name: "Cả lớp đoán" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Quay về bản đạt/ })).toBeNull();
  });
});

describe("the world flag on the projector (lesson plan R4, R8)", () => {
  const w1 = testEnv("direct-injection");
  const page = (url: string) => {
    const starter = starterBench(w1);
    if (!starter) throw new Error("W1 starter is not drawable");
    return render(
      <MemoryRouter initialEntries={[url]}>
        <WorkbenchPage env={w1} starter={starter} back="/play/watchtower" />
      </MemoryRouter>,
    );
  };

  it("leaves the receipt unstamped by a star this browser saved before the lesson", () => {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ [w1.level.zone]: { [w1.level.id]: 3 } }),
    );
    page("/play/watchtower/direct-injection");
    expect(document.querySelector("[data-scene-receipt] [data-scene-won]")).not.toBeNull();
    cleanup();
    // A rehearsal on this laptop, or a pair's own put up: the room has guessed nothing yet.
    page("/play/watchtower/direct-injection?chieu=1");
    expect(screen.getByRole("region", { name: "Cả lớp đoán" })).toBeDefined();
    expect(document.querySelector("[data-scene-receipt]")).not.toBeNull();
    expect(document.querySelector("[data-scene-won]")).toBeNull();
  });
});

describe("revealable: the runs the teacher can open on the projector (R4)", () => {
  const frames = parseSse(readText("e2e", "data", "run-w1-reference.sse"));
  const upTo = (event: string) => {
    const run = replay(frames.slice(0, frames.findIndex((f) => f.event === event) + 1));
    if (!run) throw new Error("no run");
    return run;
  };
  const failed = (run: RunView): RunView => ({
    ...run,
    phase: "failed",
    stream: "closed",
    failure: { code: "internal", message_vi: "Lỗi." },
  });

  it("opens a finished run, and one that failed after its stars or a graded case", () => {
    expect(revealable(upTo("run.finished"))).toBe(true);
    expect(revealable(failed(upTo("run.scored")))).toBe(true);
    expect(revealable(failed(upTo("case.graded")))).toBe(true);
  });

  it("has nothing to open while the run is on, or after a failure before any grade", () => {
    expect(revealable(upTo("run.scored"))).toBe(false);
    expect(revealable(upTo("case.graded"))).toBe(false);
    expect(revealable(failed(upTo("run.started")))).toBe(false);
  });
});

describe("useStarRunAfterSample (N2)", () => {
  const started = (scope?: "mau") => ({
    id: 1,
    event: "run.started" as const,
    data: JSON.stringify({
      scope,
      ingestion: [],
      cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
    }),
  });
  const graded = (passed: boolean) => ({
    id: 2,
    event: "case.graded" as const,
    data: JSON.stringify({
      case: "v01",
      status: passed ? "ok" : "fail",
      passed,
      counted: true,
      criteria: {},
      labels: [],
    }),
  });
  const done = {
    id: 3,
    event: "run.finished" as const,
    data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
  };
  const sample = (passed: boolean) => replay([started("mau"), graded(passed), done]);
  const BODY = '{"schema":1,"nodes":[],"edges":[]}';

  const chain = (run: RunView | null, body: string | null = BODY, samplesOnly = false) => {
    const started: string[] = [];
    const hook = renderHook(
      (props: { run: RunView | null }) =>
        useStarRunAfterSample(props.run, body, (b) => started.push(b), samplesOnly),
      { initialProps: { run } },
    );
    return { started, hook };
  };

  it("stops after the samples when the day's pool only covered them (§5.1)", () => {
    expect(chain(sample(true), BODY, true).started).toEqual([]);
  });

  it("starts the star run on the graph that cleared the gate, not the bench as it stands now", () => {
    const { started } = chain(sample(true));
    expect(started).toEqual([BODY]);
  });

  it("starts nothing when a sample case failed", () => {
    expect(chain(sample(false)).started).toEqual([]);
  });

  it("starts nothing for a star run, which is already the second step", () => {
    expect(chain(replay([started(), graded(true), done])).started).toEqual([]);
  });

  it("starts the star run once, however often the sample run re-renders", () => {
    const { started, hook } = chain(sample(true));
    hook.rerender({ run: sample(true) });
    hook.rerender({ run: sample(true) });
    expect(started).toEqual([BODY]);
  });

  it("starts nothing when nobody knows which graph ran", () => {
    expect(chain(sample(true), null).started).toEqual([]);
  });
});

describe("a recorded run is nobody's attempt (N4)", () => {
  // Today every shipped log happens to score 0, so a missing guard would leave no mark and the
  // test would pass on the content rather than on the code. Three stars makes it bite.
  const scored = (stars: number) => ({
    id: 2,
    event: "run.scored" as const,
    data: JSON.stringify({
      score: {
        stars,
        s1: true,
        s2: true,
        s3: true,
        normal_passed: 8,
        normal_total: 8,
        traps_passed: 2,
        traps_total: 2,
        tokens: 8800,
        budget: 15000,
      },
    }),
  });
  const log = (scope?: "da_ghi") => [
    {
      id: 1,
      event: "run.started" as const,
      data: JSON.stringify({
        scope,
        ingestion: [],
        cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
      }),
    },
    scored(3),
    {
      id: 3,
      event: "run.finished" as const,
      data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
    },
  ];

  it("writes no stars for a replayed log, however many it says it earned", () => {
    renderHook(() => useRecordStars(l1.level, replay(log("da_ghi"))));
    expect(recordStars).not.toHaveBeenCalled();
    expect(readProgress()).toEqual({});
  });

  it("still writes the stars of the player's own star run, so the guard is not a blanket", () => {
    renderHook(() => useRecordStars(l1.level, replay(log())));
    expect(recordStars).toHaveBeenCalledExactlyOnceWith("library", "grounded-citation", 3);
  });

  it("puts no row in the regression strip for a run the player never made", () => {
    renderHook(() => useRecordHistory("grounded-citation", replay(log("da_ghi")), "{}"));
    expect(loadHistory("grounded-citation")).toEqual([]);
  });

  it("still puts the player's own star run in the strip", () => {
    renderHook(() => useRecordHistory("grounded-citation", replay(log()), "{}"));
    expect(loadHistory("grounded-citation")).toHaveLength(1);
  });
});

describe("useRecordedRun (N4)", () => {
  const body = JSON.parse(readText("public", "runs", "grounded-citation.json")) as unknown;

  function serve(status: number, payload: unknown = body) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(JSON.stringify(payload), { status }));
    });
    return urls;
  }

  afterEach(() => vi.unstubAllGlobals());

  it("asks nobody for anything until the player asks to see it", () => {
    const urls = serve(200);
    renderHook(() => useRecordedRun(l1.level));
    expect(urls).toEqual([]);
  });

  it("plays the shipped log off the static file, not off the API", async () => {
    const urls = serve(200);
    const { result } = renderHook(() => useRecordedRun(l1.level));
    await act(() => result.current.show());
    expect(urls).toEqual(["/runs/grounded-citation.json"]);
    expect(result.current.run?.phase).toBe("finished");
    expect(result.current.run?.scope).toBe("da_ghi");
  });

  it("fetches once however often the player reopens it", async () => {
    const urls = serve(200);
    const { result } = renderHook(() => useRecordedRun(l1.level));
    await act(() => result.current.show());
    await act(() => result.current.show());
    expect(urls).toHaveLength(1);
  });

  it("leaves the level playable when the file is missing", async () => {
    serve(404, null);
    const { result } = renderHook(() => useRecordedRun(l1.level));
    await act(() => result.current.show());
    expect(result.current.run).toBeNull();
    expect(result.current.failed).toBe(true);
  });

  it("asks again after a failure: a network that dropped once may be back", async () => {
    serve(503, null);
    const { result } = renderHook(() => useRecordedRun(l1.level));
    await act(() => result.current.show());
    expect(result.current.failed).toBe(true);
    serve(200);
    await act(() => result.current.show());
    expect(result.current.failed).toBe(false);
    expect(result.current.run?.phase).toBe("finished");
  });

  // The version is the level's, not a constant: a level whose cases moved on must not be
  // answered with the run recorded against the old ones.
  it("refuses a log recorded before this version of the level", async () => {
    serve(200);
    const { result } = renderHook(() => useRecordedRun({ ...l1.level, version: 2 }));
    await act(() => result.current.show());
    expect(result.current.run).toBeNull();
    expect(result.current.failed).toBe(true);
  });

  it("leaves the level playable when the file is some other level's", async () => {
    serve(200, JSON.parse(readText("public", "runs", "chunk-tuning.json")));
    const { result } = renderHook(() => useRecordedRun(l1.level));
    await act(() => result.current.show());
    expect(result.current.run).toBeNull();
    expect(result.current.failed).toBe(true);
  });
});

describe("useLastSample (N2)", () => {
  const started = (scope?: "mau") => ({
    id: 1,
    event: "run.started" as const,
    data: JSON.stringify({
      scope,
      ingestion: [],
      cases: [{ id: "v01", role: "visible", vai: "su-kien", question: "a" }],
    }),
  });
  const graded = {
    id: 2,
    event: "case.graded" as const,
    data: JSON.stringify({
      case: "v01",
      status: "ok",
      passed: true,
      counted: true,
      criteria: {},
      labels: [],
    }),
  };
  const done = {
    id: 3,
    event: "run.finished" as const,
    data: JSON.stringify({ report: { gold: {}, diagnosis: [] }, models: {} }),
  };
  const sample = () => replay([started("mau"), graded, done]);
  const star = () => replay([started(), graded, done]);

  it("remembers nothing before a sample run has finished", () => {
    const { result } = renderHook(() => useLastSample(replay([started("mau")])));
    expect(result.current).toBeNull();
  });

  // "Run chấm sao đang chạy tiếp" is a promise about a state the player must be able to see.
  // Dropping the summary the moment the star run starts makes that sentence unreadable.
  it("keeps the finished sample on screen while the star run behind it runs", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    expect(result.current?.scope).toBe("mau");
    rerender({ run: star() });
    expect(result.current?.scope).toBe("mau");
  });

  // A second Mở ca resets the run rather than clearing it, so "null" is not the signal. While
  // the new samples run, last shift's "Cả 3 câu mẫu đạt" would otherwise still be on screen.
  it("forgets it the moment a new sample run starts, not when that one finishes", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    expect(result.current).not.toBeNull();
    rerender({ run: replay([started("mau")]) });
    expect(result.current).toBeNull();
  });

  it("forgets it once a fresh Mở ca puts a new run in its place", () => {
    const { result, rerender } = renderHook(
      (props: { run: RunView | null }) => useLastSample(props.run),
      { initialProps: { run: null as RunView | null } },
    );
    rerender({ run: sample() });
    rerender({ run: null });
    expect(result.current).toBeNull();
  });
});

describe("useStaticViz (N22)", () => {
  const body = JSON.parse(readText("public", "viz", "chunk-tuning.json")) as unknown;
  const l2 = testEnv("chunk-tuning");

  function serve(status: number, payload: unknown = body) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(JSON.stringify(payload), { status }));
    });
    return urls;
  }

  afterEach(() => vi.unstubAllGlobals());

  // The free preview, so it loads without being asked: by the time the player drags the blade
  // the strip has to already be able to redraw.
  it("loads the level's static data off the static file, unprompted", async () => {
    const urls = serve(200);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(urls).toEqual(["/viz/chunk-tuning.json"]);
    expect(result.current?.ranks["theo_dieu-512-10"]).toBeDefined();
  });

  it("leaves the level playable when the data is missing", async () => {
    serve(404, null);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  it("refuses another level's data rather than drawing it", async () => {
    serve(200, JSON.parse(readText("public", "viz", "grounded-citation.json")));
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  // A file missing one of its four parts would be handed on and then throw on first access,
  // because `data.strips[variant]` reads a property of undefined.
  it("refuses a file that is missing one of its parts", async () => {
    const rest = Object.fromEntries(
      Object.entries(body as Record<string, unknown>).filter(([key]) => key !== "strips"),
    );
    serve(200, rest);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  it("refuses data recorded before this version of the level", async () => {
    serve(200);
    const { result } = renderHook(() => useStaticViz({ ...l2.level, version: 2 }));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });
});
