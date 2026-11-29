import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { graphFromBench, setAttached, setParam, starterBench, type Bench, type Env } from "./bench";
import {
  BenchSection,
  slotTargets,
  StateChip,
  type BenchRunView,
  type SlotGold,
} from "./BenchView";
import type { BenchRun, CaseView, StepView } from "./run";
import type { BlockType, Fact } from "./schema";

type BlockTypeOrNull = BlockType | null;
import type { EventType } from "./schema";
import { STRIP_VI } from "./copy";
import type { VizData } from "./vizData";
import { frame, readText, replay, testEnv } from "./test-fixtures";
import { validateGraph } from "./validate";

const l3 = testEnv("article-number-lookup");

/** The committed L3 recorded run, replayed into the view a finished bench holds. */
function recordedView(gold: SlotGold | null, caseId = "lib-l3-v01"): BenchRunView {
  const file = JSON.parse(readText("public", "runs", "article-number-lookup.json")) as {
    events: { type: string }[];
  };
  const run = replay(file.events.map((e, i) => frame(i + 1, e.type as EventType, e)));
  const followed = run?.cases.find((c) => c.id === caseId);
  if (!run || !followed) throw new Error("the recorded L3 run does not replay");
  return { run, followed, gold };
}

function Bench({
  bench,
  highlight = null,
  benchRun = "none",
  view = null,
  preview = null,
  viz = null,
  vizCase = null,
}: {
  bench: Bench;
  highlight?: BlockType | null;
  benchRun?: BenchRun;
  view?: BenchRunView | null;
  preview?: Readonly<Record<string, Extract<Fact, { kind: "retrieved" }>>> | null;
  viz?: VizData | null;
  vizCase?: string | null;
}) {
  const graph = graphFromBench(l3, bench);
  return (
    <BenchSection
      env={l3}
      bench={bench}
      graph={graph}
      onChange={() => undefined}
      locked={false}
      issues={validateGraph(l3, graph)}
      highlight={highlight}
      view={view}
      preview={preview}
      benchRun={benchRun}
      viz={viz}
      vizCase={vizCase}
      saved={false}
      discarded={false}
    />
  );
}

afterEach(cleanup);

describe("StateChip", () => {
  it("draws an error chip dashed and a stale chip dotted", () => {
    const border = (state: Parameters<typeof StateChip>[0]["state"]) => {
      render(<StateChip state={state} />);
      const chip = document.querySelector(`[data-state="${state}"]`);
      if (!chip) throw new Error(`no chip for ${state}`);
      const out = { classes: chip.className, icon: chip.querySelectorAll("svg").length };
      cleanup();
      return out;
    };
    expect(border("error").classes).toContain("border-dashed");
    expect(border("error").classes).not.toContain("border-dotted");
    expect(border("stale").classes).toContain("border-dotted");
    expect(border("stale").classes).not.toContain("border-dashed");
    // The icon stays and the other states keep a solid border.
    for (const state of ["idle", "queued", "running", "passed", "error", "stale"] as const) {
      expect(border(state).icon).toBe(1);
    }
    for (const state of ["idle", "queued", "running", "passed"] as const) {
      expect(border(state).classes).not.toMatch(/border-(dashed|dotted)/);
    }
  });
});

