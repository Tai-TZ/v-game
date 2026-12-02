import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { bundleReport, expect, mockApi, test } from "./fixtures";

/**
 * Thư viện · Cổng nạp liệu (intake-gate.md; library-intake design §3): a 0-call simulation in
 * its own lazy chunk. It must open with the API asleep, fit 375 px, reorder the conveyor by
 * keyboard, run twice (the second run is the next day's cron) and light the 3 visible cases.
 */
const LEVEL = "/play/library/library-intake";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const order = (page: Page) =>
  page
    .locator("[data-intake-station]")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-intake-station")));

for (const viewport of VIEWPORTS) {
  test.describe(`Cổng nạp liệu at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("opens with every API call aborted, so a sleeping API never holds it", async ({
      page,
    }) => {
      const asked: string[] = [];
      await page.route("**/api/**", (route) => {
        asked.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.goto(LEVEL);
      await expect(page.getByRole("heading", { level: 1, name: "Cổng nạp liệu" })).toBeVisible();
      await expect(page.locator("[data-intake-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-intake-station]")).toHaveCount(7);
      await expect(page.locator('[data-intake-npc-line="apprentice"]')).toHaveText(
        "Em nạp hết cho nhanh ạ. Lọc làm gì cho mất công.",
      );
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("reorders by keyboard, runs twice and lights the 3 visible cases, within the width", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      await expect(page.locator("[data-intake-conveyor]")).toBeVisible();
      expect(await sideways(page)).toBe(0);

      // Máy soi trùng up by Enter, twice: focus stays on its Lên button.
      const up = page.getByRole("button", { name: "Đưa Máy soi trùng lên" });
      await up.focus();
      await page.keyboard.press("Enter");
      await expect(up).toBeFocused();
      await page.keyboard.press("Space");
      await expect(up).toBeFocused();
      expect(await order(page)).toEqual([
        "normalize",
        "validity",
        "required_fields",
        "dedupe",
        "min_words",
        "drop_expired",
        "pii",
      ]);
      await expect(page.locator("[data-intake-moved]")).toHaveText("Máy soi trùng giờ ở trạm 4.");
      // Máy là chữ down from the top, by keyboard: focus follows it to station 2.
      const down = page.getByRole("button", { name: "Đưa Máy là chữ xuống" });
      await down.focus();
      await page.keyboard.press("Enter");
      await expect(down).toBeFocused();
      expect((await order(page)).slice(0, 2)).toEqual(["validity", "normalize"]);

      // Run 1, then the next day's cron: Nối thêm doubles the store.
      const run = page.getByRole("button", { name: "Chạy dây chuyền" });
      await run.click();
      await expect(page.locator('[data-intake-store-run="1"] [data-intake-count]')).toHaveText(
        "30 bản ghi",
      );
      await run.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-intake-store-run="2"] [data-intake-count]')).toHaveText(
        "60 bản ghi",
      );
      await expect(page.locator("[data-intake-added]")).toHaveText("lần 2 thêm 30 bản");
      expect(await sideways(page)).toBe(0);

      // The light: 3 visible cases, 3 records each, with a Vietnamese cosine.
      await page.getByRole("button", { name: "Chiếu câu mẫu" }).click();
      await expect(page.locator("[data-intake-index-stamp]")).toHaveText("Tính sẵn từ chỉ mục");
      await expect(page.locator("[data-intake-probe-case]")).toHaveCount(3);
      await expect(page.locator("[data-intake-probe-case] [data-intake-hit]")).toHaveCount(9);
      await expect(page.locator("[data-intake-cos]").first()).toHaveText(/^Cosine 0,\d{4}$/u);
      await expect(page.locator('[data-intake-probe-case="1"]')).toContainText(
        "Lịch thi cuối kỳ học kỳ 1 bắt đầu từ ngày nào vậy ạ?",
      );
      expect(await sideways(page)).toBe(0);

      // An edit empties the store and the light.
      await page.getByRole("checkbox", { name: "Bật Tem hạn" }).check();
      await expect(page.locator("[data-intake-runs]")).toHaveCount(0);
      await expect(page.locator("[data-intake-probe-results]")).toHaveCount(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/IntakePage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test("has no serious axe violations, run twice with the bin and the light open", async ({
      page,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      for (const name of ["Bật Kính soi chữ", "Bật Tem hạn"]) {
        await page.getByRole("checkbox", { name }).check();
      }
      const run = page.getByRole("button", { name: "Chạy dây chuyền" });
      await run.click();
      await run.click();
      await page.getByRole("button", { name: "Chiếu câu mẫu" }).click();
      await expect(page.locator("[data-intake-bin-group]")).toHaveCount(2);
      await expect(page.locator("[data-intake-probe-case]")).toHaveCount(3);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
      expect(await sideways(page)).toBe(0);
    });
  });
}
