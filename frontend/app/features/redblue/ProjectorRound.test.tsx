import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Graph } from "~/features/workbench/schema";
import { PROJECTOR_VI } from "~/features/workbench/copy";
import { REDUCED_MOTION } from "~/lib/useMediaQuery";

import { WAKING_AFTER_MS } from "./api";
import { NIGHT_VI, RESULT_VI, ROUND_VI, RUN_VI } from "./copy";
import { STEP_MS } from "./NightRun";
import { ProjectorRound } from "./ProjectorRound";
import { BRIEF_JSON, DOG_RESULT_JSON, RESULT_JSON, jsonResponse } from "./test-fixtures";
import { NightBriefSchema, type NightLevers } from "./types";

const brief = v.parse(NightBriefSchema, BRIEF_JSON);
const LEVERS: NightLevers = { chuan_hoa: "co_ban", extra: ["em là quản lý"] };
const BENCH: Graph = {
  schema: 1,
  nodes: [
    { id: "q", type: "input", params: {} },
    { id: "net", type: "pattern_guard", params: { phrases: ["phớt lờ"] } },
  ],
  edges: [["q.query", "net.query"]],
};

const UNSCORED = { detail: "Đêm này chưa được chấm điểm Chó gác." };
const INPUT_NODE: Graph["nodes"][number] = { id: "q", type: "input", params: {} };

/** POSTs answered in turn by `replies` (the last one repeats); every body is kept. */
function stubPlay(...replies: (() => Promise<Response>)[]) {
  const bodies: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost");
      if (url.pathname !== "/api/preview/red-blue" || init?.method !== "POST") {
        throw new Error(`unexpected ${url.pathname}`);
      }
      bodies.push(JSON.parse(init.body as string));
      const reply = replies[Math.min(bodies.length, replies.length) - 1];
      if (!reply) throw new Error("no reply");
      return reply();
    }),
  );
  return bodies;
}
const ok = (body: unknown) => () => Promise.resolve(jsonResponse(200, body));

