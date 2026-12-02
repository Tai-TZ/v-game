import { describe, expect, it } from "vitest";

import { NAIVE, REFERENCE, SAMPLE_SEED, STARTER } from "./config";
import { minuteLabel, seconds } from "./copy";
import { diagnose } from "./diagnose";
import { simulate } from "./simulate";
import { ev, fakeResult } from "./test-fixtures";

const rows = (patch: Record<number, Partial<{ retries: number; calls: number }>>) =>
  Array.from({ length: 10 }, (_, minute) => ({
    minute,
    arrived: 0,
    answeredIn20: 0,
    r429: 0,
    retries: patch[minute]?.retries ?? 0,
    fallbacks: 0,
    calls: patch[minute]?.calls ?? 0,
  }));

describe("diagnose", () => {
  it("says nothing on a calm night", () => {
    expect(diagnose(fakeResult())).toEqual([]);
  });

  it("fills all four templates from a crafted result", () => {
    const events = [
      // Minute 2: 7 retries for 3 questions (and minute 1 has fewer).
      ...[10, 10, 10, 11, 11, 12, 12].map((q) =>
        ev({ question: q, minute: 2, retry: 1, outcome: "429", model: "primary" }),
      ),
      ev({ question: 13, minute: 1, retry: 1, outcome: "429" }),
      // Minute 3: the rider (user 30) sends 6 of the minute's 8 calls; minute 4: 4 of 4;
      // minute 5: 2 of 2 (a full share, but no more calls than 3 answers would take).
      ...Array.from({ length: 6 }, () => ev({ who: "rider", user: 30, minute: 3 })),
      ev({ minute: 3 }),
      ev({ minute: 3 }),
      ...Array.from({ length: 4 }, () => ev({ who: "rider", user: 30, minute: 4 })),
      ev({ who: "rider", user: 30, minute: 5 }),
      ev({ who: "rider", user: 30, minute: 5 }),
    ];
    const result = fakeResult(
      {
        maxRetriesPerMinute: 7,
        riderMaxPerMinute: 6,
        lateFallbackAnswers: 4,
        mean: 4_250,
        p99: 31_040,
      },
      {
        events,
        perMinute: rows({
          1: { retries: 1 },
          2: { retries: 7 },
          3: { calls: 8 },
          4: { calls: 4 },
          5: { calls: 2 },
        }),
      },
    );
    const lines = diagnose(result);
    expect(lines.map((l) => l.kind)).toEqual([
      "retry_storm",
      "rider_hog",
      "late_fallback",
      "mean_vs_tail",
    ]);
    expect(lines[0]).toMatchObject({ minute: 2, retries: 7, questions: 3 });
    expect(lines[0]?.text).toBe(
      "Phút 19:02 có 7 lần thử lại cho 3 câu. Cứ mỗi đợt 429 là một đợt gọi lại đúng lúc máy còn đang nghẹt.",
    );
    // The most salient minute is the biggest share: 4 of 4 in minute 4 beats 6 of 8.
    expect(lines[1]).toMatchObject({ minute: 4, riderCalls: 4, calls: 4 });
    expect(lines[1]?.text).toBe(
      "Một người dùng chiếm 4 trong 4 lời gọi của phút 19:04. Ba mươi người còn lại xếp hàng sau anh ta.",
    );
    expect(lines[2]?.text).toBe(
      "4 câu được trả lời sau 20 s. Model dự phòng có trả lời, chỉ là lúc đó người hỏi đã đi rồi.",
    );
    expect(lines[3]).toMatchObject({ mean: 4_250, p99: 31_040 });
    expect(lines[3]?.text).toBe(
      "Trung bình 4,3 s, nhưng P99 là 31,0 s. Người chờ lâu nhất mới là người nhớ trải nghiệm này.",
    );
  });

  it("stays quiet at the thresholds: 5 retries, 3 rider answers, P99 at 20 s", () => {
    expect(
      diagnose(fakeResult({ maxRetriesPerMinute: 5, riderMaxPerMinute: 3, p99: 20_000 })),
    ).toEqual([]);
  });

  it("calls a rider a hog only with more than 3 calls and a third of the minute", () => {
    const minute = (rider: number, others: number) =>
      fakeResult(
        { riderMaxPerMinute: rider },
        {
          events: [
            ...Array.from({ length: rider }, () => ev({ who: "rider", user: 30, minute: 2 })),
            ...Array.from({ length: others }, () => ev({ minute: 2 })),
          ],
          perMinute: rows({ 2: { calls: rider + others } }),
        },
      );
    const kinds = (r: ReturnType<typeof minute>) => diagnose(r).map((l) => l.kind);
    expect(kinds(minute(4, 16))).toEqual([]); // 4 of 20: mild
    expect(kinds(minute(3, 3))).toEqual([]); // 3 of 6: no more than star 3 allows
    expect(kinds(minute(5, 10))).toEqual(["rider_hog"]); // 5 of 15: a third
    expect(diagnose(minute(8, 12))[0]).toMatchObject({ riderCalls: 8, calls: 20, minute: 2 });
    // The unit is calls, so the answers stat alone does not trigger it.
    expect(kinds(fakeResult({ riderMaxPerMinute: 9 }))).toEqual([]);
  });

  it("does not call a bad mean a nice one", () => {
    expect(diagnose(fakeResult({ mean: 25_000, p99: 60_000 }))).toEqual([]);
  });

  it("reads the real runs: storm for G-N1, the rider for G-N2, nothing for the reference", () => {
    expect(diagnose(simulate(REFERENCE, SAMPLE_SEED))).toEqual([]);
    const storm = simulate(NAIVE["G-N1"], SAMPLE_SEED);
    const stormLine = diagnose(storm).find((l) => l.kind === "retry_storm");
    expect(stormLine).toMatchObject({ retries: storm.stats.maxRetriesPerMinute });
    const hog = diagnose(simulate(NAIVE["G-N2"], SAMPLE_SEED)).find((l) => l.kind === "rider_hog");
    expect(hog).toBeDefined();
    const starter = diagnose(simulate(STARTER, SAMPLE_SEED)).map((l) => l.kind);
    expect(starter).toContain("retry_storm");
    expect(starter).toContain("mean_vs_tail");
  });

  it("writes no em dash", () => {
    const starter = diagnose(simulate(STARTER, SAMPLE_SEED));
    for (const l of starter) expect(l.text).not.toContain("—");
  });
});

describe("copy helpers", () => {
  it("labels minutes as clock times and seconds with a comma", () => {
    expect(minuteLabel(0)).toBe("19:00");
    expect(minuteLabel(9)).toBe("19:09");
    expect(seconds(4_250)).toBe("4,3");
    expect(seconds(20_000)).toBe("20,0");
  });
});
