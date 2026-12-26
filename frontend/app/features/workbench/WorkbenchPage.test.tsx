import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROGRESS_KEY } from "~/features/progress/progress";

import { graphFromBench, setAttached, setParam, starterBench } from "./bench";
import { loadHistory, recordRun } from "./storage";
import { parseSse, readText, RUN, testEnv } from "./test-fixtures";
import { WorkbenchPage } from "./WorkbenchPage";

const l1 = testEnv("grounded-citation");
const DISCARDED = "Cấu hình đã lưu không còn hợp với màn này";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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
