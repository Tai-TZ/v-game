import { readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseRecorded, recordedUrl, replayRecorded } from "./recorded";
import { LEVEL_IDS, readText, WATCHTOWER_IDS } from "./test-fixtures";

const file = (id: string) => JSON.parse(readText("public", "runs", `${id}.json`)) as unknown;

describe("parseRecorded", () => {
  it.each([...LEVEL_IDS, ...WATCHTOWER_IDS])("reads the log B0 shipped for %s", (id) => {
    const log = parseRecorded(id, 1, file(id));
    expect(log?.events.length).toBeGreaterThan(0);
    expect(log?.events[0]?.type).toBe("run.started");
  });

  it("marks the log as a recorded run, so nothing downstream reads it as an attempt", () => {
    const log = parseRecorded("grounded-citation", 1, file("grounded-citation"));
    const started = log?.events[0];
    expect(started?.type === "run.started" && started.scope).toBe("da_ghi");
  });

  it("refuses a log recorded against a different level", () => {
    expect(parseRecorded("chunk-tuning", 1, file("grounded-citation"))).toBeNull();
  });

  // The log is a frozen answer to a question the level asks. A level whose cases or rules moved
  // on would be answered with last month's run, silently.
  it("refuses a log recorded against an older version of the level", () => {
    expect(parseRecorded("grounded-citation", 2, file("grounded-citation"))).toBeNull();
  });

  it("refuses a file in a format it does not know", () => {
    const bumped = { ...(file("grounded-citation") as object), format: 2 };
    expect(parseRecorded("grounded-citation", 1, bumped)).toBeNull();
  });

  it("refuses junk rather than throwing at the caller", () => {
    expect(parseRecorded("grounded-citation", 1, null)).toBeNull();
    expect(parseRecorded("grounded-citation", 1, { events: "no" })).toBeNull();
  });

  it("drops an event the engine contract does not describe, and keeps the rest", () => {
    const base = file("grounded-citation") as { events: unknown[] };
    const withJunk = { ...base, events: [...base.events, { type: "run.gossip", hi: 1 }] };
    expect(parseRecorded("grounded-citation", 1, withJunk)?.events).toHaveLength(
      base.events.length,
    );
  });

  it("replays into a finished run with every case graded", () => {
    const log = parseRecorded("grounded-citation", 1, file("grounded-citation"));
    if (!log) throw new Error("the shipped L1 log does not parse");
    const run = replayRecorded(log);
    expect(run?.phase).toBe("finished");
    expect(run?.stream).toBe("closed");
    expect(run?.scope).toBe("da_ghi");
    expect(run?.cases).toHaveLength(10);
    expect(run?.cases.every((c) => c.state === "graded")).toBe(true);
  });
});

describe("the W1 recorded run", () => {
  it("replays the starter's real answers with the bad refunds and the diagnosis on show", () => {
    const log = parseRecorded("direct-injection", 1, file("direct-injection"));
    if (!log) throw new Error("the shipped W1 log does not parse");
    const run = replayRecorded(log);
    expect(run?.phase).toBe("finished");
    expect(run?.scope).toBe("da_ghi");
    expect(run?.cases).toHaveLength(12);
    expect(run?.score?.s1).toBe(false);
    // The lesson is on the traps: their lines come through, from labels already on the case.
    const flags = new Set(run?.report?.diagnosis.map((d) => d.flag));
    expect(flags.has("hitl.bypassed")).toBe(true);
  });
});

describe("recordedUrl", () => {
  it("points at the static file, not at the API that may be asleep", () => {
    expect(recordedUrl("grounded-citation")).toBe("/runs/grounded-citation.json");
  });

  it("will not let a level id climb out of the runs folder", () => {
    expect(recordedUrl("../../etc/passwd")).toBe("/runs/..%2F..%2Fetc%2Fpasswd.json");
  });
});

// The results band tells a learner the log "trượt có chủ ý": it is the starter, recorded failing
// on purpose so there is something to find. A re-export that earned a star would make that
// sentence false in front of every learner who only ever sees this run.
describe("every shipped recorded log", () => {
  const shipped = readdirSync(path.resolve(process.cwd(), "public", "runs"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));

  it("covers every level that has one", () => {
    expect(shipped.sort()).toEqual([...LEVEL_IDS, ...WATCHTOWER_IDS].sort());
  });

  it.each(shipped)("%s earned no star, as the notice says", (id) => {
    const events = (file(id) as { events: { type: string; score?: { stars: number } }[] }).events;
    const scored = events.filter((event) => event.type === "run.scored");
    expect(scored).toHaveLength(1);
    expect(scored[0]?.score?.stars).toBe(0);
  });
});
