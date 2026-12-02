import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { simZone } from "~/features/ops/zone";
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
    expect(await loadZonePage("library")).toEqual({ kind: "error" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "Not found" }, 404)));
    expect(await loadZonePage("library")).toEqual({ kind: "not-found" });
  });
});
