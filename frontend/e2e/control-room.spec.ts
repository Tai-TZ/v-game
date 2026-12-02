import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { bundleReport, expect, mockApi, test } from "./fixtures";

/**
 * Trạm vận hành · Phòng điều khiển (control-room.md): a 0-call simulation in its own lazy chunk.
 * It must open with the API asleep, fit 375 px with the 14-day table as the interface and the
 * strips behind "Xem biểu đồ", and replay the sample on every rule edit, the keyboard included.
 */
const LEVEL = "/play/operations/ops-control-room";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** STARTER on the sample: 4 000 ms and 2 % of 5xx, 5 minutes, no hold. */
const STARTER_COUNT = "15 đợt báo động trên đêm mẫu";

for (const viewport of VIEWPORTS) {
  const narrow = viewport.width < 1280;

  test.describe(`the control room at ${viewport.width}×${viewport.height}`, () => {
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
      await expect(page.getByRole("heading", { level: 1, name: "Phòng điều khiển" })).toBeVisible();
      await expect(page.locator("[data-cr-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-cr-table] tbody tr")).toHaveCount(14);
      await expect(page.locator("[data-cr-count]")).toHaveText(STARTER_COUNT);
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("fits the width with the table first, and replays on a rule added by keyboard", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      const table = page.locator("[data-cr-table]");
      await expect(table).toBeVisible();
      await expect(table.locator("thead th")).toHaveCount(7);
      expect(await sideways(page)).toBe(0);
      const fit = await table.evaluate((node) => ({
        inside: node.scrollWidth - node.clientWidth,
        right: node.getBoundingClientRect().right - window.innerWidth,
      }));
      expect(fit.inside).toBeLessThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(0);

      const count = page.locator("[data-cr-count]");
      await expect(count).toHaveText(STARTER_COUNT);
      // Enter on Thêm luật: a third card, with focus on its first menu.
      await page.getByRole("button", { name: "Thêm luật" }).focus();
      await page.keyboard.press("Enter");
      const third = page.locator('fieldset[data-cr-rule="2"]');
      await expect(third).toBeVisible();
      await expect(third.getByLabel("Metric")).toBeFocused();
      await expect(page.locator('[data-cr-summary-rule="2"]')).toContainText("Lượt hỏi > 400");
      // Its slider to the bottom by keyboard: 10 lượt hỏi per 5 minutes pages all day.
      const slider = third.getByLabel("Ngưỡng");
      await slider.focus();
      await page.keyboard.press("Home");
      await expect(slider).toHaveAttribute("aria-valuetext", "10 lượt/5 phút");
      await expect(count).not.toHaveText(STARTER_COUNT);
      await expect(page.locator('[data-cr-summary] ~ [role="status"]')).toHaveText(
        /^Đã phát lại 14 ngày: \d+ đợt báo động\.$/,
      );
      expect(await sideways(page)).toBe(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/ControlRoomPage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test(
      narrow ? "shows the strips behind Xem biểu đồ" : "shows the strips beside the table",
      async ({ page, consoleErrors }) => {
        await mockApi(page);
        await page.goto(LEVEL);
        const strips = page.locator("[data-cr-strips]");
        const toggle = page.getByRole("button", { name: "Xem biểu đồ" });
        if (narrow) {
          await expect(strips).toBeHidden();
          await toggle.click();
          await expect(page.getByRole("button", { name: "Ẩn biểu đồ" })).toHaveAttribute(
            "aria-expanded",
            "true",
          );
        } else {
          await expect(toggle).toBeHidden();
        }
        await expect(strips).toBeVisible();
        await expect(strips.locator("[data-cr-strip]")).toHaveCount(5);
        await expect(
          strips.locator('[data-cr-strip="p95_ms"] [data-cr-threshold="0"]'),
        ).toBeAttached();
        await expect(strips.locator("[data-cr-episode]").first()).toBeAttached();
        await expect(strips.locator("[data-cr-incident]")).toHaveCount(0);
        expect(await sideways(page)).toBe(0);
        if (!narrow) {
          const table = await page.locator("[data-cr-table]").boundingBox();
          const figure = await strips.boundingBox();
          expect(figure?.x ?? 0).toBeGreaterThan((table?.x ?? 0) + (table?.width ?? 0));
        }
        expect(consoleErrors).toEqual([]);
      },
    );

    test("has no serious axe violations, strips shown", async ({ page }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      if (narrow) await page.getByRole("button", { name: "Xem biểu đồ" }).click();
      await expect(page.locator("[data-cr-strips]")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });
  });
}