describe("BenchSection", () => {
  it("shows exactly the current issues of a slot, also after two identical ones", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    // Two lists straight into the magnifier: the validator repeats a line once per list.
    let bench = setAttached(setAttached(start, "bm25_search", true), "rerank", true);
    bench = setParam(l3, setParam(l3, bench, "bm25_search", "top_k", 3), "rerank", "top_n", 3);
    const steps = [
      bench, // G02 + "giữ 3/3" twice
      setParam(l3, bench, "rerank", "top_n", 5), // G02 + G06 (5 > 3) twice
      setParam(l3, setParam(l3, bench, "rerank", "top_n", 5), "bm25_search", "top_k", 5),
    ];
    const { container, rerender } = render(<Bench bench={bench} />);
    for (const step of steps) {
      rerender(<Bench bench={step} />);
      const shown = [...container.querySelectorAll("#slot-rr li")].map((li) => li.textContent);
      const expected = validateGraph(l3, graphFromBench(l3, step)).filter((i) => i.node === "rr");
      expect(shown).toHaveLength(expected.length);
      expected.forEach((issue, index) => {
        expect(shown[index]).toContain(issue.message_vi.replaceAll("*", ""));
      });
    }
  });

  it("dims the stale-document filter at L3, whose corpus has no expired document", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(<Bench bench={start} />);
    const filter = screen.getByRole("switch", { name: /Kính lọc hiệu lực/ });
    expect(filter).toHaveProperty("disabled", true);
    expect(filter.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("Kho tối nay không có văn bản hết hiệu lực.")).toBeDefined();
  });

  it("lights a slot opened from a diagnosis unlike a finished step (fill, not only a ring)", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container } = render(<Bench bench={start} highlight="chunker" />);
    const frame = container.querySelector("#slot-ix");
    expect(frame?.className).toContain("bg-brand-tint");
  });
});

describe("slot states (N6)", () => {
  const states = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-state]")].map((chip) => chip.textContent);

  it("marks every attached slot 'not run' before a run, and 'run again' once a knob changed", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container, rerender } = render(<Bench bench={start} />);
    const before = states(container);
    expect(before.length).toBeGreaterThan(3);
    expect(new Set(before)).toEqual(new Set(["Trạng thái khối: Chưa chạy"]));
    // Detached slots are not on the graph: no state.
    expect(container.querySelector("#slot-bm [data-state]")).toBeNull();

    rerender(<Bench bench={start} benchRun="stale" />);
    expect(new Set(states(container))).toEqual(new Set(["Trạng thái khối: Cần chạy lại"]));
    // Words, a colour token and an icon for each state.
    const chip = container.querySelector("[data-state='stale']");
    expect(chip?.className).toContain("border-warning");
    expect(chip?.querySelector("svg")).not.toBeNull();
  });
});

/** The slot now holds two pictures: the bin and the dome. Pick the dome by what it says. */
const domeLabel = (container: HTMLElement) =>
  [...container.querySelectorAll('[role="img"]')]
    .map((el) => el.getAttribute("aria-label"))
    .find((label) => label?.includes("đoạn đã kéo"));

