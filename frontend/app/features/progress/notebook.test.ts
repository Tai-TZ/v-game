import { readFileSync } from "node:fs";
import path from "node:path";

import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { saveMicro } from "~/features/micro/lastResult";
import { saveNight } from "~/features/redblue/storage";
import { PRINCIPLE_VI } from "~/features/workbench/copy";
import { saveHints, type HintBook } from "~/features/workbench/hints";
import { recordRun, type RunMark } from "~/features/workbench/storage";
import { ZoneContentSchema } from "~/features/zones/schema";

import { buildNotebook, formatDay, readNotebookInput, summaryText } from "./notebook";
import { PROGRESS_KEY, recordStars } from "./progress";
import { recordVisit, VISIT_KEY } from "./visit";

const zones = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ),
).zones;

// Local noon, so the day reads the same in any time zone.
const day = (month: number, date: number) => new Date(2026, month - 1, date, 12).getTime();

const mark = (at: number): RunMark => ({
  body: "{}",
  at,
  stars: 1,
  tokens: 10,
  budget: 100,
  cases: [],
});

const book = (picks: HintBook["picks"]): HintBook => ({ targets: {}, log: [], fails: {}, picks });
const pick = (principle: keyof typeof PRINCIPLE_VI, right: boolean): HintBook["picks"][number] => ({
  at: 1,
  target: "s1",
  n: 1,
  pick: principle,
  right,
});

const build = () => buildNotebook(zones, readNotebookInput());

afterEach(() => window.localStorage.clear());

describe("buildNotebook", () => {
  it("is empty when nothing was stored", () => {
    expect(build()).toEqual([]);
  });

  it("keeps only the levels the player touched, grouped by zone in content order", () => {
    recordStars("watchtower", "direct-injection", 1);
    recordStars("library", "chunk-tuning", 3);
    expect(build().map((zone) => [zone.id, zone.levels.map((level) => level.id)])).toEqual([
      ["library", ["chunk-tuning"]],
      ["watchtower", ["direct-injection"]],
    ]);
  });

  it("joins stars, the newest day, the warm-up and the principles of one level", () => {
    recordStars("library", "grounded-citation", 2);
    recordRun("grounded-citation", mark(day(11, 20)));
    recordRun("grounded-citation", mark(day(11, 27)));
    saveMicro("ba-loai-du-lieu", 8, 9, day(11, 25));
    saveHints(
      "grounded-citation",
      book([
        pick("nguon", true),
        pick("tim_dung", false),
        pick("nguon", true),
        pick("dan_do", true),
      ]),
    );
    const [library] = build();
    expect(library?.name).toBe("Thư viện");
    expect(library?.levels).toEqual([
      {
        id: "grounded-citation",
        title: "Thôi bịa điều luật",
        stars: 2,
        lastAt: day(11, 27),
        warmups: [{ title: "Ba loại dữ liệu", score: 8, total: 9 }],
        // Right picks only, each once, in the order met.
        principles: [PRINCIPLE_VI.nguon, PRINCIPLE_VI.dan_do],
        termIds: ["bia", "rag", "trich-dan"],
      },
    ]);
  });

  it("counts the last visit as a day played, but only on the level visited", () => {
    recordVisit("library", "chunk-tuning", day(11, 28));
    recordStars("library", "grounded-citation", 1);
    const levels = build()[0]?.levels ?? [];
    expect(levels.map((level) => [level.id, level.lastAt])).toEqual([
      ["grounded-citation", null],
      ["chunk-tuning", day(11, 28)],
    ]);
  });

  it("lists a level the player only warmed up for, and one with only a hint pick", () => {
    saveMicro("tu-tay-tron-rrf", 3, 4, day(11, 3));
    saveHints("chunk-tuning", book([pick("cat_doan", true)]));
    expect(build()[0]?.levels.map((level) => level.id)).toEqual([
      "chunk-tuning",
      "article-number-lookup",
    ]);
  });

  it("skips levels and zones that are not open yet", () => {
    recordStars("watchtower", "poisoned-documents", 1);
    recordStars("watchtower", "turncoat-agent", 2);
    expect(build()).toEqual([]);
  });

  it("fills a level's term ids from the `termsFor` it is given, and from nowhere else", () => {
    recordStars("library", "chunk-tuning", 1);
    const withTerms = buildNotebook(zones, {
      ...readNotebookInput(),
      termsFor: (zone, level) =>
        level === "chunk-tuning" ? [`${zone}:chunk`, "bang-keo"] : undefined,
    });
    expect(withTerms[0]?.levels[0]?.termIds).toEqual(["library:chunk", "bang-keo"]);
    // No hook, no terms: the builder reads no glossary of its own.
    const { progress, visit } = readNotebookInput();
    expect(buildNotebook(zones, { progress, visit })[0]?.levels[0]).not.toHaveProperty("termIds");
  });

  it("reads each level's key terms from the glossary: the ones that say what it teaches", () => {
    recordStars("library", "grounded-citation", 1);
    recordStars("library", "chunk-tuning", 1);
    recordStars("watchtower", "direct-injection", 1);
    const termIds = (zone: number, level: number) => build()[zone]?.levels[level]?.termIds;
    expect(termIds(0, 0)).toEqual(["bia", "rag", "trich-dan"]);
    expect(termIds(0, 1)).toEqual(["chunk", "bang-keo", "top-k", "thung-context", "hieu-luc"]);
    expect(termIds(1, 0)).toEqual(["lang-kinh", "guardrail", "prompt-injection", "chuong-duyet"]);
    // A level id is a slug off the server: `constructor` is a slug and not a level of the glossary.
    expect(readNotebookInput().termsFor?.("library", "constructor")).toBeUndefined();
  });

  it("reads corrupted storage as nothing rather than failing", () => {
    for (const key of [
      PROGRESS_KEY,
      VISIT_KEY,
      "vg.history.v1.grounded-citation",
      "vg.hints.v1.grounded-citation",
      "vg.micro.v1.ba-loai-du-lieu",
    ]) {
      window.localStorage.setItem(key, "{not json");
    }
    expect(build()).toEqual([]);
    window.localStorage.setItem(
      "vg.history.v1.grounded-citation",
      JSON.stringify({ runs: [{ at: "yesterday" }] }),
    );
    window.localStorage.setItem("vg.hints.v1.grounded-citation", JSON.stringify({ picks: 7 }));
    expect(build()).toEqual([]);
  });

  it("reads blocked storage as nothing", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(build()).toEqual([]);
  });

  it("keeps the good level when a neighbour's record is corrupt", () => {
    recordStars("library", "chunk-tuning", 2);
    window.localStorage.setItem("vg.hints.v1.grounded-citation", "{broken");
    expect(build()[0]?.levels.map((level) => level.id)).toEqual(["chunk-tuning"]);
  });
});

