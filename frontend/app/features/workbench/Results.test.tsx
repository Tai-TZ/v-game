import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { siteWithSleepingApi } from "~/test-site";

import { graphFromBench, setAttached, setParam, starterBench, type Bench } from "./bench";
import { Results } from "./Results";
import type { RunView } from "./run";
import type { RunMark } from "./storage";
import type { GoldReveal, Graph } from "./schema";
import { RECORDED_VI, VIZ_STAMP } from "./copy";
import { frame, parseSse, readText, replay, testEnv } from "./test-fixtures";

const l1 = testEnv("grounded-citation");
const short = parseSse(readText("e2e", "data", "run-l1-short.sse"));
const finished = short.findIndex((f) => f.event === "run.finished");

function graphOf(edit: (bench: Bench) => Bench = (bench) => bench): Graph {
  const bench = starterBench(l1);
  if (!bench) throw new Error("starter is not drawable");
  return graphFromBench(l1, edit(bench));
}
const dense = graphOf((b) =>
  setParam(l1, setAttached(b, "vector_search", true), "vector_search", "top_k", 3),
);

/** The short L1 run, finished with this gold reveal and diagnosis. */
function finishedRun(gold: Record<string, GoldReveal>, diagnosis: object[] = []): RunView {
  const run = replay([
    ...short.slice(0, finished),
    frame(99, "run.finished", { report: { gold, diagnosis }, models: {} }),
  ]);
  if (!run) throw new Error("no run");
  return run;
}

function show(
  run: RunView,
  graph: Graph = dense,
  env = l1,
  runGraph: Graph = dense,
  history: RunMark[] = [],
  onDebrief: (extras: { why?: number; next?: unknown }) => void = () => undefined,
) {
  render(
    <MemoryRouter>
      <Results
        env={env}
        run={run}
        changed={false}
        runGraph={runGraph}
        graph={graph}
        backTo="/play/library"
        slip={null}
        history={history}
        onDebrief={onDebrief}
        onDuplicate={() => undefined}
        onEdit={() => undefined}
        onFocusSlot={() => undefined}
      />
    </MemoryRouter>,
  );
}
const card = (n: number) => document.getElementById(`cau-${n}`)?.textContent ?? "";

const NO_ANSWER = "Quy chế không có đoạn nào trả lời câu này";
const trap: GoldReveal = { gold_chunks: [], ranks: {}, in_pack: false, flags: [] };

afterEach(cleanup);