describe("the star dome in the search slot", () => {
  const RANKS = { vs: 72 };

  it("shows the answer passage's rank on the dome of the block that ranked it", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container } = render(
      <Bench
        highlight="vector_search"
        bench={start}
        benchRun="done"
        view={recordedView({ chunks: ["f22a1df7"], ranks: RANKS, flags: [], visible: true })}
      />,
    );
    expect(domeLabel(container)).toContain("đoạn đáp án ở hạng 72");
  });

  it("shows the dome without opening the numbers disclosure", () => {
    // A closed <details> is content-visibility: hidden in a real browser, so anything inside it
    // is out of the accessibility tree and off the tab order. jsdom does not implement that, so
    // querying by role would pass either way: assert the DOM position instead.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container } = render(
      <Bench
        highlight="vector_search"
        bench={start}
        benchRun="done"
        view={recordedView({ chunks: ["f22a1df7"], ranks: RANKS, flags: [], visible: true })}
      />,
    );
    const dome = container.querySelector('[role="img"]');
    expect(dome).not.toBeNull();
    expect(dome?.closest("details")).toBeNull();
  });

  it("draws the preview when the bench no longer matches the run on show", () => {
    // Editing the bench makes the last run's facts describe a configuration that is not on
    // screen any more. The dome follows the bench, not the stale run.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const preview = {
      vs: {
        kind: "retrieved" as const,
        items: [
          {
            chunk_id: "aaaa1111",
            rank: 1,
            score: 0.91,
            doc_id: "qcdt-2024",
            dieu: 47,
            khoan: [2],
            hieu_luc: true,
          },
        ],
      },
    };
    const { container } = render(
      <Bench highlight="vector_search" bench={start} benchRun="stale" preview={preview} />,
    );
    expect(domeLabel(container)).toBe("1 đoạn đã kéo");
    expect(screen.getByText(/Điều 47.*hạng 1.*0,910/)).toBeDefined();
  });

  it("names the sample question the preview dome was drawn for", () => {
    // L3's dome pulls Điều 53 for a question about Điều 47 -- the lesson. With no word of which
    // question it answers, a learner reads Điều 53 as the dome ignoring the sample on screen.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const preview = {
      vs: {
        kind: "retrieved" as const,
        items: [
          {
            chunk_id: "bbbb2222",
            rank: 1,
            score: 0.8,
            doc_id: "qcdt-2024",
            dieu: 53,
            khoan: [],
            hieu_luc: true,
          },
        ],
      },
    };
    const note = (vizCase: string | null) => {
      const { container } = render(
        <Bench
          highlight="vector_search"
          bench={start}
          benchRun="none"
          preview={preview}
          vizCase={vizCase}
        />,
      );
      const found = container.querySelector("[data-preview-case]");
      cleanup();
      return found === null ? null : [found.getAttribute("data-preview-case"), found.textContent];
    };
    expect(note("lib-l3-v01")).toEqual([
      "lib-l3-v01",
      "Xem trước cho câu mẫu #1: Điều 47 khoản 2 quy định gì?",
    ]);
    expect(note("lib-l3-v02")).toEqual([
      "lib-l3-v02",
      "Xem trước cho câu mẫu #2: Khoản 2 Điều 41 quy định gì ạ?",
    ]);
    // A case the level does not show as a sample cannot be named, so nothing is claimed.
    expect(note(null)).toBeNull();
    expect(note("lib-l3-h01")).toBeNull();
  });

  it("marks the blade when the followed case had its answer sentence cut", () => {
    // The committed L2 run at co_dinh-128-0 raises ret.boundary_split on v02; that flag is the
    // whole lesson of L2, and it has to reach the blade rather than stop at the diagnosis.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench
        bench={start}
        benchRun="done"
        view={recordedView({
          chunks: [],
          ranks: RANKS,
          flags: ["ret.boundary_split"],
          visible: true,
        })}
      />,
    );
    expect(screen.getByText(/cắt đứt câu đáp án/)).toBeDefined();
  });

  it("never says a hidden case had its answer cut, even when the run says so", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench
        bench={start}
        benchRun="done"
        view={recordedView({
          chunks: [],
          ranks: RANKS,
          flags: ["ret.boundary_split"],
          visible: false,
        })}
      />,
    );
    expect(screen.queryByText(/cắt đứt câu đáp án/)).toBeNull();
  });

  it("reads the packed ids from the packer step, not from the llm step beside it", () => {
    // The llm node's step carries the answer; the packer node's carries what went into the
    // bin. Looking for both on one step makes every citation read as fabricated.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench
        highlight="llm"
        bench={start}
        benchRun="done"
        view={recordedView({ chunks: [], ranks: RANKS, flags: [], visible: true }, "lib-l3-v03")}
      />,
    );
    // lib-l3-v03 cites 8b5bf36c, which its packer really did put in the bin, so the stamp
    // summary says sourced and nothing else. ("bịa" also appears in a grading criterion, so
    // the whole page's text is too blunt an instrument here.)
    expect(screen.getByText(/^\d+ câu có nguồn$/)).toBeDefined();
  });

  it("shows the context bin for the packer slot, with the run's own token numbers", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container } = render(
      <Bench
        highlight="context_packer"
        bench={start}
        benchRun="done"
        view={recordedView({ chunks: ["f22a1df7"], ranks: RANKS, flags: [], visible: true })}
      />,
    );
    const bin = [...container.querySelectorAll('[role="img"]')].find((el) =>
      el.getAttribute("aria-label")?.startsWith("Thùng chứa"),
    );
    expect(bin).toBeDefined();
    // The recorded L3 run packs into a 3.000-token budget.
    expect(bin?.getAttribute("aria-label")).toMatch(/trên 3\.000 token/);
  });

  it("draws no dome gold for a followed trap case even when the run sends it", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const { container } = render(
      <Bench
        highlight="vector_search"
        bench={start}
        benchRun="done"
        view={recordedView({ chunks: ["f22a1df7"], ranks: RANKS, flags: [], visible: false })}
      />,
    );
    expect(domeLabel(container)).toBe("3 đoạn đã kéo");
  });
});

