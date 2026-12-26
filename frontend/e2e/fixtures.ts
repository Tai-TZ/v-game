import { readFileSync } from "node:fs";
import path from "node:path";

import {
  test as base,
  expect,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";

import type { NpcId } from "../app/features/campus/layout";
import { BRIEF_JSON, RESULT_JSON } from "../app/features/redblue/test-fixtures";
import { blocksJson, publicLevelJson, readText } from "../app/features/workbench/test-fixtures";

/** The content seed the backend serves; mocks answer with the same data. */
interface SeedZone {
  id: string;
  status: "open" | "coming_soon";
  levels: unknown[];
  [field: string]: unknown;
}

const seed = JSON.parse(
  readFileSync(
    path.resolve(
      import.meta.dirname,
      "..",
      "..",
      "backend",
      "src",
      "vgame",
      "content",
      "data",
      "zones.json",
    ),
    "utf8",
  ),
) as { zones: SeedZone[] };

export const zoneList = () => ({
  zones: seed.zones.map(({ levels, ...zone }) => ({ ...zone, level_count: levels.length })),
});

export const zoneDetail = (id: string) => seed.zones.find((zone) => zone.id === id);

export const themeIds = (
  JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, "..", "public", "themes", "index.json"), "utf8"),
  ) as { themes: { id: string }[] }
).themes.map((theme) => theme.id);

/** Chunks proven by scripts/check-bundle.mjs to hold three.js or the lazy scene. */
export const bundleReport = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "..", "build", "bundle-report.json"), "utf8"),
) as { threeChunks: string[]; sceneChunks: string[] };

interface Reply {
  status: number;
  body?: unknown;
}

/** Replies like the real API: the seed zone, or 404. */
export function seedDetail(id: string): Reply {
  const zone = zoneDetail(id);
  return zone ? { status: 200, body: zone } : { status: 404, body: { detail: "Not found" } };
}

/** The zone as it was before it opened: every zone of the seed is open now. */
export const closed = (id: string) => ({
  list: (): Reply => ({
    status: 200,
    body: {
      zones: zoneList().zones.map((zone) =>
        zone.id === id ? { ...zone, status: "coming_soon" } : zone,
      ),
    },
  }),
  detail: (asked: string): Reply => {
    const zone = zoneDetail(asked);
    return asked === id && zone
      ? { status: 200, body: { ...zone, status: "coming_soon" } }
      : seedDetail(asked);
  },
});

/** Where an element's words start and how many lines they take, whatever its padding. */
export const textBox = (locator: Locator) =>
  locator.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element);
    const { left, height } = text.getBoundingClientRect();
    return { left, lines: Math.round(height / parseFloat(getComputedStyle(element).lineHeight)) };
  });

/**
 * Mocks the zones API. `list` and `detail` may be a fixed reply or a function, so a test can
 * fail first and succeed on retry.
 */
export async function mockApi(
  page: Page,
  options: { list?: () => Reply; detail?: (id: string) => Reply } = {},
) {
  const list = options.list ?? (() => ({ status: 200, body: zoneList() }));
  const detail = options.detail ?? seedDetail;
  await page.route("**/api/zones", (route) => {
    const reply = list();
    return route.fulfill({ status: reply.status, json: reply.body ?? { detail: "Lỗi" } });
  });
  await page.route("**/api/zones/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    const reply = detail(decodeURIComponent(id));
    return route.fulfill({ status: reply.status, json: reply.body ?? { detail: "Lỗi" } });
  });
}

/**
 * The site's own content files (`getContent`), as production serves them. Without this a test gets
 * the page's HTML for them, so the app asks the API and the mocks above decide what it sees.
 */
export const serveSiteContent = (page: Page) =>
  page.route("**/content/**", (route) => route.continue());

/**
 * Goes to `to` as a link in the app does, so the page asks for its content and the mocks above
 * decide what it sees. A page the build wrote (react-router.config.ts) has its content in its HTML:
 * opened by its address it asks for nothing, whatever a test mocks.
 */
export async function goInApp(page: Page, to: string) {
  await page.goto("/play/so-on");
  await page.evaluate((path) => {
    const { __reactRouterDataRouter: router } = window as unknown as {
      __reactRouterDataRouter: { navigate: (to: string) => Promise<void> };
    };
    void router.navigate(path);
  }, to);
}

/** What a page says under its title while the HTML the build wrote is all there is of it. */
const OPENING = /^Đang (tải|mở) (V-Game|khu|màn|bài|sổ ôn)/;

/** Waits until the app has the page, and has drawn the whole of it. */
export const whole = (page: Page) =>
  expect(page.getByRole("status").filter({ hasText: OPENING })).toHaveCount(0);

