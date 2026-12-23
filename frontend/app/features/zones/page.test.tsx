import { readFileSync } from "node:fs";
import path from "node:path";

import { act, cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { simLevelsIn, simZone } from "~/features/ops/zone";
import { ThemeProvider } from "~/features/theme/context";
import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

import { loadZonePage, ZONE_STUB_AFTER_MS, type ZonePageData } from "./page";
import { ZoneContentSchema, ZoneSchema, type Zone } from "./schema";
import { ZonePage } from "./ZonePage";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));

const zones = v.parse(
  ZoneContentSchema,
  read("..", "backend", "src", "vgame", "content", "data", "zones.json"),
).zones;
const seedZone = (id: string): Zone => {
  const found = zones.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No zone ${id} in the seed.`);
  return found;
};

const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};

function renderPage(data: ZonePageData) {
  const router = createMemoryRouter([
    { path: "*", element: <ZonePage data={data} onRetry={vi.fn()} /> },
  ]);
  render(
    <ThemeProvider catalog={catalog}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the bundled operations page", () => {
  it("is zones.json's operations zone, field for field", () => {
    const stub = simZone("operations");
    expect(v.parse(ZoneSchema, stub)).toEqual(seedZone("operations"));
  });

  it("lists both levels, in order, each a simulation that is open", () => {
    expect(simZone("operations")?.levels.map((l) => [l.id, l.order, l.kind, l.status])).toEqual([
      ["ops-rush-hour", 1, "simulation", "open"],
      ["ops-control-room", 2, "simulation", "open"],
    ]);
  });

  it("exists for no zone the API alone can draw", () => {
    for (const zone of zones) {
      if (zone.id === "operations") continue;
      expect(simZone(zone.id)).toBeNull();
    }
    expect(simZone("constructor")).toBeNull();
  });
});

describe("loadZonePage for a zone with a bundled page", () => {
  const expectStubPage = async (data: ZonePageData) => {
    expect(data).toEqual({ kind: "open", zone: simZone("operations") });
    renderPage(data);
    expect(await screen.findByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Vào màn Giờ cao điểm" }).getAttribute("href")).toBe(
      "/play/operations/ops-rush-hour",
    );
  };

  it("opens from the bundle when the fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expectStubPage(await loadZonePage("operations"));
  });

  it("opens from the bundle when an older API answers 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "Not found" }, 404)));
    await expectStubPage(await loadZonePage("operations"));
  });

  it("opens from the bundle once a hanging fetch times out, and aborts it", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>(() => undefined); // a sleeping instance: never answers
      }),
    );
    let settled: ZonePageData | undefined;
    void loadZonePage("operations").then((data) => {
      settled = data;
    });
    await vi.advanceTimersByTimeAsync(ZONE_STUB_AFTER_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    vi.useRealTimers();
    if (!settled) throw new Error("loadZonePage did not settle after the timeout");
    await expectStubPage(settled);
  });

  it("takes the API's answer when it comes in time", async () => {
    const api = { ...seedZone("operations"), status: "coming_soon" as const };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(api)));
    expect(await loadZonePage("operations")).toEqual({ kind: "locked", zone: api });
  });
});

describe("loadZonePage for any other zone", () => {
  it("still says the API failed, and not found on a 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await loadZonePage("watchtower")).toEqual({ kind: "error" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "Not found" }, 404)));
    expect(await loadZonePage("watchtower")).toEqual({ kind: "not-found" });
  });

  it("tells a sleeping API (a 429 from its host) from a broken one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })));
    expect(await loadZonePage("watchtower")).toEqual({ kind: "error", asleep: true });
  });
});

describe("the levels a zone can open while the API sleeps", () => {
  it("are the Library's intake room, and none for a zone the bundle draws whole or has none", () => {
    expect(simLevelsIn("library").map((l) => [l.id, l.zoneId, l.title])).toEqual([
      ["library-intake", "library", "Cổng nạp liệu"],
    ]);
    expect(simLevelsIn("operations")).toEqual([]);
    expect(simLevelsIn("watchtower")).toEqual([]);
    expect(simLevelsIn("market")).toEqual([]);
  });
});

describe("loadZonePage for a zone with some levels in the browser (the Library)", () => {
  const intake = simLevelsIn("library");

  /** A fetch that never answers until `answer` is called: a sleeping free instance. */
  function sleepingApi() {
    let answer: (response: Response) => void = () => undefined;
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }),
    );
    return { answer: (response: Response) => answer(response), signal: () => signal };
  }

  async function wakingAfterTimeout(): Promise<ZonePageData> {
    vi.useFakeTimers();
    let settled: ZonePageData | undefined;
    void loadZonePage("library").then((data) => {
      settled = data;
    });
    await vi.advanceTimersByTimeAsync(ZONE_STUB_AFTER_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    if (!settled) throw new Error("loadZonePage did not settle after the timeout");
    return settled;
  }

  const expectIntakeLink = async () => {
    const link = await screen.findByRole("link", { name: "Vào màn Cổng nạp liệu" });
    expect(link.getAttribute("href")).toBe("/play/library/library-intake");
  };

  it("lists the intake room with a way to try again when the fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const data = await loadZonePage("library");
    expect(data).toEqual({ kind: "waking", zoneId: "library", levels: intake });
    renderPage(data);
    await expectIntakeLink();
    expect(screen.getByRole("alert").textContent).toContain("Kiểm tra kết nối rồi thử lại.");
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    // Only the levels that run in the browser: none of the Library's others.
    expect(screen.getAllByRole("link", { name: /^Vào màn / })).toHaveLength(1);
  });

  it("lists the intake room once a hanging fetch takes too long, and keeps the fetch going", async () => {
    const api = sleepingApi();
    const data = await wakingAfterTimeout();
    expect(data).toMatchObject({ kind: "waking", zoneId: "library", levels: intake });
    expect(api.signal()?.aborted ?? false).toBe(false);
    renderPage(data);
    await expectIntakeLink();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Máy chủ đang khởi động");
    expect(screen.getByText("Các màn không cần máy chủ vào được ngay:")).toBeTruthy();
    expect(
      screen
        .getAllByRole("status")
        .some((el) => el.textContent.includes("Các màn còn lại của khu hiện ra ở đây")),
    ).toBe(true);
  });

  it("gives way to the whole Library page when the server wakes", async () => {
    const api = sleepingApi();
    const data = await wakingAfterTimeout();
    renderPage(data);
    await expectIntakeLink();
    await act(async () => {
      api.answer(json(seedZone("library")));
      await (data.kind === "waking" ? data.later : undefined);
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Thư viện" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /^Vào màn / })).toHaveLength(4);
  });

  it("shows the way to try again when the late fetch fails too", async () => {
    const api = sleepingApi();
    const data = await wakingAfterTimeout();
    renderPage(data);
    await act(async () => {
      api.answer(json({ detail: "Bad gateway" }, 502));
      await (data.kind === "waking" ? data.later : undefined);
    });
    expect((await screen.findByRole("alert")).textContent).toContain("thử lại");
    await expectIntakeLink();
  });

  it("takes the API's answer when it comes in time, and not found on a 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(seedZone("library"))));
    expect(await loadZonePage("library")).toEqual({ kind: "open", zone: seedZone("library") });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "Not found" }, 404)));
    expect(await loadZonePage("library")).toEqual({ kind: "not-found" });
  });
});