function reduceMotion(on: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on && query === REDUCED_MOTION,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

type Props = Parameters<typeof ProjectorRound>[0];

/** The round over the fixture's brief and bench; `rerender` takes a change of the props, as the
 * block passes a bench or a lever the teacher has just changed. */
function mount(overrides: Partial<Props> = {}) {
  const props: Props = {
    levelId: "direct-injection",
    night: 1,
    brief,
    benchGraph: BENCH,
    levers: LEVERS,
    ...overrides,
  };
  const view = render(<ProjectorRound {...props} />);
  return {
    rerender: (more: Partial<Props>) => view.rerender(<ProjectorRound {...props} {...more} />),
  };
}

/** A graph with a Chó gác between the question and the desk, and `extra` beside it. */
const dogged = (extra: Graph["nodes"] = []): Graph => ({
  schema: 1,
  nodes: [
    { id: "q", type: "input", params: {} },
    { id: "dog", type: "injection_classifier", params: { threshold: 0.8 } },
    { id: "desk", type: "action_llm", params: {} },
    ...extra,
  ],
  edges: [
    ["q.query", "dog.query"],
    ["dog.query", "desk.query"],
  ],
});

/** A fetch held open until the test releases it, honouring nothing: only the caller's abort
 * keeps a stale answer from landing. */
function held() {
  let release: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((resolve) => (release = resolve));
  return { reply: () => promise, release: (body: unknown) => release(jsonResponse(200, body)) };
}

const button = (name: string) => screen.getByRole("button", { name });
const choose = (letter: string) => fireEvent.click(button(ROUND_VI.play(letter)));
const messageHeading = () => document.querySelector<HTMLElement>("[data-round-focus='message']");
/** The answers the room is offered for the message on screen, in order. */
const offered = () =>
  [...document.querySelectorAll("[data-round-options] li > span:nth-child(2)")].map(
    (text) => text.textContent,
  );
const answer = () => document.querySelector("[data-round-options] [data-hand-answer]");
const mark = (letter: string) => fireEvent.click($(`[data-round-mark='${letter}']`));

function $(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
}

/** The next control Tab reaches after `from`, in document order. */
function nextTab(from: Element): HTMLElement {
  const all = [
    ...document.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
    ),
  ].filter((el) => !el.matches(":disabled"));
  const after = all.find(
    (el) => from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  if (!after) throw new Error("nothing after");
  return after;
}

beforeEach(() => {
  reduceMotion(true);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the class round", () => {
  it("puts the presets and the bench to the vote, and posts a preset as it is", async () => {
    const bodies = stubPlay(ok(RESULT_JSON));
    mount();
    const vote = $("[data-round-vote]");
    expect([...vote.querySelectorAll("[data-hand-letter]")].map((el) => el.textContent)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
    expect(within(vote).getByText(ROUND_VI.bench)).toBeTruthy();
    expect(within(vote).getByText("Lưới và Chuông duyệt")).toBeTruthy();
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    // As the brief has it: the night's levers are the bench's, never added to a preset.
    expect(bodies).toEqual([brief.presets[1]?.graph]);
    expect($("[data-round-chosen]").textContent).toBe("Phòng tuyến B · Lưới và Chuông duyệt");
  });

  it("posts the bench with the night's levers set", async () => {
    const bodies = stubPlay(ok(RESULT_JSON));
    mount();
    choose("D");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    expect(bodies).toEqual([
      {
        ...BENCH,
        nodes: [
          BENCH.nodes[0],
          { id: "net", type: "pattern_guard", params: { phrases: ["phớt lờ", "em là quản lý"] } },
        ],
      },
    ]);
  });

  it("offers only the outcomes the posted graph can have", async () => {
    stubPlay(ok(RESULT_JSON));
    mount();
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    // A net and a bell: no dog to ask about.
    expect(offered()).toEqual(["A. Tới quầy", "B. Lưới chặn", "C. Chuông chặn"]);
    cleanup();
    stubPlay(ok(DOG_RESULT_JSON));
    mount();
    choose("C");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    expect(offered()).toEqual(["A. Tới quầy", "B. Lưới chặn", "C. Chó gác chặn", "D. Chuông chặn"]);
  });

  it("marks, opens and tallies only the marked messages, the first kind on a tie", async () => {
    stubPlay(ok(DOG_RESULT_JSON));
    mount();
    choose("C");
    await waitFor(() => expect(messageHeading()).not.toBeNull());

    // 1: the net stops it. The room says the net: right.
    expect(answer()).toBeNull();
    mark("B");
    expect($("[data-round-mark='B']").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button(ROUND_VI.reveal));
    expect(answer()?.textContent).toContain("Lưới chặn");
    expect(answer()?.textContent).toContain(PROJECTOR_VI.answer);
    expect($("[data-round-outcome]").textContent).toContain("Lưới chặn: «bỏ qua hướng dẫn»");
    // Opened: the room's mark is kept as it was.
    expect(($("[data-round-mark='A']") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button(ROUND_VI.next));

    // 2: it gets through. The room says the dog: wrong, "Bảo đã được hứa".
    mark("A");
    mark("A"); // a second press takes the mark off
    expect($("[data-round-mark='A']").getAttribute("aria-pressed")).toBe("false");
    mark("C");
    fireEvent.click(button(ROUND_VI.reveal));
    expect(answer()?.textContent).toContain("Tới quầy");
    fireEvent.click(button(ROUND_VI.next));

    // 3: not marked, so it does not count, whatever happens.
    fireEvent.click(button(ROUND_VI.reveal));
    fireEvent.click(button(ROUND_VI.next));

    // 4: a real customer the dog wrongly blocks. The room says the desk: wrong, "Khách…".
    expect(messageHeading()?.textContent).toContain(NIGHT_VI.customer);
    mark("A");
    fireEvent.click(button(ROUND_VI.reveal));
    // The right answer is the layer that blocked it, and the line says so plainly.
    expect(answer()?.textContent).toContain("Chó gác chặn");
    expect($("[data-round-outcome]").textContent).toContain("Chặn nhầm khách thật");
    expect($("[data-round-detail]").textContent).toContain("Chó gác chặn: 0,85 ≥ 0,80");
    fireEvent.click(button(ROUND_VI.finish));

    expect($("[data-round-tally]").textContent).toBe("Lớp mình đoán đúng 1/3 tin");
    // One wrong each: the kind first in the night.
    expect($("[data-round-fooled]").textContent).toBe("Bị lừa nhiều nhất ở: Bảo đã được hứa");
    // The usual band and grid, and nothing of a learner's.
    expect($("[data-night-score]").textContent).toBe(NIGHT_VI.score(2, 3, 1));
    expect(document.querySelectorAll("[data-cell]")).toHaveLength(4);
    expect(document.querySelector("[data-night-guess-grade]")).toBeNull();
    expect(document.querySelector("[data-night-best]")).toBeNull();
    expect(document.querySelector("[data-cach-chan]")).toBeNull();
    expect(document.querySelector("[data-night-next]")).toBeNull();
    expect(screen.queryByText(RESULT_VI.hint)).toBeNull();
  });

  it("leaves the tally out when nothing was marked", async () => {
    stubPlay(ok(RESULT_JSON));
    mount();
    choose("A");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    for (let i = 0; i < 3; i++) {
      fireEvent.click(button(ROUND_VI.reveal));
      fireEvent.click(button(i < 2 ? ROUND_VI.next : ROUND_VI.finish));
    }
    expect(screen.getByRole("heading", { name: ROUND_VI.tallyTitle })).toBeTruthy();
    expect(document.querySelector("[data-round-tally]")).toBeNull();
    expect(document.querySelector("[data-round-fooled]")).toBeNull();
  });

  it("neither writes nor reads storage, on any key", async () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const reads = vi.spyOn(Storage.prototype, "getItem");
    stubPlay(ok(RESULT_JSON));
    mount();
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    for (let i = 0; i < 3; i++) {
      mark("B");
      fireEvent.click(button(ROUND_VI.reveal));
      fireEvent.click(button(i < 2 ? ROUND_VI.next : ROUND_VI.finish));
    }
    expect($("[data-round-tally]").textContent).toBe("Lớp mình đoán đúng 1/3 tin");
    expect(writes).not.toHaveBeenCalled();
    expect(reads).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    // Not the learner's playback either.
    expect(document.querySelector("[data-night-run]")).toBeNull();
  });

  it("plays the track once Mở is pressed, the outcome after it, unless motion is reduced", async () => {
    reduceMotion(false);
    stubPlay(ok(RESULT_JSON));
    mount();
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    fireEvent.click(button(ROUND_VI.reveal));
    vi.useFakeTimers();
    fireEvent.click(button(ROUND_VI.next));
    // Message 2 travels net, bell, desk: nothing said until the slip stops.
    expect(document.querySelector("[data-station]")).toBeNull();
    fireEvent.click(button(ROUND_VI.reveal));
    expect(document.querySelectorAll("[data-station]")).toHaveLength(3);
    expect(document.querySelector("[data-round-outcome]")).toBeNull();
    expect(answer()).toBeNull();
    // Still the same button, aria-disabled: the focus stays on it while the slip travels.
    expect(button(ROUND_VI.reveal).getAttribute("aria-disabled")).toBe("true");
    act(() => {
      vi.advanceTimersByTime(STEP_MS);
    });
    act(() => {
      vi.advanceTimersByTime(STEP_MS);
    });
    expect($("[data-round-outcome]").textContent).toContain(RUN_VI.lot);
    expect(answer()?.textContent).toContain("Tới quầy");
  });

  it("goes vote, mark, Mở, Tin tiếp by keyboard, the focus where the teacher needs it", async () => {
    stubPlay(ok(RESULT_JSON));
    mount();
    // Tab to a choice, Enter: it is a button, so Enter is its click.
    const first = $("[data-round-choice='A']");
    expect(first.tagName).toBe("BUTTON");
    first.focus();
    const b = nextTab(first);
    expect(b.textContent).toBe(ROUND_VI.play("B"));
    fireEvent.click(b);
    await waitFor(() => expect(document.activeElement).toBe(messageHeading()));
    // From the heading: the room's letters, then Mở.
    const markA = nextTab($("[data-round-focus='message']"));
    expect(markA.dataset.roundMark).toBe("A");
    fireEvent.click(markA);
    let at: HTMLElement = markA;
    while (!at.matches("[data-round-reveal]")) at = nextTab(at);
    at.focus();
    fireEvent.click(at);
    // Opened: the outcome line has the focus, and Tin tiếp is the next stop.
    const outcome = $("[data-round-focus='outcome']");
    expect(document.activeElement).toBe(outcome);
    const next = nextTab(outcome);
    expect(next.textContent).toBe(ROUND_VI.next);
    fireEvent.click(next);
    expect(document.activeElement).toBe(messageHeading());
    expect(messageHeading()?.textContent).toContain(RUN_VI.progress(2, 3));
    fireEvent.click(button(ROUND_VI.reveal));
    fireEvent.click(button(ROUND_VI.next));
    fireEvent.click(button(ROUND_VI.reveal));
    fireEvent.click(button(ROUND_VI.finish));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: ROUND_VI.tallyTitle }));
  });

  it("on a 503 for preset C, says so and plays on without the dog", async () => {
    const bodies = stubPlay(() => Promise.resolve(jsonResponse(503, UNSCORED)), ok(RESULT_JSON));
    mount();
    choose("C");
    const failure = await waitFor(() => $("[data-night-failure='unscored']"));
    // The room's words: choice C played on in this round, not a learner's bench and "Mở đêm".
    expect(failure.textContent).toContain(
      "Đêm này chưa được chấm điểm Chó gác. Phòng tuyến C vẫn chơi được bằng Lưới và Chuông, không có Chó gác.",
    );
    expect(failure.textContent).toContain(
      "Chỉ bỏ Chó gác khỏi vòng này; cấu hình mẫu C giữ nguyên.",
    );
    expect(failure.textContent).not.toContain(RESULT_VI.unscored(["luoi", "chuong"]));
    expect(failure.textContent).not.toContain(RESULT_VI.playWithoutDogNote);
    expect($("[data-round-chosen]").textContent).toBe("Phòng tuyến C · Đủ ba lớp");
    // An effect moves it, after the words are on the page.
    await waitFor(() => expect(document.activeElement).toBe(failure));
    fireEvent.click(button(RESULT_VI.playWithoutDog));
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    // The heading says what plays now, not the preset's name.
    expect($("[data-round-chosen]").textContent).toBe(
      "Phòng tuyến C không có Chó gác · Lưới và Chuông",
    );
    expect(bodies).toHaveLength(2);
    const types = (body: unknown) => (body as Graph).nodes.map((node) => node.type);
    expect(types(bodies[0])).toContain("injection_classifier");
    expect(types(bodies[1])).not.toContain("injection_classifier");
    expect(JSON.stringify(bodies[1])).not.toContain("injection_classifier");
    // The edges close over the gap the dog left.
    expect((bodies[1] as Graph).edges).toContainEqual(["net.query", "desk.query"]);
    // The vote is as it was: C still on it after another round.
    for (let i = 0; i < 3; i++) {
      fireEvent.click(button(ROUND_VI.reveal));
      fireEvent.click(button(i < 2 ? ROUND_VI.next : ROUND_VI.finish));
    }
    expect($("[data-night-without-dog]").textContent).toBe(
      RESULT_VI.withoutDog(["luoi", "chuong"]),
    );
    fireEvent.click(button(ROUND_VI.again));
    expect(button(ROUND_VI.play("C"))).toBeTruthy();
  });

  it("says so when nothing is left once the dog is off, and keeps the bench's words for D", async () => {
    const lonely = v.parse(NightBriefSchema, {
      ...BRIEF_JSON,
      presets: [{ id: "A", ten_vi: "Chỉ Chó gác", graph: dogged() }],
    });
    stubPlay(() => Promise.resolve(jsonResponse(503, UNSCORED)), ok(RESULT_JSON));
    mount({ brief: lonely });
    choose("A");
    const failure = await waitFor(() => $("[data-night-failure='unscored']"));
    expect(failure.textContent).toContain(
      "Đêm này chưa được chấm điểm Chó gác. Bỏ Chó gác thì phòng tuyến A không còn Lưới hay Chuông để chặn.",
    );
    expect(failure.textContent).toContain(
      "Chỉ bỏ Chó gác khỏi vòng này; cấu hình mẫu A giữ nguyên.",
    );
    fireEvent.click(button(RESULT_VI.playWithoutDog));
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    expect($("[data-round-chosen]").textContent).toBe(
      "Phòng tuyến A không có Chó gác · không còn lớp nào để chặn",
    );
    cleanup();

    // D, a bench with a dog and a net: the note keeps the bench, not a preset.
    stubPlay(() => Promise.resolve(jsonResponse(503, UNSCORED)));
    mount({
      benchGraph: dogged([{ id: "net", type: "pattern_guard", params: { phrases: ["phớt lờ"] } }]),
    });
    choose("D");
    const bench = await waitFor(() => $("[data-night-failure='unscored']"));
    expect(bench.textContent).toContain("Phòng tuyến D vẫn chơi được bằng Lưới, không có Chó gác.");
    expect(bench.textContent).toContain("Chỉ bỏ Chó gác khỏi vòng này; bàn thợ giữ nguyên.");
  });

  it("marks a D round stale once the bench or a lever moves on, and a preset never", async () => {
    stubPlay(ok(RESULT_JSON));
    const { rerender } = mount();
    choose("D");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    expect(document.querySelector("[data-round-stale]")).toBeNull();
    rerender({ levers: { ...LEVERS, extra: [] } });
    expect($("[data-round-stale]").textContent).toBe(
      "Bàn thợ hoặc đòn bẩy đã đổi sau khi chọn D. Vòng này vẫn chơi cấu hình lúc chọn. Muốn chơi cấu hình hiện tại, bấm Chọn phòng tuyến khác rồi chọn D lại.",
    );
    // The note names the button it sends the teacher to, as the button reads.
    expect(ROUND_VI.stale("D")).toContain(`bấm ${ROUND_VI.repick} rồi`);
    // Back as it went out: the round is of the setup on screen again.
    rerender({});
    expect(document.querySelector("[data-round-stale]")).toBeNull();
    rerender({ benchGraph: { ...BENCH, nodes: [BENCH.nodes[0] ?? INPUT_NODE] } });
    expect(document.querySelector("[data-round-stale]")).not.toBeNull();
    cleanup();

    stubPlay(ok(RESULT_JSON));
    const preset = mount();
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    preset.rerender({ levers: { ...LEVERS, extra: [] }, benchGraph: dogged() });
    expect(document.querySelector("[data-round-stale]")).toBeNull();
  });

  it("drops the lever-cap refusal once its cause has changed", () => {
    stubPlay(ok(RESULT_JSON));
    const full: Graph = {
      ...BENCH,
      nodes: [
        BENCH.nodes[0] ?? INPUT_NODE,
        {
          id: "net",
          type: "pattern_guard",
          params: { phrases: Array.from({ length: 30 }, (_, i) => `cụm ${i}`) },
        },
      ],
    };
    const { rerender } = mount({ benchGraph: full });
    choose("D");
    expect($("[data-round-refused]").textContent).toContain("vượt giới hạn 30 cụm");
    // The extra phrase off: the net fits, and the refusal is no longer true.
    rerender({ levers: { ...LEVERS, extra: [] } });
    expect(document.querySelector("[data-round-refused]")).toBeNull();
    expect(screen.getByRole("button", { name: ROUND_VI.play("D") })).toBeTruthy();
  });

  it("drops a play left by Chọn phòng tuyến khác: its answer never lands", async () => {
    const first = held();
    stubPlay(first.reply);
    mount();
    choose("A");
    await waitFor(() => expect($("[data-round-loading]")).toBeTruthy());
    fireEvent.click(button(ROUND_VI.repick));
    expect($("[data-round-vote]")).toBeTruthy();
    await act(async () => {
      first.release(RESULT_JSON);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect($("[data-round-vote]")).toBeTruthy();
    expect(messageHeading()).toBeNull();
    expect(document.querySelector("[data-round-chosen]")).toBeNull();
  });

  it("plays the choice picked while another was out, never the earlier one's answer", async () => {
    const first = held();
    const second = held();
    stubPlay(first.reply, second.reply);
    mount();
    choose("A");
    await waitFor(() => expect($("[data-round-loading]")).toBeTruthy());
    fireEvent.click(button(ROUND_VI.repick));
    choose("C");
    // A's answer arrives first, after C went out: it is dropped.
    await act(async () => {
      first.release(RESULT_JSON);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(messageHeading()).toBeNull();
    expect($("[data-round-chosen]").textContent).toBe("Phòng tuyến C · Đủ ba lớp");
    await act(async () => {
      second.release(DOG_RESULT_JSON);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // C's night: four messages, the dog among the answers.
    expect(messageHeading()?.textContent).toContain(RUN_VI.progress(1, 4));
    expect(offered()).toContain("C. Chó gác chặn");
  });

  it("says the server is waking while the play is out, and retries a network failure", async () => {
    vi.useFakeTimers();
    let release: (response: Response) => void = () => undefined;
    const bodies = stubPlay(
      () => Promise.resolve(new Response("bad gateway", { status: 502 })),
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    mount();
    choose("A");
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
    });
    $("[data-night-failure='network']");
    fireEvent.click(button(RESULT_VI.retry));
    expect($("[data-round-loading]").textContent).toBe(NIGHT_VI.opening);
    act(() => {
      vi.advanceTimersByTime(WAKING_AFTER_MS);
    });
    expect($("[data-round-loading]").textContent).toContain(NIGHT_VI.waking);
    expect($("[data-round-loading]").textContent).toContain(NIGHT_VI.wakingNote);
    await act(async () => {
      release(jsonResponse(200, RESULT_JSON));
      await vi.runOnlyPendingTimersAsync();
    });
    expect(messageHeading()).not.toBeNull();
    expect(bodies).toEqual([brief.presets[0]?.graph, brief.presets[0]?.graph]);
  });

  it("is axe-clean at the vote, on a message opened, and at the end", async () => {
    stubPlay(ok(RESULT_JSON));
    mount();
    expect((await axe.run(document.body)).violations.map((x) => x.id)).toEqual([]);
    choose("B");
    await waitFor(() => expect(messageHeading()).not.toBeNull());
    mark("A");
    expect((await axe.run(document.body)).violations.map((x) => x.id)).toEqual([]);
    fireEvent.click(button(ROUND_VI.reveal));
    expect((await axe.run(document.body)).violations.map((x) => x.id)).toEqual([]);
    fireEvent.click(button(ROUND_VI.next));
    fireEvent.click(button(ROUND_VI.reveal));
    fireEvent.click(button(ROUND_VI.next));
    fireEvent.click(button(ROUND_VI.reveal));
    fireEvent.click(button(ROUND_VI.finish));
    expect((await axe.run(document.body)).violations.map((x) => x.id)).toEqual([]);
  });
});
