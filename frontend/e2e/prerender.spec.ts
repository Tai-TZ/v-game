// The pages the build writes (app/prerender.ts): each can be read before any of the app's code is
// here, and the app then takes it over without a word on the console or a move on the screen.
import { MICRO_LESSONS, microHref } from "../app/features/micro/registry";
import { expect, mockWorkbenchApi, test, zoneDetail, zoneList } from "./fixtures";

interface Opened {
  at: string;
  title: string;
  /** What the page is about, from its lead. */
  lead: string;
}

const ZONES = zoneList().zones.map(({ id }) => {
  const zone = zoneDetail(id) as unknown as {
    name: string;
    summary: string;
    levels: { id: string; title: string; brief: string }[];
  };
  const pages: Opened[] = [
    { at: `/play/${id}`, title: zone.name, lead: zone.summary },
    ...zone.levels.map((level) => ({
      at: `/play/${id}/${level.id}`,
      title: level.title,
      lead: level.brief,
    })),
  ];
  return { id, name: zone.name, levels: zone.levels.map((level) => level.id), pages };
});
const OTHERS: Opened[] = [
  { at: "/play/tu-dien", title: "Từ điển", lead: "" },
  { at: "/play/so-on", title: "Sổ ôn", lead: "" },
  ...MICRO_LESSONS.map((lesson) => ({
    at: microHref(lesson),
    title: lesson.title,
    lead: "Bài này không tốn lượt gọi AI",
  })),
];
/** What a browser keeps with a star on every level, for a notebook with something in it. */
const STARS = JSON.stringify(
  Object.fromEntries(
    ZONES.map(({ id, levels }) => [id, Object.fromEntries(levels.map((level) => [level, 1]))]),
  ),
);
const GROUPS = [...ZONES, { name: "the word list, the notebook and the warm-ups", pages: OTHERS }];

test.describe("before any of the app's code", () => {
  test.use({ javaScriptEnabled: false });

  for (const { name, pages } of GROUPS) {
    test(`${name}: every page says what it is and what it is about`, async ({ page }) => {
      for (const { at, title, lead } of pages) {
        const answer = await page.goto(at);
        expect(answer?.status(), at).toBe(200);
        await expect(page.getByRole("heading", { level: 1, name: title }), at).toBeVisible();
        await expect(page.getByRole("main"), at).toContainText(lead);
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(sideways, at).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("opened by its address", () => {
  for (const { name, pages } of GROUPS) {
    test(`${name}: the app takes every page over in silence, with nothing left to ask for`, async ({
      page,
      consoleErrors,
    }) => {
      test.slow(); // up to five pages
      await mockWorkbenchApi(page);
      // On a fast machine the app is up before anything is drawn, and nothing is seen to move.
      await page.route("**/assets/*.js", async (route) => {
        await page.waitForFunction(() => performance.getEntriesByType("paint").length > 0);
        await route.continue();
      });
      const asked: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (/^\/(content|api\/(zones|levels|blocks))\b/.test(pathname)) asked.push(pathname);
      });
      for (const { at, title } of pages) {
        await page.goto(at);
        // The blocks the build wrote are gone: the page is the app's own now.
        await expect(page.getByRole("status").filter({ hasText: /^Đang (tải|mở)/ })).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 1, name: title }), at).toBeVisible();
        // A hydration error and a script the page's CSP refuses both land on the console.
        expect(consoleErrors, at).toEqual([]);
        const moved = await page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              new PerformanceObserver((list) => {
                const shifts = list.getEntries() as unknown as { value: number }[];
                resolve(shifts.reduce((sum, shift) => sum + shift.value, 0));
              }).observe({ type: "layout-shift", buffered: true });
              setTimeout(() => resolve(0), 500); // no entry, no call
            }),
        );
        // The one page that may be shorter than its blocks is a notebook with nothing in it yet:
        // its footer comes up into view. 0.1 is where Web Vitals stops calling a page still.
        const still = at === "/play/so-on" ? 0.1 : 0.05;
        expect(moved, `${at} moves on screen as the app takes it over`).toBeLessThan(still);
      }
      expect(asked).toEqual([]);
    });
  }
});

test("a story opened before the app is up is still open once the bench is here", async ({
  page,
}) => {
  await mockWorkbenchApi(page);
  let arrive: () => void = () => undefined;
  const code = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route("**/assets/*.js", async (route) => {
    await code;
    await route.continue();
  });
  await page.goto("/play/library/grounded-citation", { waitUntil: "commit" });
  const story = page.locator("[data-scene] details");
  await story.locator("summary").click();
  await expect(story.getByRole("figure")).toBeVisible();
  arrive();
  await expect(page.getByRole("heading", { name: "Bàn thợ" })).toBeVisible();
  await expect(story.getByRole("figure")).toBeVisible();
});

test.describe("further down the page", () => {
  // Lower than any of these pages is tall, so that each has somewhere to be.
  test.use({
    viewport: ({ viewport }, provide) => provide({ width: viewport?.width ?? 1280, height: 480 }),
  });

  for (const at of [
    "/play/library",
    "/play/library/grounded-citation",
    "/play/market/context-packing",
    "/play/watchtower/vi-mo/thang-rui-ro-tool",
    "/play/so-on",
    "/play/tu-dien",
  ]) {
    test(`${at} is where it was left, after a reload and after a visit elsewhere`, async ({
      page,
    }) => {
      await mockWorkbenchApi(page);
      await page.addInitScript((kept) => {
        localStorage.setItem("vg-progress-v1", kept);
        // The browser puts a reader back too, where it gets to it before the app does.
        history.scrollRestoration = "manual";
      }, STARS);
      const whole = () =>
        expect(page.getByRole("status").filter({ hasText: /^Đang (tải|mở)/ })).toHaveCount(0);
      await page.goto(at);
      await whole();
      const y = await page.evaluate(() => {
        const { scrollHeight } = document.documentElement;
        window.scrollTo(0, Math.round((scrollHeight - window.innerHeight) * 0.7));
        return window.scrollY;
      });
      expect(y).toBeGreaterThan(100);
      await page.reload();
      await whole();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
      await page.goto("about:blank");
      await page.goBack();
      await whole();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
    });
  }
});

for (const [at, chunk] of [
  ["/play/market/context-packing", "PackingPage"],
  ["/play/watchtower/vi-mo/thang-rui-ro-tool", "ToolRiskPage"],
] as const) {
  test(`${at}: the code of its own is on its way before the app runs`, async ({ page }) => {
    await page.route("**/assets/entry.client-*.js", (route) => route.abort()); // it never does
    const own = page.waitForResponse((response) => response.url().includes(`/assets/${chunk}-`));
    await page.goto(at);
    expect((await own).status()).toBe(200);
  });
}

test("an address the build does not know still opens, from the fallback page", async ({
  page,
  consoleErrors,
}) => {
  await mockWorkbenchApi(page);
  await page.goto("/play/khong-co");
  await expect(
    page.getByRole("heading", { level: 1, name: "Không tìm thấy khu này" }),
  ).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test.describe("on the projector, before the app is up", () => {
  for (const [query, size] of [
    ["?chieu=1", "28px"],
    ["", "16px"],
  ] as const) {
    test(`a page at "${query}" has its text at ${size} from the first paint`, async ({ page }) => {
      await page.route("**/assets/*.js", (route) => route.abort());
      await page.goto(`/play/library${query}`);
      await expect(page.getByRole("heading", { level: 1, name: "Thư viện" })).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
        size,
      );
    });
  }
});