describe("Đêm Đỏ–Xanh in the notebook", () => {
  const night = (n: number, held: boolean, blocked: number, total: number, date: number) =>
    saveNight(
      "direct-injection",
      n,
      { held, blocked, total_attacks: total, wrong_blocks: 0 },
      { now: new Date(day(11, date)) },
    );
  const cổngThành = () => build()[0]?.levels.find((level) => level.id === "direct-injection");

  it("lists a level whose nights were played, with the highest held night's best", () => {
    night(1, true, 4, 4, 20);
    night(2, false, 3, 6, 26);
    expect(build().map((zone) => zone.id)).toEqual(["watchtower"]);
    expect(cổngThành()).toMatchObject({
      nights: { held: 1, night: 1, blocked: 4, total: 4 },
      lastAt: day(11, 26),
    });
  });

  it("shows the highest night played when none was held", () => {
    night(1, false, 1, 4, 20);
    night(2, false, 3, 6, 21);
    expect(cổngThành()?.nights).toEqual({ held: null, night: 2, blocked: 3, total: 6 });
  });

  it("has no night row for a level with no night stored", () => {
    recordStars("watchtower", "direct-injection", 2);
    window.localStorage.setItem(
      "vg.redblue.v1.direct-injection",
      JSON.stringify({ levers: { chuan_hoa: "co_ban", extra: [] }, nights: {} }),
    );
    expect(cổngThành()).not.toHaveProperty("nights");
    window.localStorage.clear();
    window.localStorage.setItem("vg.redblue.v1.direct-injection", JSON.stringify({ nights: {} }));
    expect(build()).toEqual([]);
  });
});

describe("summaryText", () => {
  it("writes one fact a line, in plain text", () => {
    recordStars("library", "grounded-citation", 2);
    recordRun("grounded-citation", mark(day(11, 27)));
    saveMicro("ba-loai-du-lieu", 8, 9, day(11, 25));
    saveHints("grounded-citation", book([pick("nguon", true), pick("dan_do", true)]));
    recordStars("watchtower", "direct-injection", 0);
    recordVisit("watchtower", "direct-injection", day(11, 28));
    const notebook = buildNotebook(zones, {
      ...readNotebookInput(),
      // An id the glossary does not have is left out of the line, not printed as an id.
      termsFor: (_zone, level) =>
        level === "grounded-citation" ? ["trich-dan", "khong-co", "rag"] : undefined,
    });
    expect(summaryText(notebook, day(11, 29))).toBe(
      [
        `Sổ ôn V-Game, ${formatDay(day(11, 29))}`,
        "",
        "Thư viện",
        `- Thôi bịa điều luật: 2/3 sao, lần cuối ${formatDay(day(11, 27))}`,
        "  Khởi động Ba loại dữ liệu: 8/9",
        `  Nguyên lý đã gặp: ${PRINCIPLE_VI.nguon}; ${PRINCIPLE_VI.dan_do}`,
        "  Từ khóa: Trích dẫn nguồn (Máy đóng tem), Truy xuất (RAG)",
        "",
        "Tháp canh",
        `- Cổng thành: 0/3 sao, lần cuối ${formatDay(day(11, 28))}`,
      ].join("\n"),
    );
  });

  it("adds the Đêm Đỏ–Xanh line under the level, held or not", () => {
    const save = (n: number, held: boolean, blocked: number, total: number) =>
      saveNight(
        "direct-injection",
        n,
        { held, blocked, total_attacks: total, wrong_blocks: 1 },
        { now: new Date(day(11, 28)) },
      );
    save(1, false, 2, 4);
    const lines = () => summaryText(build(), day(11, 29)).split("\n").slice(2);
    expect(lines()).toEqual([
      "Tháp canh",
      `- Cổng thành: 0/3 sao, lần cuối ${formatDay(day(11, 28))}`,
      "  Từ khóa: Lăng kính, Hàng rào bảo vệ (guardrail), Prompt injection, Chuông duyệt",
      "  Đêm Đỏ–Xanh: chưa giữ vững đêm nào, tốt nhất chặn 2/4 ở đêm 1",
    ]);
    save(1, true, 4, 4);
    save(2, false, 5, 6);
    expect(lines().at(-1)).toBe("  Đêm Đỏ–Xanh: đêm cao nhất giữ vững 1, tốt nhất chặn 4/4");
  });
});