/** The browser fetches the weather from Open-Meteo itself (useSkyClock). */
export const OPEN_METEO = "**/api.open-meteo.com/**";
/** Open-Meteo allows any origin; a mocked cross-origin reply needs the same header to be read. */
export const OPEN_METEO_CORS = { "Access-Control-Allow-Origin": "*" } as const;

/** One WMO code per weather group (sky.ts WMO_GROUP). */
export const WMO = {
  clear: 0,
  partly_cloudy: 2,
  cloudy: 3,
  fog: 45,
  drizzle: 53,
  rain: 63,
  thunderstorm: 95,
} as const;

/**
 * Answers an Open-Meteo request like the real API: `current` observed at the page's now (its
 * clock may be pinned; the app rejects a time over 3 h away), in GMT without an offset.
 */
export async function fulfillWeather(
  route: Route,
  condition: keyof typeof WMO = "clear",
  temperature = 30,
) {
  const now = await route
    .request()
    .frame()
    .evaluate(() => Date.now())
    .catch(() => Date.now());
  await route.fulfill({
    headers: OPEN_METEO_CORS,
    json: {
      utc_offset_seconds: 0,
      timezone: "GMT",
      current: {
        time: new Date(now).toISOString().slice(0, 16),
        interval: 900,
        temperature_2m: temperature,
        weather_code: WMO[condition],
      },
    },
  });
}

/**
 * Collects console errors, uncaught exceptions and CSP violations. Failed API responses that
 * a test mocks on purpose are expected and filtered out.
 *
 * Every test also gets Open-Meteo mocked to a clear 30 °C (e2e never reaches the network) and
 * the hub's display mode pinned to "Cố định ban ngày", so no test depends on the hour CI runs at
 * (campus v0.4 W0.5). `hubDisplay: "live"` (test.use) follows the clock instead; the
 * init script only fills an empty slot, so a choice made in the test survives a reload.
 *
 * `page.goto` and `page.reload` come back once the page is `whole`: in the HTML the build wrote its
 * title is seen before the app is up, and so are buttons that do nothing yet. A test about that
 * moment asks for it with `waitUntil`.
 */
export const test = base.extend<{
  consoleErrors: string[];
  hubDisplay: "day" | "live";
  hubSky: undefined;
}>({
  page: async ({ page, javaScriptEnabled }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    const settle = async (waitUntil?: string) => {
      if (javaScriptEnabled && waitUntil === undefined) await whole(page);
    };
    page.goto = async (url, options) => {
      const answer = await goto(url, options);
      await settle(options?.waitUntil);
      return answer;
    };
    page.reload = async (options) => {
      const answer = await reload(options);
      await settle(options?.waitUntil);
      return answer;
    };
    await provide(page);
  },
  hubDisplay: ["day", { option: true }],
  hubSky: [
    async ({ page, hubDisplay }, provide) => {
      await page.route(OPEN_METEO, (route) => fulfillWeather(route));
      await page.route("**/content/**", (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
      );
      await page.addInitScript((display) => {
        if (localStorage.getItem("vg-hub-display") === null) {
          localStorage.setItem("vg-hub-display", display);
        }
      }, hubDisplay);
      await provide(undefined);
    },
    { auto: true },
  ],
  consoleErrors: async ({ page }, provide) => {
    // The landing page pings /api/health to wake a sleeping API; no backend runs in e2e.
    await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok" } }));
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (
        /Failed to load resource: the server responded with a status of (404|409|422|429|500|503)/.test(
          text,
        )
      )
        return;
      errors.push(text);
    });
    page.on("pageerror", (error) => errors.push(error.message));
    // The console filter above cannot tell a mocked API failure from a missing asset, so any
    // resource that fails, other than the API and Open-Meteo (weather.spec mocks a 429), is
    // reported here by URL.
    page.on("response", (response) => {
      const { hostname, pathname } = new URL(response.url());
      const mockable = pathname.startsWith("/api/") || hostname === "api.open-meteo.com";
      if (response.status() >= 400 && !mockable) {
        errors.push(`${response.status()} ${pathname}`);
      }
    });
    await provide(errors);
  },
});

export { expect };

/**
 * Waits until the scene has drawn its first frame and has nothing left to move (`?debug=frames`
 * flags `data-scene-busy` from the wake-up to the first frame that moves nothing). Not a quiet
 * spell between frames: under load a walk can go 500 ms without one.
 */
export async function waitForIdleScene(page: Page, timeout = 15_000) {
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("html[data-frames]")).toBeAttached();
  await expect(page.locator("html[data-scene-busy]")).toHaveCount(0, { timeout });
  return () => page.evaluate(() => Number(document.documentElement.dataset.frames));
}

type Names = Record<NpcId, { name: string }>;

