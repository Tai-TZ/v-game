import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockApi, test } from "./fixtures";

/**
 * Chợ model · Lịch sử phình to (history-compaction.md): a 0-call simulation in its own lazy
 * chunk. It must open with the API asleep, fit both widths, and take a learner from the incident
 * to 3 stars.
 */
const LEVEL = "/play/market/history-compaction";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`the history level at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("opens with every API call aborted, on the story's incident", async ({ page }) => {
      const asked: string[] = [];
      await page.route("**/api/**", (route) => {
        asked.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.goto(LEVEL);
      await expect(page.getByRole("heading", { level: 1, name: "Lịch sử phình to" })).toBeVisible();
      await expect(page.locator('[data-hc-answer="27"]')).toHaveAttribute("data-outcome", "cu");
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("goes from the incident to 3 stars, within the width and accessible", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      await page.getByLabel("Ràng buộc phải giữ").check();
      await page.getByLabel("Đính chính mới nhất").check();
      await page.getByLabel("Câu hỏi còn mở").check();
      await page.getByLabel("Khi thùng quá 70%").check();
      await page.locator("[data-hc-keep]").press("ArrowRight");
      await page.getByRole("button", { name: "Chấm trên 3 buổi ẩn" }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveAttribute("data-ops-stars", "3");
      await page.getByRole("button", { name: "Lật mặt sau" }).click();
      await page.getByText("Xem bảng số từng lượt").click();
      expect(await sideways(page)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
      expect(consoleErrors).toEqual([]);

      await page.goto("/play/market");
      await expect(page.getByRole("link", { name: "Vào màn Lịch sử phình to" })).toHaveAttribute(
        "href",
        LEVEL,
      );
      expect(await sideways(page)).toBe(0);
    });
  });
}
