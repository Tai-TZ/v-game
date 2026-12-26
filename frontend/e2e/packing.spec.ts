import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockApi, test } from "./fixtures";

/**
 * Chợ model · Đóng thùng context (context-packing.md): a 0-call simulation in its own lazy chunk.
 * It must open with the API asleep, fit both widths, and take a learner from the incident to 3
 * stars.
 */
const LEVEL = "/play/market/context-packing";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`the packing level at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("opens with every API call aborted, on the story's incident", async ({ page }) => {
      const asked: string[] = [];
      await page.route("**/api/**", (route) => {
        asked.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.goto(LEVEL);
      await expect(
        page.getByRole("heading", { level: 1, name: "Đóng thùng context" }),
      ).toBeVisible();
      await expect(page.locator('[data-cp-box="1"]')).toHaveAttribute("data-outcome", "cu");
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("goes from the incident to 3 stars, within the width and accessible", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      await page.getByLabel("Bỏ tờ đã có bản thay").check();
      await page.getByLabel("Gộp bản sao").check();
      await page.getByLabel("Mục khớp và mục kề").check();
      await page.getByLabel("Lấy mấy tờ, điểm khớp cao trước").fill("4");
      await page.getByLabel("Chừa chỗ cho câu trả lời").fill("500");
      await page.locator('[data-cp-box="9"]').getByRole("button").click();
      const opened = page.getByRole("heading", { name: "Mở thùng của câu 9" });
      await expect(opened).toBeFocused();
      // The box is as tall as the screen: its heading goes to the top, just clear of the edge.
      await expect.poll(async () => Math.round((await opened.boundingBox())?.y ?? -1)).toBe(16);
      await page.getByRole("button", { name: "Chấm trên 3 kệ ẩn" }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveAttribute("data-ops-stars", "3");
      await page.getByRole("button", { name: "Lật mặt sau" }).click();
      expect(await sideways(page)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
      expect(consoleErrors).toEqual([]);

      await page.goto("/play/market");
      await expect(page.getByRole("link", { name: "Vào màn Đóng thùng context" })).toHaveAttribute(
        "href",
        LEVEL,
      );
      expect(await sideways(page)).toBe(0);
    });
  });
}