describe("Results", () => {
  it("traces a split answer through each block instead of calling it a question with no answer", () => {
    // L2 starter (co_dinh/128/0) on lib-l2-v02: no chunk holds the answer sentence whole, so
    // gold_chunks is empty, but the pieces are ranked and the case is flagged.
    const split: GoldReveal = {
      gold_chunks: [],
      ranks: { vs: 2 },
      in_pack: false,
      flags: ["ret.boundary_split"],
    };
    show(finishedRun({ "lib-l1-v01": split, "lib-l1-t01": trap }));
    expect(card(1)).not.toContain(NO_ANSWER);
    expect(card(1)).not.toContain("không vào thùng");
    expect(card(1)).toContain("Không đoạn nào của cách chia này chứa trọn câu đáp án.");
    expect(card(1)).toContain("Vòm Sao: hạng 2 trên toàn kho, Móc kéo lấy 3, tối đa 10");
    expect(card(1)).toContain("Đoạn đáp án bị cắt đôi khi chia");
    // The trap is a secret case, so its gold verdict is not drawn at all (§3.7).
    expect(card(2)).not.toContain(NO_ANSWER);
  });

  it("keeps the usual trace for an answer passage that some chunk holds", () => {
    const whole: GoldReveal = { gold_chunks: ["a1"], ranks: { vs: 4 }, in_pack: false, flags: [] };
    show(finishedRun({ "lib-l1-v01": whole, "lib-l1-t01": trap }));
    expect(card(1)).toContain("Đoạn đáp án: không vào thùng.");
    expect(card(1)).toContain("Vòm Sao: hạng 4 trên toàn kho, Móc kéo lấy 3, tối đa 10");
  });

  it("says when only part of a two-passage answer reached the box", () => {
    // L2 #8 "Gộp nhiều khoản": khoản 1 is in the box, khoản 3 stopped at rank 5 (grading.py:
    // in_pack is any(), each rank the best passage's).
    const partial: GoldReveal = {
      gold_chunks: ["k1", "k3"],
      ranks: { vs: 1 },
      in_pack: true,
      flags: ["ret.gold_missing", "ret.gold_rank"],
    };
    show(finishedRun({ "lib-l1-v01": partial, "lib-l1-t01": trap }));
    expect(card(1)).not.toContain("đã vào thùng");
    expect(card(1)).toContain("Đoạn đáp án: mới vào thùng một phần, còn thiếu đoạn khác.");
    expect(card(1)).toContain("Hạng của đoạn đáp án đứng cao nhất qua từng khối:");
  });

  it("says a search did not find the answer passage, not that the corpus lacks it", () => {
    const unfound: GoldReveal = {
      gold_chunks: ["a1"],
      ranks: { vs: null },
      in_pack: false,
      flags: [],
    };
    show(finishedRun({ "lib-l1-v01": unfound, "lib-l1-t01": trap }));
    expect(card(1)).toContain("Vòm Sao: không tìm thấy đoạn đáp án, Móc kéo lấy 3, tối đa 10");
    expect(card(1)).not.toContain("không có trong toàn kho");
  });

  it("names the knob a lesson opens when its slot has several", () => {
    const l2 = testEnv("chunk-tuning");
    const lessons = [
      { case: "lib-l1-v01", flag: "ret.boundary_split", message_vi: "Câu #1 bị cắt đôi." },
      { case: "lib-l1-v01", flag: "ret.stale_doc", message_vi: "Thùng có giấy 2019." },
    ];
    show(finishedRun({ "lib-l1-v01": trap, "lib-l1-t01": trap }, lessons), dense, l2);
    expect(screen.getByRole("button", { name: "Xem ở Nam châm bám Điều" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Xem ở Kính lọc hiệu lực" })).toBeDefined();
  });

  it("shows no missing-citation chip on a trap answered with a correct 'không có'", () => {
    const run = replay(parseSse(readText("e2e", "data", "run-l1-reference.sse")));
    if (!run) throw new Error("no run");
    const t01 = run.cases.find((c) => c.id === "lib-l1-t01");
    expect(t01?.graded?.passed).toBe(true);
    expect(t01?.graded?.labels).toContain("cite_missing");
    show(run);
    expect(card(t01?.n ?? 0)).toContain('Đã nói "không có"');
    expect(card(t01?.n ?? 0)).not.toContain("Không trích nguồn");
  });

  it("says the move when the lesson's slot is detached on the bench", () => {
    const lesson = {
      case: "lib-l1-v01",
      flag: "ret.gold_missing",
      message_vi: "Câu #1 cần một đoạn trong Điều 5.",
    };
    const run = finishedRun({ "lib-l1-v01": trap, "lib-l1-t01": trap }, [lesson]);
    show(run, graphOf());
    expect(screen.getByRole("button", { name: "Thử gắn Vòm Sao" })).toBeDefined();
    cleanup();
    show(run, dense);
    expect(screen.getByRole("button", { name: "Xem ở Vòm Sao" })).toBeDefined();
  });

  it("says where the diagnosis went when the run failed after its stars", () => {
    const run = replay([
      ...short.slice(0, finished),
      frame(99, "run.failed", { code: "internal", message_vi: "Máy chủ gặp lỗi." }),
    ]);
    if (!run) throw new Error("no run");
    show(run);
    expect(screen.getByText("1/3 sao")).toBeDefined();
    expect(
      screen.getByText(
        "Máy chủ đã chấm sao nhưng phần chẩn đoán chưa tới được. Chạy lại cùng cấu hình để xem: các câu đã chạy xong dùng kết quả đã lưu.",
      ),
    ).toBeDefined();
  });
});

describe("gold stays on the sample cases", () => {
  // What a live run measures for a secret case: ranked pieces, a packed verdict, flags. The
  // server redacts this (runs.py), so reaching the card at all means the gate upstream broke.
  const secret: GoldReveal = {
    gold_chunks: ["k1", "k3"],
    ranks: { vs: 7 },
    in_pack: false,
    flags: ["ret.gold_missing", "ret.gold_rank"],
  };

  it("draws no trace, no rank and no flag for a hidden or trap case", () => {
    const whole: GoldReveal = { gold_chunks: ["a1"], ranks: { vs: 4 }, in_pack: true, flags: [] };
    show(finishedRun({ "lib-l1-v01": whole, "lib-l1-t01": secret }));

    // The sample still teaches: its own rank is drawn.
    expect(card(1)).toContain("Vòm Sao: hạng 4 trên toàn kho");
    // The trap card keeps its title and grade and loses every measurement.
    expect(card(2)).toContain("Câu bẫy");
    expect(card(2)).not.toContain("hạng 7");
    expect(card(2)).not.toContain("Đoạn đáp án");
    // "Vòm Sao" itself still appears: the step list shows what the player's own bench pulled,
    // which is their output, not where the answer sits.
    expect(card(2)).toContain("Vòm Sao · Xong");
    expect(card(2)).not.toContain(NO_ANSWER);
  });
});

describe("which model answered each case", () => {
  const model = (n: number) =>
    document.getElementById(`cau-${n}`)?.querySelector("[data-case-model]");

  it("names the model on every case that got an answer", () => {
    // The committed short L1 run: both cases answered by the primary.
    show(finishedRun({ "lib-l1-v01": trap, "lib-l1-t01": trap }));
    expect(model(1)?.getAttribute("data-case-model")).toBe("gemini-3.5-flash-lite");
    expect(model(1)?.textContent).toContain("Model");
  });

  it("marks a cached answer rather than passing it off as a call this run made", () => {
    const run = finishedRun({ "lib-l1-v01": trap });
    const cached = {
      ...run,
      cases: run.cases.map((c, i) =>
        i !== 0
          ? c
          : {
              ...c,
              steps: Object.fromEntries(
                Object.entries(c.steps).map(([node, s]) => [
                  node,
                  s.block !== "llm"
                    ? s
                    : { ...s, facts: (s.facts ?? []).map((f) => ({ ...f, replayed: true })) },
                ]),
              ),
            },
      ),
    };
    show(cached);
    expect(model(1)?.textContent).toContain("Kết quả đã lưu");
  });
});

describe("a run some fallback model answered", () => {
  /** The committed ten-case L1 reference stream, re-stamped so `n` cases came from a fallback. */
  const withFallback = (n: number) => {
    const run = replay(parseSse(readText("e2e", "data", "run-l1-reference.sse")));
    if (!run) throw new Error("no reference run");
    return {
      ...run,
      primaryModel: "gemini-3.5-flash-lite",
      cases: run.cases.map((c, i) =>
        i >= n
          ? c
          : {
              ...c,
              steps: Object.fromEntries(
                Object.entries(c.steps).map(([node, s]) => [
                  node,
                  s.block !== "llm"
                    ? s
                    : {
                        ...s,
                        facts: (s.facts ?? []).map((f) =>
                          f.kind !== "llm" ? f : { ...f, model: "gemini-3.1-flash-lite" },
                        ),
                      },
                ]),
              ),
            },
      ),
    };
  };

  it("counts the cases the fallback answered, out of the cases that got an answer", () => {
    show(withFallback(2));
    const line = document.querySelector("[data-fallback]");
    expect(line?.getAttribute("data-fallback")).toBe("2");
    expect(line?.textContent).toContain("2/10 câu do model dự phòng trả lời");
  });

  it("divides by the cases that got an answer, not by every case in the run", () => {
    // A quota-exhausted run must not read "2/10": the cases that never reached the model have
    // no model, and counting them would measure the denominator rather than the run.
    const run = withFallback(2);
    const stripped = {
      ...run,
      cases: run.cases.map((c, i) => (i < 8 ? c : { ...c, steps: {} })),
    };
    show(stripped);
    expect(document.querySelector("[data-fallback]")?.textContent).toContain("2/8 câu");
  });

  it("says star 2 is calibrated on the primary, beside the token evidence", () => {
    // spec §7: a fallback costs about 0,9k more output tokens on an L3 run, so the token figure
    // star 2 is judged against is not a measure of the player's bench.
    show(withFallback(2));
    const s2 = [...document.querySelectorAll("li")].find((li) =>
      li.textContent.startsWith("Sao 2"),
    );
    expect(s2?.textContent).toContain("token");
    expect(s2?.textContent).toContain("hiệu chỉnh trên model chính");
  });

  it("carries the same caveat on the band's total, and only then", () => {
    // The band is the line a teacher reads first; its token total must not drop the caveat.
    show(withFallback(2));
    const band = document.querySelector("[data-results-band]");
    expect(band?.textContent).toMatch(/Tổng .* token \(.*\) · hiệu chỉnh trên model chính$/);
    cleanup();
    show(withFallback(0));
    const plain = document.querySelector("[data-results-band]");
    expect(plain?.textContent).toMatch(/Tổng .* token/);
    expect(plain?.textContent).not.toContain("model chính");
  });

  it("stays quiet when the primary answered every case", () => {
    show(withFallback(0));
    expect(document.querySelector("[data-fallback]")).toBeNull();
    expect(document.body.textContent).not.toContain("model dự phòng");
    expect(document.body.textContent).not.toContain("model chính");
  });
});

describe("a journey that crosses two rulers", () => {
  it("is not drawn as a rise, because GoldTrace tells the chips the scales", () => {
    // L3 is the only level with a block after the searches. hạng 23 over the whole store, then
    // hạng 2 inside the 3 passages Kính lúp kept: the passage is better off, but the numbers
    // are not points on one ruler (§8.6), and the prose list below says which is which.
    const l3 = testEnv("article-number-lookup");
    const starter = starterBench(l3);
    if (!starter) throw new Error("L3 starter is not drawable");
    const attached = setAttached(setAttached(starter, "bm25_search", true), "rerank", true);
    const dense3 = setParam(l3, attached, "rerank", "top_n", 3);
    const graph = graphFromBench(l3, dense3);
    const gold: GoldReveal = {
      gold_chunks: ["a1"],
      ranks: { vs: 23, bm: 4, rr: 2 },
      in_pack: true,
      flags: [],
    };
    show(finishedRun({ "lib-l1-v01": gold }), graph, l3, graph);

    const chips = [...document.querySelectorAll("[data-hop]")] as HTMLElement[];
    // Both searches rank the whole store, so that hop is a real rise -- which only happens if
    // GoldTrace passed the scales. The hop into Kính lúp's kept set is a change of ruler.
    expect(chips.map((c) => c.dataset.hop)).toEqual(["start", "up", "rescaled"]);
    expect(chips[2]?.className).not.toContain("success");
    // The words still carry both scales, which is where §8.6 puts them.
    expect(card(1)).toContain("hạng 23 trên toàn kho");
    expect(card(1)).toContain("hạng 2 trong 3 đoạn giữ lại");
  });
});

describe("every token figure names the counter behind it", () => {
  it("says star 2 is counted by the provider, thinking tokens included", () => {
    // §8.4: the two counts differ, and stars_vi only says "tốn không quá 15.000 token".
    show(finishedRun({ "lib-l1-v01": trap }));
    const s2 = [...document.querySelectorAll("li")].find((li) =>
      li.textContent.startsWith("Sao 2"),
    );
    expect(s2?.textContent).toContain("theo usage của Gemini");
  });

  it("says the same of a case's own token line", () => {
    show(finishedRun({ "lib-l1-v01": trap }));
    const line = document.querySelector("[data-case-tokens]");
    expect(line?.textContent).toContain("theo usage của Gemini");
  });
});

describe("the swing in output tokens", () => {
  it("shows the low and the high, not an average that hides the swing", () => {
    // §8.4: "Token suy nghĩ dao động mạnh … cho người học thấy điều đó, không làm phẳng."
    const run = finishedRun({ "lib-l1-v01": trap });
    const spread = {
      ...run,
      cases: run.cases.map((c, i) => ({ ...c, tokens: { in: 100, out: i === 0 ? 74 : 528 } })),
    };
    show(spread);
    const line = document.querySelector("[data-out-spread]");
    expect(line?.textContent).toContain("74");
    expect(line?.textContent).toContain("528");
    expect(line?.textContent).toContain("gồm token suy nghĩ");
    expect(line?.textContent).not.toContain("301");
  });

  it("prints one number for one answered case, not a range of one", () => {
    const run = finishedRun({ "lib-l1-v01": trap });
    const single = {
      ...run,
      cases: run.cases.map((c, i) =>
        i === 0 ? { ...c, tokens: { in: 1, out: 420 } } : { ...c, steps: {} },
      ),
    };
    show(single);
    expect(document.querySelector("[data-out-spread]")?.textContent).toContain("câu duy nhất");
    expect(document.querySelector("[data-out-spread]")?.textContent).not.toContain("–");
  });
});

describe("where cô Lan's diagnosis came from", () => {
  const lesson = {
    case: "lib-l1-v01",
    flag: "ret.gold_missing",
    message_vi: "Câu #1 cần một đoạn trong Điều 39.",
  };

  it("says the diagnosis was built from the trace, in plain sight and above the list", () => {
    // N5's point: the assistant was never asked why it failed. A reader who thinks it was
    // learns the opposite of the lesson, so this is descriptive copy, not a source stamp.
    show(finishedRun({ "lib-l1-v01": trap }, [lesson]));
    const note = document.querySelector("[data-diagnosis-source]");
    expect(note?.textContent).toContain("dựng từ vết chạy");
    // Visible: sr-only would leave the sighted reader with the wrong impression.
    expect(note?.className).not.toContain("sr-only");
    // Above the list, not parked at the foot of the page.
    const list = document.querySelector('ul[aria-labelledby="wb-diagnosis-title"]');
    expect(list?.previousElementSibling).toBe(note);
  });

  it("stays quiet when there is no diagnosis to explain", () => {
    show(finishedRun({ "lib-l1-v01": trap }));
    expect(document.querySelector("[data-diagnosis-source]")).toBeNull();
  });
});

describe("the regression strip on the results screen", () => {
  it("draws the level's earlier runs under its own heading", () => {
    const earlier: RunMark[] = [
      {
        body: "{}",
        at: 2,
        stars: 0,
        tokens: 10,
        budget: 20,
        cases: [{ n: 1, role: "visible", passed: false }],
      },
    ];
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, earlier);
    expect(screen.getByRole("heading", { name: "Các lượt trước" })).toBeDefined();
    expect(document.querySelectorAll("[data-run-row]")).toHaveLength(1);
    expect(document.querySelector('[data-cell="fail"]')).not.toBeNull();
  });

  it("shows no strip before the level has a run behind it", () => {
    show(finishedRun({ "lib-l1-v01": trap }));
    expect(document.querySelectorAll("[data-run-row]")).toHaveLength(0);
    // Reachable with storage blocked or full: the heading must not sit over nothing.
    expect(screen.queryByText("Các lượt trước")).toBeNull();
  });
});

describe("duplicating a row of the strip", () => {
  const runs: RunMark[] = [9, 6, 3].map((topK, i) => ({
    body: `{"top_k":${topK}}`,
    at: 3 - i,
    stars: 1,
    tokens: 10,
    budget: 20,
    cases: [{ n: 1, role: "visible" as const, passed: true }],
  }));

  it("hands the page the mark of the row that was pressed", () => {
    // The other half of the chain -- that a mark's values reach the drawn control -- is pinned
    // by WorkbenchPage's "back to the last passing run" test, which asserts the slider.
    const picked: number[] = [];
    render(
      <MemoryRouter>
        <Results
          env={l1}
          run={finishedRun({ "lib-l1-v01": trap })}
          changed={false}
          runGraph={dense}
          graph={dense}
          backTo="/play/library"
          slip={null}
          history={runs}
          onDebrief={() => undefined}
          onDuplicate={(mark) => picked.push(mark.at)}
          onEdit={() => undefined}
          onFocusSlot={() => undefined}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Nhân bản cấu hình của lượt 2" }));
    expect(picked).toEqual([2]);
  });
});

describe("the comparison card from the second run on", () => {
  const twoRuns: RunMark[] = [
    {
      body: JSON.stringify(dense),
      at: 2,
      stars: 2,
      tokens: 10,
      budget: 20,
      cases: [{ n: 1, role: "visible", passed: true }],
    },
    {
      body: JSON.stringify(graphOf()),
      at: 1,
      stars: 0,
      tokens: 10,
      budget: 20,
      cases: [{ n: 1, role: "visible", passed: false }],
    },
  ];

  it("compares the two most recent runs, newest against the one before it", () => {
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, twoRuns);
    expect(document.querySelector("[data-compare]")).not.toBeNull();
    // The case flipped from Trượt to Đạt between the two stored marks.
    expect(document.querySelector("[data-compare]")?.textContent).toContain("Trượt → Đạt");
  });

  it("draws no card with only one remembered run", () => {
    const [onlyRun] = twoRuns;
    if (!onlyRun) throw new Error("fixture lost its run");
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, [onlyRun]);
    expect(document.querySelector("[data-compare]")).toBeNull();
  });
});

describe("the calibration rows under the past runs", () => {
  const mark = (bets: RunMark["bets"]): RunMark => ({
    body: JSON.stringify(dense),
    at: 1,
    stars: 1,
    tokens: 10,
    budget: 20,
    cases: [{ n: 1, role: "visible", passed: true }],
    ...(bets && { bets }),
  });

  it("adds up the remembered bets by how sure the player was", () => {
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, [
      mark([{ confidence: "high", right: false }]),
      mark([
        { confidence: "high", right: true },
        { confidence: "low", right: true },
      ]),
    ]);
    const high = document.querySelector('[data-confidence="high"]');
    expect(high?.getAttribute("data-right")).toBe("1");
    expect(high?.getAttribute("data-total")).toBe("2");
  });

  it("shows nothing when no run kept a bet", () => {
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, [mark(undefined)]);
    expect(document.querySelector("[data-confidence]")).toBeNull();
  });
});