/** NPC names of the pack the page shows. */
export async function npcNames(page: Page): Promise<Names> {
  const theme = await page.locator("html").getAttribute("data-theme");
  const file = path.resolve(
    import.meta.dirname,
    "..",
    "public",
    "themes",
    `${theme}`,
    "manifest.json",
  );
  return (JSON.parse(readFileSync(file, "utf8")) as { campus: { npcs: Names } }).campus.npcs;
}

/** The dialog heading: the name with a capital first letter. */
export const titleOf = (name: string) => name.charAt(0).toLocaleUpperCase("vi") + name.slice(1);

/** Captured SSE bodies (e2e/data); see e2e/data/README.md. */
export const sse = {
  short: () => readText("e2e", "data", "run-l1-short.sse"),
  reference: () => readText("e2e", "data", "run-l1-reference.sse"),
  /**
   * The reference run as the engine streams a `scope=mau` one (N2): the 3 visible cases only,
   * stamped on run.started, and no run.scored -- a sample run earns no stars (runtime.py).
   */
  sample: (pass = true) => {
    const visible = new Set(["lib-l1-v01", "lib-l1-v02", "lib-l1-v03"]);
    const kept = sse
      .reference()
      .split("\n\n")
      .filter((frame) => frame.trim() !== "")
      .flatMap((frame) => {
        const line = frame.split("\n").find((l) => l.startsWith("data:")) ?? "data: {}";
        const data = JSON.parse(line.slice(5)) as Record<string, unknown>;
        if (frame.includes("event: run.scored")) return [];
        if (typeof data.case === "string" && !visible.has(data.case)) return [];
        if (frame.includes("event: run.started")) {
          const cases = (data.cases as { id: string }[]).filter((c) => visible.has(c.id));
          return [reframe(frame, { ...data, scope: "mau", cases })];
        }
        if (frame.includes("event: case.graded")) {
          return [reframe(frame, { ...data, passed: pass, status: pass ? "ok" : "fail" })];
        }
        if (frame.includes("event: run.finished"))
          return [reframe(frame, { ...data, scope: "mau" })];
        return [frame];
      });
    return `${kept.join("\n\n")}\n\n`;
  },
};

/** One SSE frame with its `data:` line replaced; the id and event lines stay as they were. */
const reframe = (frame: string, data: unknown) =>
  frame
    .split("\n")
    .map((line) => (line.startsWith("data:") ? `data: ${JSON.stringify(data)}` : line))
    .join("\n");

export const runId = (n: number) => n.toString(16).padStart(32, "0");

export interface WorkbenchReply extends Reply {
  headers?: Record<string, string>;
}

export interface WorkbenchMock {
  /** Every POST /api/runs, in order. */
  posts: {
    key: string | null;
    contentType: string | null;
    body: string;
    scope: string | null;
    /** The `Class-Code` header; null when none was sent. */
    classCode: string | null;
  }[];
  /** Run ids of every POST /api/runs/{id}/cancel. */
  cancels: string[];
  /** GET /api/runs/{id}/events requests so far. */
  streams: number;
  /** POST /api/preview/retrieval requests so far. */
  previews: number;
  /** Nights asked for on GET /api/preview/red-blue/night, in order. */
  nights: number[];
  /** Every POST /api/preview/red-blue: the night and the graph posted. */
  nightPlays: { night: number; body: string }[];
}

/** `GET /api/quota` on a server with no class code. The share is far above any spec's runs, so a
 * spec that opens several shifts never finds Mở ca turned into "Thử 3 câu mẫu" (§5.1). */
export const QUOTA_JSON = {
  cap: 500,
  used: 0,
  remaining: 500,
  resets_at: "2026-11-02T00:00:00+00:00",
  estimate: true,
  reserve_left: 17,
  learner_daily: 999,
  class_code_required: false,
};

/**
 * Mocks the zones API plus the engine API the workbench uses: levels and blocks from e2e/data,
 * POST /api/runs (202 with run ids 1, 2, … unless `post` says otherwise), the SSE stream (the
 * short L1 run unless `events` says otherwise) and cancel (202).
 */