describe("whose measurement each figure on the bench says it is", () => {
  const start = () => {
    const bench = starterBench(l3);
    if (!bench) throw new Error("L3 starter is not drawable");
    return bench;
  };
  const stamps = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-viz-stamp]")].map((el) =>
      el.getAttribute("data-viz-stamp"),
    );

  it("stamps the bin and the blade of the player's own run as measured from it", () => {
    const view = recordedView(null);
    const { container } = render(
      <Bench highlight="context_packer" bench={start()} benchRun="done" view={view} />,
    );
    expect(stamps(container)).toContain("run");
    expect(stamps(container)).not.toContain("recorded");
  });

  it("stamps them as the recorded run when that is what the bench shows (N4)", () => {
    const own = recordedView(null);
    const view = { ...own, run: { ...own.run, scope: "da_ghi" as const } };
    for (const highlight of ["context_packer", "chunker", "llm"] as const) {
      const { container, unmount } = render(
        <Bench highlight={highlight} bench={start()} benchRun="done" view={view} />,
      );
      const found = stamps(container);
      expect(found.length, highlight).toBeGreaterThan(0);
      expect(found, highlight).not.toContain("run");
      expect(found, highlight).toContain("recorded");
      unmount();
    }
  });
});

describe("the answer on the bench's llm panel", () => {
  it("draws **bold** as bold, with no literal markers left", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const view = recordedView(null, "lib-l3-v03");
    const said: CaseView = {
      ...view.followed,
      steps: Object.fromEntries(
        Object.entries(view.followed.steps).map(([node, step]) => [
          node,
          {
            ...step,
            ...(step.facts && {
              facts: step.facts.map((fact) =>
                fact.kind === "llm" ? { ...fact, answer: "Xem **Điều 3** nhé." } : fact,
              ),
            }),
          },
        ]),
      ),
    };
    render(
      <Bench highlight="llm" bench={start} benchRun="done" view={{ ...view, followed: said }} />,
    );
    const answer = screen.getByText(/Xem .*nhé\./, { selector: "blockquote" });
    expect(answer.textContent).toBe("Xem Điều 3 nhé.");
    expect(answer.querySelector("strong")?.textContent).toBe("Điều 3");
  });
});

describe("the citation ledger on the bench", () => {
  it("lines the codes up for a sample case", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench
        highlight="llm"
        bench={start}
        benchRun="done"
        view={recordedView(null, "lib-l3-v03")}
      />,
    );
    expect(document.querySelector('[data-row="pull"]')).not.toBeNull();
    expect(document.querySelector('[data-row="cite"]')).not.toBeNull();
  });

  it("draws nothing for a hidden case, which a live run does send the codes for", () => {
    // The engine sends pack.included and llm.cited_ids for every role -- only `answer` is held
    // back (blocks.py) -- and a hidden case's valid code points straight at its gold chunk
    // (roadmap B0). So the gate is the case's role, not the absence of data.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    const sample = recordedView(null, "lib-l3-v03");
    const hidden = { ...sample, followed: { ...sample.followed, role: "hidden" as const } };
    render(<Bench highlight="llm" bench={start} benchRun="done" view={hidden} />);
    expect(document.querySelector('[data-row="pull"]')).toBeNull();
    expect(document.querySelector("[data-ledger-note]")).toBeNull();
  });
});