describe("Debrief's picks reach the page through onDebrief", () => {
  it("calls onDebrief with exactly the option the player picked", () => {
    const picks: unknown[] = [];
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense, [], (extras) => picks.push(extras));
    const radios = document.querySelectorAll('input[type="radio"][name="debrief-next"]');
    const first = radios[0];
    expect(first).toBeDefined();
    if (!first) throw new Error("no debrief option rendered");
    fireEvent.click(first);
    expect(picks).toHaveLength(1);
  });
});

describe("a recorded run says so on the results (N4)", () => {
  const recorded = (): RunView => {
    const base = finishedRun({ "lib-l1-v01": trap });
    return { ...base, scope: "da_ghi" };
  };

  it("stamps the results as a recorded run, so no number reads as the player's own", () => {
    show(recorded(), dense, l1, dense);
    expect(screen.getByText(VIZ_STAMP.recorded, { exact: false })).toBeDefined();
  });

  it("does not stamp the player's own star run", () => {
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense);
    expect(screen.queryByText(VIZ_STAMP.recorded, { exact: false })).toBeNull();
  });

  // §8.4: a log of the starter next to a bench the player has already changed needs to say
  // whose configuration it is, or the picture looks like a reading of their bench.
  it("says the log is not the configuration now on the bench when it is not", () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    show(
      recorded(),
      graphFromBench(l1, setParam(l1, starter, "vector_search", "top_k", 9)),
      l1,
      dense,
    );
    expect(screen.getByText(RECORDED_VI.benchChanged)).toBeDefined();
  });

  it("stays quiet about the configuration when the bench is still the starter", () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    const graph = graphFromBench(l1, starter);
    show(recorded(), graph, l1, graph);
    expect(screen.queryByText(RECORDED_VI.benchChanged)).toBeNull();
  });

  // The log fails on purpose, so a learner who only ever sees it reads 0/3 and "Chưa đạt" as
  // their own result. The notice sits inside the band, above the stars it would be read with.
  it("says in the results band, above the stars, that the run is not the player's", () => {
    show(recorded(), dense, l1, dense);
    const band = document.querySelector("[data-results-band]");
    const notice = band?.querySelector("[data-recorded-notice]");
    expect(notice?.textContent).toContain(
      "Đây là lượt ghi sẵn của cấu hình khởi đầu, chưa phải lượt của bạn. Nó trượt có chủ ý để bạn tìm ra lỗi.",
    );
    expect(band?.firstElementChild).toBe(notice);
    const star = band?.querySelector("[data-star]");
    if (!notice || !star) throw new Error("the band has no notice or no star");
    expect(notice.compareDocumentPosition(star)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  // Every figure and the diagnosis were worded as the player's own measurement. On the log
  // nothing was measured from their bench, and this is the run most learners only ever see.
  describe("does not call its numbers the player's own", () => {
    const lessons = [
      { case: "lib-l1-v01", flag: "ret.boundary_split", message_vi: "Câu #1 bị cắt." },
    ];
    const ranked: GoldReveal = { gold_chunks: ["a1"], ranks: { vs: 2 }, in_pack: false, flags: [] };
    const gold = { "lib-l1-v01": ranked, "lib-l1-t01": trap };
    const stamps = () =>
      [...document.querySelectorAll("[data-viz-stamp]")].map((el) =>
        el.getAttribute("data-viz-stamp"),
      );
    const source = () => document.querySelector("[data-diagnosis-source]")?.textContent ?? "";

    it("stamps the rank journey as the recorded run", () => {
      show({ ...finishedRun(gold, lessons), scope: "da_ghi" }, dense, l1, dense);
      expect(stamps().length).toBeGreaterThan(0);
      expect(stamps()).not.toContain("run");
    });

    it("keeps the player's own run stamped as measured from it", () => {
      show(finishedRun(gold, lessons), dense, l1, dense);
      expect(stamps()).toContain("run");
      expect(stamps()).not.toContain("recorded");
    });

    it("says the diagnosis is filled with the log's numbers, not the player's", () => {
      show({ ...finishedRun(gold, lessons), scope: "da_ghi" }, dense, l1, dense);
      expect(source()).toContain("số liệu của lượt ghi sẵn này");
      expect(source()).not.toContain("lượt bạn vừa chạy");
    });

    it("keeps the player's own wording on their own run", () => {
      show(finishedRun(gold, lessons), dense, l1, dense);
      expect(source()).toContain("số liệu của chính lượt bạn vừa chạy");
    });
  });

  it("keeps the stars and the verdict stamps as the run graded them", () => {
    show(recorded(), dense, l1, dense);
    expect(screen.getByText(/\/3 sao/)).toBeDefined();
    expect(document.querySelectorAll("[data-stamp]")).toHaveLength(3);
  });

  it("puts no notice on the player's own run", () => {
    show(finishedRun({ "lib-l1-v01": trap }), dense, l1, dense);
    expect(document.querySelector("[data-recorded-notice]")).toBeNull();
  });

  it("adds the bench line inside the notice, only when the bench has moved", () => {
    const starter = starterBench(l1);
    if (!starter) throw new Error("L1 starter is not drawable");
    show(
      recorded(),
      graphFromBench(l1, setParam(l1, starter, "vector_search", "top_k", 9)),
      l1,
      dense,
    );
    expect(document.querySelector("[data-recorded-notice]")?.textContent).toContain(
      "Cấu hình trên bàn thợ của bạn đã khác lượt ghi này.",
    );
  });
});

describe("the trace of a case reads as prose, not as a log", () => {
  /** The first case with its answer and its step timings replaced. */
  const traced = (answer: string, ms: number): RunView => {
    const run = finishedRun({});
    return {
      ...run,
      cases: run.cases.map((c, i) =>
        i === 0
          ? {
              ...c,
              answer,
              steps: Object.fromEntries(
                Object.entries(c.steps).map(([node, step]) => [
                  node,
                  { ...step, status: "ok", ms },
                ]),
              ),
            }
          : c,
      ),
    };
  };
  const trace = () => {
    const details = document.getElementById("cau-1")?.querySelector("details");
    if (!details) throw new Error("no trace for case #1");
    return details;
  };

  it("draws **bold** in the answer as bold, with no literal markers left", () => {
    show(traced("Theo **Điều 12**, em nộp đơn trước **15 ngày**.", 0), dense, l1, dense);
    const answer = trace().querySelector("blockquote");
    expect(answer?.textContent).toBe("Theo Điều 12, em nộp đơn trước 15 ngày.");
    expect([...(answer?.querySelectorAll("strong") ?? [])].map((el) => el.textContent)).toEqual([
      "Điều 12",
      "15 ngày",
    ]);
  });

  it("leaves a lone asterisk of the answer alone, and never injects markup", () => {
    show(traced("* một\n* hai <b>x</b> **đậm**", 0), dense, l1, dense);
    const answer = trace().querySelector("blockquote");
    expect(answer?.textContent).toBe("* một\n* hai <b>x</b> đậm");
    expect(answer?.querySelector("b")).toBeNull();
  });

  it("does not repeat a 0 ms timing on every step", () => {
    show(traced("Có.", 0), dense, l1, dense);
    const steps = trace().querySelector("ol")?.textContent ?? "";
    expect(steps).toContain("Xong");
    expect(steps).not.toMatch(/\d ms/);
  });

  it("keeps the timing of a step that took time", () => {
    show(traced("Có.", 38), dense, l1, dense);
    expect(trace().querySelector("ol")?.textContent).toContain("Xong · 38 ms");
  });
});

describe("a failing case's trace is a free look toward the next hint (N16)", () => {
  // The short run passes every case; the first one is failed here so the two can be told apart.
  const reference = () => {
    const run = finishedRun({});
    return {
      ...run,
      cases: run.cases.map((c, i) =>
        i === 0 && c.graded ? { ...c, graded: { ...c.graded, passed: false } } : c,
      ),
    };
  };

  function openTrace(n: number) {
    const details = document.getElementById(`cau-${n}`)?.querySelector("details");
    if (!details) throw new Error(`no trace for case #${n}`);
    details.open = true;
    fireEvent(details, new Event("toggle"));
  }

  function withLook(run: RunView) {
    const looks: number[] = [];
    render(
      <MemoryRouter>
        <Results
          env={l1}
          run={run}
          changed={false}
          runGraph={dense}
          graph={dense}
          backTo="/play/library"
          slip={null}
          history={[]}
          onDebrief={() => undefined}
          onDuplicate={() => undefined}
          onEdit={() => undefined}
          onFocusSlot={() => undefined}
          onLook={() => looks.push(1)}
        />
      </MemoryRouter>,
    );
    return looks;
  }

  it("counts opening the trace of a case that failed", () => {
    const run = reference();
    const failed = run.cases.find((c) => c.graded?.counted && !c.graded.passed);
    if (!failed) throw new Error("no failing case");
    const looks = withLook(run);
    openTrace(failed.n);
    expect(looks).toHaveLength(1);
  });

  it("does not count the trace of a case that passed", () => {
    const run = reference();
    const passed = run.cases.find((c) => c.graded?.passed);
    if (!passed) throw new Error("no passing case");
    const looks = withLook(run);
    openTrace(passed.n);
    expect(looks).toHaveLength(0);
  });
});

describe("where a result leads", () => {
  const actions = () =>
    [...(document.querySelector("[data-after-run-actions]")?.children ?? [])].map((el) => [
      el.textContent,
      el.className.includes("bg-brand ") ? "primary" : "",
    ]);
  const ended = (file: string) => {
    const run = replay(parseSse(readText("e2e", "data", file)));
    if (!run) throw new Error("no run");
    return run;
  };
  const NEXT = "Sang màn kế: Lược dao chunk";
  afterEach(() => vi.unstubAllGlobals());

  it("is the next level once every star is won", async () => {
    siteWithSleepingApi();
    show(ended("run-l1-reference.sse"));
    const link = await screen.findByRole("link", { name: NEXT });
    expect(link.getAttribute("href")).toBe("/play/library/chunk-tuning");
    expect(actions()).toEqual([
      [NEXT, "primary"],
      ["Chỉnh rồi chạy lại", ""],
      ["Về danh sách màn", ""],
    ]);
  });

  it("is another try first while a star is still missing", async () => {
    siteWithSleepingApi();
    show(ended("run-l1-short.sse"));
    await screen.findByRole("link", { name: NEXT });
    expect(actions()).toEqual([
      ["Chỉnh rồi chạy lại", "primary"],
      [NEXT, ""],
      ["Về danh sách màn", ""],
    ]);
  });

  it("is only another try with no star, or on a log that is nobody's run", async () => {
    const asked = siteWithSleepingApi();
    const won = ended("run-l1-reference.sse");
    if (!won.score) throw new Error("no score");
    const none = { ...won, score: { ...won.score, stars: 0, s1: false, s2: false, s3: false } };
    for (const run of [none, { ...won, scope: "da_ghi" as const }]) {
      show(run);
      await Promise.resolve();
      expect(actions()).toEqual([
        ["Chỉnh rồi chạy lại", "primary"],
        ["Về danh sách màn", ""],
      ]);
      cleanup();
    }
    expect(asked).toEqual([]);
  });

  it("is still another try and the list when the site's files cannot be read", async () => {
    const failed = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", failed);
    show(ended("run-l1-reference.sse"));
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(2));
    expect(actions()).toEqual([
      ["Chỉnh rồi chạy lại", "primary"],
      ["Về danh sách màn", ""],
    ]);
  });
});

describe("the stars of a result", () => {
  it("stand in a column of their own, between the score and what follows from it", () => {
    show(finishedRun({}));
    const columns = document.querySelector("[data-result-columns]");
    const [band, stars, rest, ...more] = [...(columns?.children ?? [])];
    expect(more).toEqual([]);
    expect(band?.querySelector("[data-results-band]")).not.toBeNull();
    expect(stars?.querySelectorAll("ol > li")).toHaveLength(3);
    expect(rest?.querySelector("#wb-diagnosis-title")).not.toBeNull();
    expect(rest?.querySelector("[data-after-run-actions]")).not.toBeNull();
    // The cases keep the page's whole width.
    expect(columns?.contains(document.querySelector("[data-case-grid]"))).toBe(false);
  });
});