export async function mockWorkbenchApi(
  page: Page,
  options: {
    /** Reply to the n-th POST; a promise holds the request open until it settles. */
    post?: (
      n: number,
      request: Request,
    ) => WorkbenchReply | undefined | Promise<WorkbenchReply | undefined>;
    /** Body of the n-th stream. Chrome adds Last-Event-ID below Playwright's interception, so
     * a test of that header needs a real server (see the reconnect test). */
    events?: (n: number) => string | Promise<string>;
    /** Status of the n-th cancel (202 unless it says otherwise); a promise holds it open. */
    cancel?: (n: number) => number | Promise<number>;
    /** Reply to the n-th retrieval preview; the default is an empty, successful one. */
    preview?: (n: number) => WorkbenchReply | undefined;
    /** Reply to GET /api/preview/red-blue/night for night `n`; the default is the fixture's
     * night 1 brief with `n` set. */
    night?: (n: number) => WorkbenchReply | undefined;
    /** Reply to the n-th POST /api/preview/red-blue; the default is the fixture's result. */
    nightPlay?: (n: number) => WorkbenchReply | undefined;
    /** What `GET /api/quota` says otherwise than `QUOTA_JSON`. */
    quota?: Partial<typeof QUOTA_JSON>;
  } = {},
): Promise<WorkbenchMock> {
  await mockApi(page);
  const mock: WorkbenchMock = {
    posts: [],
    cancels: [],
    streams: 0,
    previews: 0,
    nights: [],
    nightPlays: [],
  };
  await page.route("**/api/blocks", (route) => route.fulfill({ json: blocksJson() }));
  // Unmocked, both would leave the page, 502 and land in consoleErrors (see the preview below).
  await page.route(
    (url) => url.pathname === "/api/quota",
    (route) =>
      route.fulfill({
        json: { ...QUOTA_JSON, ...options.quota },
      }),
  );
  await page.route(
    (url) => url.pathname === "/api/quota/refund",
    (route) =>
      route.fulfill({
        status: 409,
        json: { code: "not_sample_run", detail: "Chỉ hoàn lượt Thử 3 câu mẫu." },
      }),
  );
  await page.route("**/api/levels/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    try {
      return route.fulfill({ json: publicLevelJson(id) });
    } catch {
      return route.fulfill({ status: 404, json: { detail: "Không tìm thấy level." } });
    }
  });
  // The dome previews on every bench edit. Unmocked it leaves the page, 502s, and lands in
  // consoleErrors — which several specs assert is empty.
  await page.route(
    (url) => url.pathname === "/api/preview/retrieval",
    async (route) => {
      mock.previews += 1;
      const reply = options.preview?.(mock.previews);
      if (reply === undefined) {
        return route.fulfill({
          json: { case: new URL(route.request().url()).searchParams.get("case"), nodes: {} },
        });
      }
      return route.fulfill({ status: reply.status, json: reply.body ?? {} });
    },
  );
  // Đêm Đỏ–Xanh on W1 (0 AI calls): the night's brief and the night played. Unmocked, W1 would
  // 502 them into consoleErrors.
  await page.route(
    (url) => url.pathname === "/api/preview/red-blue/night",
    (route) => {
      const n = Number(new URL(route.request().url()).searchParams.get("night"));
      mock.nights.push(n);
      const reply = options.night?.(n) ?? { status: 200, body: { ...BRIEF_JSON, n } };
      return route.fulfill({ status: reply.status, json: reply.body ?? {} });
    },
  );
  await page.route(
    (url) => url.pathname === "/api/preview/red-blue",
    (route) => {
      const request = route.request();
      const night = Number(new URL(request.url()).searchParams.get("night"));
      mock.nightPlays.push({ night, body: request.postData() ?? "" });
      const reply = options.nightPlay?.(mock.nightPlays.length) ?? {
        status: 200,
        body: { ...RESULT_JSON, n: night },
      };
      return route.fulfill({ status: reply.status, json: reply.body ?? {} });
    },
  );
  await page.route(
    (url) => url.pathname === "/api/runs",
    async (route) => {
      const request = route.request();
      mock.posts.push({
        key: request.headers()["idempotency-key"] ?? null,
        contentType: request.headers()["content-type"] ?? null,
        body: request.postData() ?? "",
        scope: new URL(request.url()).searchParams.get("scope"),
        classCode: request.headers()["class-code"] ?? null,
      });
      const n = mock.posts.length;
      const reply = (await options.post?.(n, request)) ?? {
        status: 202,
        body: { run_id: runId(n), created: true, issues: [] },
      };
      return route.fulfill({
        status: reply.status,
        json: reply.body ?? {},
        ...(reply.headers ? { headers: reply.headers } : {}),
      });
    },
  );
  await page.route("**/api/runs/*/events", async (route) => {
    mock.streams += 1;
    const body = await (options.events?.(mock.streams) ?? sse.short());
    return route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
      body,
    });
  });
  await page.route("**/api/runs/*/cancel", async (route) => {
    mock.cancels.push(new URL(route.request().url()).pathname.split("/").at(-2) ?? "");
    const status = (await options.cancel?.(mock.cancels.length)) ?? 202;
    return route.fulfill({
      status,
      json: status === 202 ? { cancelled: true } : { detail: "Máy chủ gặp lỗi." },
    });
  });
  return mock;
}