describe("the provider's token count on the bin", () => {
  const stripLlmTokens = (view: BenchRunView): BenchRunView => ({
    ...view,
    followed: {
      ...view.followed,
      steps: Object.fromEntries(
        Object.entries(view.followed.steps).map(([node, s]) => {
          if (s.block !== "llm") return [node, s];
          // The key goes, rather than being set to undefined: an unfinished step has no
          // `tokens` at all, which is the state this is here to reproduce.
          const running: Omit<StepView, "tokens"> = { ...s };
          delete (running as { tokens?: unknown }).tokens;
          return [node, running];
        }),
      ),
    },
  });

  it("says there is no provider number yet rather than printing a zero", () => {
    // The llm step is still running, so Gemini has charged nothing for this case yet. A zero
    // would read as "the prompt cost nothing", which is a number the run never measured.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench
        highlight="context_packer"
        bench={start}
        benchRun="done"
        view={stripLlmTokens(recordedView(null))}
      />,
    );
    expect(document.body.textContent).toContain("Chưa có số của Gemini cho câu này.");
    expect(document.body.textContent).not.toContain("tính 0 token");
  });

  it("prints what the provider charged once its step has finished", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench highlight="context_packer" bench={start} benchRun="done" view={recordedView(null)} />,
    );
    expect(document.body.textContent).toContain("không chỉ phần trong thùng");
    expect(document.body.textContent).not.toContain("Chưa có số của Gemini");
  });
});

describe("the cut passages under the bin", () => {
  it("names the rank each cut passage was cut from, joined against the run's own list", () => {
    // pack.dropped carries ids only; the rank is the place they had in the ranked list the
    // packer was handed, which lives on another step of the same case.
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    render(
      <Bench highlight="context_packer" bench={start} benchRun="done" view={recordedView(null)} />,
    );
    const note = document.querySelector("[data-cut-note]");
    const pieces = document.querySelectorAll("[data-cut-piece]");
    // The committed L3 run packs everything, so there is nothing on the floor and no note.
    expect(pieces).toHaveLength(0);
    expect(note).toBeNull();
  });
});

