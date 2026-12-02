import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { bundleReport, expect, mockApi, test } from "./fixtures";

/**
 * Trạm vận hành · Giờ cao điểm (rush-hour.md): a 0-call simulation in its own lazy chunk. It
 * must open with the API asleep, fit 375 px with the per-minute table as the interface, and
 * re-run on every knob change, the keyboard included.
 */
const LEVEL = "/play/operations/ops-rush-hour";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const cardValue = (page: Page, key: string) =>
  page.locator(`[data-ops-card="${key}"] [data-ops-value]`);

for (const viewport of VIEWPORTS) {
  const narrow = viewport.width < 1024;

  test.describe(`the rush-hour board at ${viewport.width}×${viewport.height}`, () => {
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
      await expect(page.getByRole("heading", { level: 1, name: "Giờ cao điểm" })).toBeVisible();
      await expect(page.locator("[data-ops-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-ops-board] tbody tr")).toHaveCount(10);
      await expect(cardValue(page, "p95")).toHaveText("52,0 s");
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("fits the width with the table first, and re-runs on a keyboard slider move", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      const table = page.locator("[data-ops-board]");
      await expect(table).toBeVisible();
      await expect(table.locator("thead th")).toHaveCount(6);
      expect(await sideways(page)).toBe(0);
      // The table fits its column: nothing inside it scrolls sideways either.
      const fit = await table.evaluate((node) => ({
        inside: node.scrollWidth - node.clientWidth,
        right: node.getBoundingClientRect().right - window.innerWidth,
      }));
      expect(fit.inside).toBeLessThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(0);

      // The starter retries at once and burns the whole daily cap.
      await expect(cardValue(page, "calls")).toHaveText("500");
      const retries = page.getByLabel("Số lần thử lại tối đa", { exact: true });
      await retries.focus();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect(retries).toHaveValue("0");
      await expect(retries).toHaveAttribute("aria-valuetext", "Không thử lại");
      await expect(cardValue(page, "calls")).not.toHaveText("500");
      // The ghost is the run one keypress back (retries at 1), not the opening one.
      await expect(page.locator('[data-ops-card="calls"] [data-ops-before]')).toHaveText(
        /^trước: \d+$/,
      );
      await expect(page.locator('[data-ops-board] tfoot [data-ops-col="retries"]')).toHaveText("0");
      expect(await sideways(page)).toBe(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/OpsLevelPage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test(
      narrow ? "shows the overlay behind Xem biểu đồ" : "shows the overlay beside the table",
      async ({ page, consoleErrors }) => {
        await mockApi(page);
        await page.goto(LEVEL);
        const overlay = page.locator("[data-ops-overlay]");
        const toggle = page.getByRole("button", { name: "Xem biểu đồ" });
        if (narrow) {
          await expect(overlay).toBeHidden();
          await toggle.click();
          await expect(page.getByRole("button", { name: "Ẩn biểu đồ" })).toHaveAttribute(
            "aria-expanded",
            "true",
          );
        } else {
          await expect(toggle).toBeHidden();
        }
        await expect(overlay).toBeVisible();
        await expect(overlay.locator('path[data-ops-rpm="primary"]')).toBeVisible();
        await expect(overlay.locator("line[data-ops-slo]")).toBeAttached();
        await expect(overlay.locator("path[data-ops-retry-wave]")).toBeAttached();
        expect(await sideways(page)).toBe(0);
        if (!narrow) {
          // Beside the table, not under it.
          const table = await page.locator("[data-ops-board]").boundingBox();
          const figure = await overlay.boundingBox();
          expect(figure?.x ?? 0).toBeGreaterThan((table?.x ?? 0) + (table?.width ?? 0));
        }

        // A knob change leaves the last run as a ghost.
        await page.getByLabel("Đánh thức API trước 19:00").check();
        await expect(overlay.locator('[data-ops-ghost="rpm"]')).toBeAttached();
        expect(consoleErrors).toEqual([]);
      },
    );

    test("has no serious axe violations, overlay shown", async ({ page }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      if (narrow) await page.getByRole("button", { name: "Xem biểu đồ" }).click();
      await expect(page.locator("[data-ops-overlay]")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });
  });
}
