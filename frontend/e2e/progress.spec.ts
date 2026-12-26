import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockApi, mockWorkbenchApi, test } from "./fixtures";

/**
 * "Tiếp tục" and "Sổ ôn": where the player was, and what this browser kept of what they did.
 * Everything comes from localStorage, set before the page loads; the API is mocked.
 */
const L1 = "/play/library/grounded-citation";
const DAY = new Date(2026, 10, 27, 12).getTime();

/** A player who finished L1 with two stars and last opened L2, with a warm-up and a hint pick. */
async function seedPlayer(page: Page) {
  await page.addInitScript((day) => {
    // Seeded once: a reload must show what the page itself wrote, not the seed again.
    if (localStorage.getItem("seeded") !== null) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("vg-progress-v1", JSON.stringify({ library: { "grounded-citation": 2 } }));
    localStorage.setItem(
      "vg.visit.v1",
      JSON.stringify({ zone: "library", level: "chunk-tuning", at: day }),
    );
    localStorage.setItem(
      "vg.history.v1.grounded-citation",
      JSON.stringify({
        runs: [{ body: "{}", at: day, stars: 2, tokens: 1, budget: 2, cases: [] }],
      }),
    );
    localStorage.setItem(
      "vg.micro.v1.ba-loai-du-lieu",
      JSON.stringify({ score: 8, total: 9, at: day }),
    );
    localStorage.setItem(
      "vg.hints.v1.grounded-citation",
      JSON.stringify({
        targets: {},
        log: [],
        fails: {},
        picks: [{ at: 1, target: "s1", n: 1, pick: "nguon", right: true }],
      }),
    );
  }, DAY);
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const visit = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("vg.visit.v1") ?? "null") as unknown);

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const) {
  test.describe(`progress at ${viewport.width} px`, () => {
    test.use({ viewport });

    test("the landing page offers Tiếp tục to a player who has been in a level, and goes there", async ({
      page,
      consoleErrors,
    }) => {
      await mockWorkbenchApi(page);
      await seedPlayer(page);
      await page.goto("/");
      const link = page.getByRole("link", { name: "Tiếp tục: Lược dao chunk" });
      await expect(link).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("link", { name: "Vào khuôn viên" }).first(),
      ).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await link.click();
      await expect(page).toHaveURL("/play/library/chunk-tuning");
      expect(consoleErrors).toEqual([]);
    });

    test("the landing page offers nothing to a new player, and no hydration error", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto("/");
      await expect(
        page.getByRole("main").getByRole("link", { name: "Vào khuôn viên" }).first(),
      ).toBeVisible();
      await expect(page.locator("[data-continue]")).toHaveCount(0);
      expect(consoleErrors).toEqual([]);
    });

    test("opening a level is what Tiếp tục remembers, and the projector remembers nothing", async ({
      page,
    }) => {
      await mockWorkbenchApi(page);
      await page.goto(`${L1}?chieu=1`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await visit(page)).toBeNull();
      await page.goto(L1);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect
        .poll(() => visit(page))
        .toMatchObject({
          zone: "library",
          level: "grounded-citation",
        });
      await page.goto("/");
      await expect(page.getByRole("link", { name: /^Tiếp tục: / })).toHaveAttribute("href", L1);
    });

    test("the zone page shows the stars earned and marks the level in progress", async ({
      page,
    }) => {
      await mockApi(page);
      await seedPlayer(page);
      await page.goto("/play/library");
      const first = page.locator('[data-level="grounded-citation"]');
      await expect(first.locator("[data-stars]")).toHaveText("2/3 sao");
      await expect(first.locator('[data-star="earned"]')).toHaveCount(2);
      await expect(first.locator('[data-star="empty"]')).toHaveCount(1);
      await expect(page.locator("[data-last-visited]")).toHaveText("Đang làm");
      await expect(
        page.locator('[data-level="chunk-tuning"]').locator("[data-last-visited]"),
      ).toHaveCount(1);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.getByRole("link", { name: "Mở sổ ôn" }).click();
      await expect(page).toHaveURL("/play/so-on");
    });

    test("the projected zone page shows nothing of the player's", async ({ page }) => {
      await mockApi(page);
      await seedPlayer(page);
      await page.goto("/play/library?chieu=1");
      await expect(page.locator("[data-level]")).toHaveCount(4);
      await expect(page.locator("[data-stars]")).toHaveCount(0);
      await expect(page.locator("[data-last-visited]")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Mở sổ ôn" })).toHaveCount(0);
    });

    test("the hub has a way back to the level and a way to the notebook", async ({ page }) => {
      await mockApi(page);
      await seedPlayer(page);
      await page.goto("/play");
      const chip = page.getByRole("link", { name: "Tiếp tục màn đang làm" });
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("href", "/play/library/chunk-tuning");
      const box = await chip.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "Các khu" }).click();
      await page.getByRole("link", { name: "Mở sổ ôn" }).click();
      await expect(page).toHaveURL("/play/so-on");
      await expect(page.getByRole("heading", { level: 1, name: "Sổ ôn" })).toBeVisible();
    });

    test("the hub tells a newcomer where to start, and the talk gives the focus back", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto("/play");
      const start = page.getByRole("button", { name: "Bắt đầu: gặp cô Lan" });
      await expect(start).toBeVisible();
      await expect(page.locator("[data-hub-continue]")).toHaveCount(0);
      expect((await start.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await start.click();
      const talk = page.getByRole("dialog", { name: "Cô Lan" });
      await expect(talk.getByRole("button", { name: "Dạy trợ lý tra sách" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(talk).toBeHidden();
      await expect(start).toBeFocused();
      expect(consoleErrors).toEqual([]);
    });

    test("a level with all its stars leads to the next one from every page before it", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.addInitScript(() => {
        const stars = { library: { "grounded-citation": 3 } };
        const visit = { zone: "library", level: "grounded-citation", at: Date.now() };
        localStorage.setItem("vg-progress-v1", JSON.stringify(stars));
        localStorage.setItem("vg.visit.v1", JSON.stringify(visit));
      });
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Vào màn kế: Lược dao chunk" })).toHaveAttribute(
        "href",
        "/play/library/chunk-tuning",
      );
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      // The hub names no level: it opens the zone, where the next one's button stands out.
      await page.goto("/play");
      await page.getByRole("link", { name: "Chọn màn kế" }).click();
      await expect(page).toHaveURL("/play/library");
      await expect(page.locator("[data-last-visited]")).toHaveText("Lần trước");
      const leading = await page
        .getByRole("link", { name: /^Vào màn / })
        .evaluateAll((links) =>
          links
            .filter((link) => link.classList.contains("bg-brand"))
            .map((link) => link.getAttribute("aria-label")),
        );
      expect(leading).toEqual(["Vào màn Lược dao chunk"]);
      expect(consoleErrors).toEqual([]);
    });

    test("a zone with every star won leads to the next zone", async ({ page, consoleErrors }) => {
      await mockApi(page);
      await page.addInitScript(() => {
        const market = { "history-compaction": 3, "context-packing": 3, "model-routing": 3 };
        localStorage.setItem("vg-progress-v1", JSON.stringify({ market }));
      });
      await page.goto("/play/market");
      const done = page.locator("[data-zone-done]");
      await expect(done).toContainText("Bạn đã đủ 3 sao ở mọi màn đang mở của khu này.");
      const next = done.getByRole("link", { name: /^Sang khu kế: / });
      await expect(next).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      const to = await next.getAttribute("href");
      await next.click();
      await expect(page).toHaveURL(to ?? "");
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      expect(consoleErrors).toEqual([]);
    });

    test("the notebook lists what the player kept and copies a summary", async ({
      page,
      context,
      browserName,
    }) => {
      test.skip(browserName !== "chromium", "clipboard permissions are Chromium's");
      await mockApi(page);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await seedPlayer(page);
      await page.goto("/play/so-on");
      await expect(page.getByText("Dữ liệu chỉ nằm trên trình duyệt này.")).toBeVisible();
      const l1 = page.locator('[data-notebook-level="grounded-citation"]');
      await expect(l1.locator("[data-stars]")).toHaveText("2/3 sao");
      await expect(l1.locator("[data-notebook-last]")).toContainText("27/11/2026");
      await expect(l1.locator("[data-notebook-warmup]")).toContainText("8/9");
      await expect(l1.locator("[data-notebook-principles]")).toContainText(
        "Câu trả lời phải mang mã nguồn mới kiểm được",
      );
      await expect(page.locator('[data-notebook-level="chunk-tuning"]')).toHaveCount(1);
      await expect(page.locator('[data-notebook-level="article-number-lookup"]')).toHaveCount(0);
      expect(await sideways(page)).toBeLessThanOrEqual(0);

      await page.getByRole("button", { name: "Chép tóm tắt" }).click();
      await expect(page.locator("[data-copy-status]")).toHaveText("Đã chép tóm tắt.");
      const text = await page.evaluate(() => navigator.clipboard.readText());
      expect(text).toContain("Thư viện");
      expect(text).toContain("- Thôi bịa điều luật: 2/3 sao, lần cuối 27/11/2026");
      expect(text).toContain("Khởi động Ba loại dữ liệu: 8/9");

      await l1.getByRole("link", { name: "Vào màn Thôi bịa điều luật" }).click();
      await expect(page).toHaveURL(L1);
    });

    test("the notebook shows the summary to copy by hand when the browser has no clipboard", async ({
      page,
    }) => {
      await mockApi(page);
      await seedPlayer(page);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
      });
      await page.goto("/play/so-on");
      await page.getByRole("button", { name: "Chép tóm tắt" }).click();
      await expect(page.locator("[data-copy-status]")).toContainText("chép tay");
      await expect(page.getByLabel("Tóm tắt để chép tay")).toHaveValue(
        /Thôi bịa điều luật: 2\/3 sao/,
      );
    });

    test("the notebook of a new player says so and offers the campus", async ({ page }) => {
      await mockApi(page);
      await page.goto("/play/so-on");
      await expect(page.locator("[data-notebook-empty]")).toBeVisible();
      await expect(page.getByText("Dữ liệu chỉ nằm trên trình duyệt này.")).toBeVisible();
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.getByRole("link", { name: "Vào khuôn viên" }).click();
      await expect(page).toHaveURL("/play");
    });

    test("the projected notebook shows no personal data and asks for none", async ({ page }) => {
      await mockApi(page);
      await seedPlayer(page);
      const apis: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/zones")) apis.push(pathname);
      });
      await page.goto("/play/so-on?chieu=1");
      await expect(page.locator("[data-notebook-projector]")).toBeVisible();
      await expect(page.locator("[data-notebook-level]")).toHaveCount(0);
      await expect(page.locator("[data-stars]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Chép tóm tắt" })).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("Thôi bịa điều luật");
      await expect(page.locator("body")).not.toContainText("27/11/2026");
      expect(apis).toEqual([]);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });

    for (const route of ["/play/so-on", "/play/library", "/"]) {
      test(`${route} has no serious accessibility violation with a player's record`, async ({
        page,
      }) => {
        await mockApi(page);
        await seedPlayer(page);
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("[data-stars], [data-continue]").first()).toBeVisible();
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => undefined)),
          ),
        );
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(
          violations
            .filter((v) => v.impact === "serious" || v.impact === "critical")
            .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ).toEqual([]);
      });
    }
  });
}