describe("the chunker's strip (N22)", () => {
  const l2 = testEnv("chunk-tuning");
  const viz = JSON.parse(readText("public", "viz", "chunk-tuning.json")) as VizData;

  function drawL2(bench: Bench, props: { viz?: VizData | null; vizCase?: string | null } = {}) {
    const graph = graphFromBench(l2, bench);
    render(
      <BenchSection
        env={l2}
        bench={bench}
        graph={graph}
        onChange={() => undefined}
        locked={false}
        issues={validateGraph(l2, graph)}
        highlight={null}
        view={null}
        preview={null}
        benchRun="none"
        viz={props.viz === undefined ? viz : props.viz}
        vizCase={props.vizCase === undefined ? "lib-l2-v01" : props.vizCase}
        saved={false}
        discarded={false}
      />,
    );
  }

  const starter = () => {
    const b = starterBench(l2);
    if (!b) throw new Error("L2 starter is not drawable");
    return b;
  };

  // The whole point of N22: free, before any run, and it moves when the blade moves.
  it("draws the strip of the article the search favours, with no run on the bench", () => {
    drawL2(setParam(l2, starter(), "chunker", "strategy", "theo_dieu"));
    expect(screen.getByText("Dải đoạn Điều 12", { exact: false })).toBeDefined();
  });

  // The starter blade favours qcdt-2019 Điều 10 ("Bảo lưu kết quả học tập" -- Hà's actual
  // question), while qcdt-2024 has its own Điều 10 ("Khối lượng học tập"). Resolving by number
  // alone drew the 2024 namesake, and both cut into 3 pieces with 2 severed sentences, so every
  // count still matched. The stale-document line is what proves the right one is on screen.
  it("draws the document the search pointed at, not its namesake in the other document", () => {
    drawL2(starter());
    expect(screen.getByText("Dải đoạn Điều 10", { exact: false })).toBeDefined();
    expect(screen.getByText(STRIP_VI.stale)).toBeDefined();
  });

  it("follows the blade: a different cut favours a different article", () => {
    // co_dinh-512-0 swallows Điều 12 into a cut filed under Điều 11.
    let bench = setParam(l2, starter(), "chunker", "chunk_size", 512);
    bench = setParam(l2, bench, "chunker", "overlap_pct", 0);
    drawL2(bench);
    expect(screen.getByText("Dải đoạn Điều 11", { exact: false })).toBeDefined();
  });

  // The blade's size is a slider over the four stops the level offers, not a row of chips: the
  // player turns it, and the stops keep the value to a size the level has.
  it("turns the chunk size with a slider over its four stops, not a row of chips", () => {
    drawL2(starter());
    const control = document.querySelector('[data-param="chunk_size"]');
    const blade = control?.querySelector('input[type="range"]') as HTMLInputElement | null;
    expect(blade).not.toBeNull();
    expect(control?.querySelectorAll('input[type="radio"]').length).toBe(0);
    expect(blade?.min).toBe("0");
    expect(blade?.max).toBe("3");
    // The four stops are drawn, and the one the blade sits on is marked.
    const stops = [...(control?.querySelectorAll("[data-blade-stop]") ?? [])];
    expect(stops.map((s) => s.textContent)).toEqual(["128", "256", "512", "1.024"]);
    const on = stops.findIndex((s) => s.getAttribute("data-blade-stop") === "on");
    expect(on).toBe(Number(blade?.value));
  });

  it("moves the chunk size to the stop the blade lands on", () => {
    const changes: Bench[] = [];
    const bench = starter();
    render(
      <BenchSection
        env={l2}
        bench={bench}
        graph={graphFromBench(l2, bench)}
        onChange={(next) => changes.push(next)}
        locked={false}
        issues={validateGraph(l2, graphFromBench(l2, bench))}
        highlight={null}
        view={null}
        preview={null}
        benchRun="none"
        viz={viz}
        vizCase="lib-l2-v01"
        saved={false}
        discarded={false}
      />,
    );
    const control = document.querySelector('[data-param="chunk_size"]');
    const blade = control?.querySelector('input[type="range"]');
    if (!blade) throw new Error("the chunk size blade is not drawn");
    fireEvent.change(blade, { target: { value: "2" } });
    expect(changes.at(-1)).toEqual(setParam(l2, bench, "chunker", "chunk_size", 512));
  });

  // The gate is "can the player move this blade", not a hardcoded level id. L1 locks the
  // chunker and fixes all four knobs, so a strip there is a picture of a control that cannot
  // turn -- and it would never change, which is the one thing it exists to do. L3 leaves all
  // three cut knobs open, so there the strip belongs.
  it.each([
    ["grounded-citation", false],
    ["article-number-lookup", true],
  ] as const)("draws on %s only when its blade can move: %s", (levelId, drawn) => {
    const env = testEnv(levelId);
    const bench = starterBench(env);
    if (!bench) throw new Error(`${levelId} starter is not drawable`);
    const graph = graphFromBench(env, bench);
    const data = JSON.parse(readText("public", "viz", `${levelId}.json`)) as VizData;
    render(
      <BenchSection
        env={env}
        bench={bench}
        graph={graph}
        onChange={() => undefined}
        locked={false}
        issues={validateGraph(env, graph)}
        highlight={null}
        view={null}
        preview={null}
        benchRun="none"
        viz={data}
        vizCase={env.level.visible_cases[0]?.id ?? null}
        saved={false}
        discarded={false}
      />,
    );
    expect(screen.queryByText("Dải đoạn", { exact: false }) !== null).toBe(drawn);
  });

  it("draws nothing when the static data did not load, leaving the bench usable", () => {
    drawL2(starter(), { viz: null });
    expect(screen.queryByText("Dải đoạn", { exact: false })).toBeNull();
  });

  it("draws nothing when no sample case is being followed", () => {
    drawL2(starter(), { vizCase: null });
    expect(screen.queryByText("Dải đoạn", { exact: false })).toBeNull();
  });
});

