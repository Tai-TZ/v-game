import { describe, expect, it } from "vitest";

import {
  CAP,
  FIELDS,
  historyKey,
  PRICE,
  STARTER,
  SYSTEM_TOKENS,
  VARIANT_SEED,
  WORKED_EXAMPLE,
} from "./config";
import { build, FACTS, FILE_GAP } from "./content";
import { SAMPLE } from "./grade";
import { play, summarise, textTokens } from "./simulate";

/** Sends the whole history every time. */
const ALL = { ...WORKED_EXAMPLE, strategy: "noi_het" } as const;
const SEEDS = Array.from({ length: 40 }, (_, seed) => seed);

describe("the conversations", () => {
  it("are the same for the same seed, and differ between seeds", () => {
    expect(build(7)).toEqual(build(7));
    expect(build(7).turns).not.toEqual(build(8).turns);
  });

  it("run 30 turns, 42 on the variant", () => {
    expect(SAMPLE.turns).toHaveLength(30);
    expect(build(VARIANT_SEED, true).turns).toHaveLength(42);
    expect(SAMPLE.turns.map((t) => t.n)).toEqual(SAMPLE.turns.map((_, i) => i + 1));
  });

  it("put the story's correction on turn 21 and its question on turn 27", () => {
    expect(SAMPLE.turns[20]?.fact).toBe("san_b");
    expect(SAMPLE.turns[26]?.question?.needs).toBe("san_b");
  });

  it("never ask before the fact, nor before its correction, and never far from a file", () => {
    for (const long of [false, true])
      for (const seed of SEEDS) {
        const { turns } = build(seed, long);
        const at = new Map(turns.flatMap((t) => (t.fact ? [[t.fact, t.n] as const] : [])));
        for (const turn of turns) {
          if (turn.question?.needs) {
            expect(at.get(turn.question.needs) ?? Infinity).toBeLessThan(turn.n);
          } else if (turn.question) {
            expect(turn.fileTurn).toBe(turn.n - FILE_GAP);
            expect(turns[turn.n - FILE_GAP - 1]?.file).not.toBeNull();
          }
        }
        for (const [id, n] of at) {
          const old = FACTS[id].replaces;
          if (old) expect(at.get(old) ?? Infinity).toBeLessThan(n);
        }
      }
  });
});

describe("one request", () => {
  it("never holds more than the box, and its parts add up", () => {
    for (const seed of SEEDS.slice(0, 10))
      for (const config of [ALL, STARTER, WORKED_EXAMPLE, { ...WORKED_EXAMPLE, keep: 12 }])
        for (const r of play(build(seed), config).requests) {
          expect(r.total).toBeLessThanOrEqual(CAP);
          expect(r.system + r.summaryTokens + r.past + r.message).toBe(r.total);
          expect(r.cached).toBeLessThanOrEqual(r.total);
        }
  });

  it("reads the whole previous request but its new part from the cache until something moves", () => {
    const { requests } = play(SAMPLE, ALL);
    const [first, second] = requests;
    expect(first?.cached).toBe(0);
    // The second repeats the first word for word, then adds the reply and the new message.
    expect(second?.cached).toBe(first?.total);
    const cut = requests.find((r) => r.cutTo > 0);
    expect(cut?.cached).toBe(SYSTEM_TOKENS);
  });

  it("costs cached tokens at a tenth, and the summary call on top", () => {
    const compacted = play(SAMPLE, WORKED_EXAMPLE).requests.filter((r) => r.compacted);
    expect(compacted.length).toBeGreaterThan(0);
    for (const r of compacted) {
      expect(r.compactionCost).toBeGreaterThan(0);
      expect(r.cost).toBeCloseTo(r.cached * PRICE.cached + (r.total - r.cached) + r.compactionCost);
    }
    const drops = play(SAMPLE, { ...WORKED_EXAMPLE, strategy: "giu_cuoi" });
    expect(drops.compactions).toBeGreaterThan(0);
    expect(drops.requests.every((r) => r.compactionCost === 0)).toBe(true);
  });

  it("compacts before every turn that has something old enough when told to", () => {
    const { requests } = play(SAMPLE, { ...WORKED_EXAMPLE, trigger: "moi_luot" });
    for (const r of requests) expect(r.compactedTo).toBe(Math.max(0, r.turn - 1 - 3));
  });
});

describe("the summary", () => {
  const notes = (fields: typeof WORKED_EXAMPLE.fields, to: number) =>
    summarise(SAMPLE.turns, to, { ...WORKED_EXAMPLE, fields }).map((l) => l.fact);

  it("puts a correction in the place of what it corrects", () => {
    expect(notes(WORKED_EXAMPLE.fields, 20)).toContain("san_a");
    expect(notes(WORKED_EXAMPLE.fields, 21)).toContain("san_b");
    expect(notes(WORKED_EXAMPLE.fields, 21)).not.toContain("san_a");
  });

  it("still says the old yard when corrections are not kept", () => {
    expect(notes(["quyet_dinh"], 21)).toContain("san_a");
    const { answers } = play(SAMPLE, { ...WORKED_EXAMPLE, fields: ["quyet_dinh"], keep: 0 });
    expect(answers.find((a) => a.turn === 27)?.outcome).toBe("cu");
  });

  it("copies small talk only when asked to", () => {
    expect(notes(WORKED_EXAMPLE.fields, 30)).not.toContain(null);
    expect(notes(FIELDS, 30)).toContain(null);
  });
});

it("estimates tokens at three characters each", () => {
  expect(textTokens("chợ đêm")).toBe(3);
});

it("keys a configuration by what the simulation reads", () => {
  expect(historyKey({ ...ALL, keep: 9 })).toBe(historyKey(ALL));
  const last = { ...WORKED_EXAMPLE, strategy: "giu_cuoi" } as const;
  expect(historyKey({ ...last, fields: [] })).toBe(historyKey(last));
  expect(historyKey({ ...WORKED_EXAMPLE, fields: [...WORKED_EXAMPLE.fields].reverse() })).toBe(
    historyKey(WORKED_EXAMPLE),
  );
  expect(historyKey({ ...WORKED_EXAMPLE, keep: 4 })).not.toBe(historyKey(WORKED_EXAMPLE));
});