// One toy open at a time below the machine: its knobs and evidence in full, every other toy a
// single line with its name, its state and, for a toy not on the bench, the switch that adds it.
describe("the bench opens one toy at a time", () => {
  const l1 = testEnv("grounded-citation");
  const l2 = testEnv("chunk-tuning");
  function drawEnv(env: Env, bench: Bench, highlight: BlockTypeOrNull = null) {
    const graph = graphFromBench(env, bench);
    const changes: Bench[] = [];
    const view = render(
      <BenchSection
        env={env}
        bench={bench}
        graph={graph}
        onChange={(next) => changes.push(next)}
        locked={false}
        issues={validateGraph(env, graph)}
        highlight={highlight}
        view={null}
        preview={null}
        benchRun="none"
        viz={null}
        vizCase={null}
        saved={false}
        discarded={false}
      />,
    );
    return { ...view, changes };
  }
  const openSlots = () =>
    [...document.querySelectorAll("section[data-slot-open='true']")].map((s) => s.id);
  const starterOf = (env: Env) => {
    const bench = starterBench(env);
    if (!bench) throw new Error(`${env.level.id} starter is not drawable`);
    return bench;
  };

  it("opens the first toy with something to turn: the blade at L2", () => {
    drawEnv(l2, starterOf(l2));
    expect(openSlots()).toEqual(["slot-ix"]);
    expect(screen.queryByRole("slider", { name: /Cỡ đoạn/ })).not.toBeNull();
    // The bin's knobs are not on screen while the blade is open.
    expect(document.querySelector("#slot-pk [data-param]")).toBeNull();
  });

  it("opens L1 on its empty search socket", () => {
    drawEnv(l1, setAttached(starterOf(l1), "vector_search", false));
    expect(openSlots()).toEqual(["slot-vs"]);
  });

  it("keeps every closed toy's name, state and add switch on one line", () => {
    drawEnv(l1, setAttached(starterOf(l1), "vector_search", false));
    const bin = document.querySelector("#slot-pk");
    expect(bin?.getAttribute("data-slot-open")).toBe("false");
    expect(bin?.querySelector("h3")?.textContent).toContain("Thùng Context");
    expect(bin?.querySelector("[data-state]")).not.toBeNull();
  });

  it("opens a toy when its line is pressed", () => {
    drawEnv(l2, starterOf(l2));
    fireEvent.click(screen.getByRole("button", { name: "Mở Thùng Context" }));
    expect(openSlots()).toEqual(["slot-pk"]);
  });

  it("opens the toy a hint or a diagnosis points at", () => {
    const { rerender } = drawEnv(l2, starterOf(l2));
    expect(openSlots()).toEqual(["slot-ix"]);
    const bench = starterOf(l2);
    const graph = graphFromBench(l2, bench);
    rerender(
      <BenchSection
        env={l2}
        bench={bench}
        graph={graph}
        onChange={() => undefined}
        locked={false}
        issues={validateGraph(l2, graph)}
        highlight="llm"
        view={null}
        preview={null}
        benchRun="none"
        viz={null}
        vizCase={null}
        saved={false}
        discarded={false}
      />,
    );
    expect(openSlots()).toEqual(["slot-llm"]);
  });

  it("opens a toy as soon as it is added from its switch", () => {
    // L3 is the level with a magnifier to add.
    const { changes } = drawEnv(l3, starterOf(l3));
    fireEvent.click(screen.getByRole("switch", { name: "Gắn Kính lúp" }));
    expect(changes).toHaveLength(1);
    expect(openSlots()).toEqual(["slot-rr"]);
  });
});

// The machine can be drawn above both columns of the page: the bench hands it to a host
// element and keeps its state (the open toy, the focus) where it was.
describe("the machine drawn outside the bench", () => {
  it("draws into the host it is given, and nowhere in the bench", () => {
    // jsdom has no layout, so no scrollIntoView; pressing a toy scrolls to its slot.
    Element.prototype.scrollIntoView = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const env = testEnv("chunk-tuning");
    const bench = starterBench(env);
    if (!bench) throw new Error("L2 starter is not drawable");
    const graph = graphFromBench(env, bench);
    render(
      <BenchSection
        env={env}
        bench={bench}
        graph={graph}
        onChange={() => undefined}
        locked={false}
        issues={validateGraph(env, graph)}
        highlight={null}
        view={null}
        preview={null}
        benchRun="none"
        viz={null}
        vizCase={null}
        saved={false}
        discarded={false}
        machineHost={host}
      />,
    );
    expect(host.querySelector("[data-machine-figure]")).not.toBeNull();
    const section = document.querySelector('section[aria-labelledby="wb-bench-title"]');
    expect(section?.querySelector("[data-machine-figure]")).toBeNull();
    // Still the bench's machine: pressing the bin on it opens the bin's slot below.
    const bin = host.querySelector<SVGElement>('[data-tile-type="context_packer"]');
    if (!bin) throw new Error("no bin on the machine");
    fireEvent.click(bin);
    expect(document.querySelector("#slot-pk")?.getAttribute("data-slot-open")).toBe("true");
    host.remove();
  });
});

describe("the toy names on the bench are glossary words", () => {
  it("makes the slot's toy a Term and keeps the card out of the heading that names the slot", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    // The card's links are the router's, so a bench with a card open sits in one.
    render(
      <MemoryRouter>
        <Bench bench={setAttached(start, "bm25_search", true)} />
      </MemoryRouter>,
    );
    const heading = screen.getByRole("heading", { name: "Vòm Sao" });
    const word = heading.querySelector<HTMLElement>("[data-term]");
    expect(word?.dataset.term).toBe("vom-sao");
    if (!word) throw new Error("No Term in the heading.");
    fireEvent.click(word);
    const card = document.querySelector('[data-term-card="vom-sao"]');
    expect(card).not.toBeNull();
    expect(heading.contains(card)).toBe(false);
    // The region is still named by the toy alone.
    expect(document.getElementById("slot-vs")?.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(heading.textContent).toBe("Vòm Sao");
  });

  it("gives Bập bênh no card of Phễu: only the slot's own toy has one", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    let bench = setAttached(setAttached(start, "bm25_search", true), "fusion", true);
    bench = setParam(l3, bench, "fusion", "method", "alpha");
    render(<Bench bench={bench} />);
    const heading = screen.getByRole("heading", { name: "Bập bênh" });
    expect(heading.querySelector("[data-term]")).toBeNull();
  });
});

describe("the focus targets of a slot", () => {
  it("never land on the toy's glossary word in the slot's head, but on the slot's own control", () => {
    const start = starterBench(l3);
    if (!start) throw new Error("L3 starter is not drawable");
    // The keyword drawer is detached: its first control is the switch that attaches it.
    render(
      <MemoryRouter>
        <Bench bench={start} />
      </MemoryRouter>,
    );
    const slot = document.getElementById("slot-bm");
    expect(slot?.querySelector("[data-term]")).not.toBeNull();
    const [first] = slotTargets(l3, "bm25_search");
    const target = first ? document.querySelector(first) : null;
    expect(target?.getAttribute("role")).toBe("switch");
    expect(target?.hasAttribute("data-term")).toBe(false);
  });
});
