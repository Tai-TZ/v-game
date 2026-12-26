import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockApi, test } from "./fixtures";

/**
 * Chợ model · Ghi ray (model-routing.md): a 0-call simulation in its own lazy chunk. It must open
 * with the API asleep, fit both widths, and take a learner from the incident to 3 stars. What only
 * a browser can tell is here too: the size of what one presses, and whether the wagons slide.
 */
const LEVEL = "/play/market/model-routing";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const summary = (page: Page) => page.locator("[data-mr-summary]");
const track = (page: Page, id: string) => page.locator(`[data-mr-ray="${id}"]`);
const tools = (page: Page, id: string) =>
  track(page, id).getByRole("switch", { name: "Dụng cụ tra cứu" });

/** Hint 3's settings, reached the way a learner would. */
async function solve(page: Page) {
  await page.getByLabel("Model nhỏ đọc rồi ghi").check();
  await page.getByLabel("Phải chắc từ").fill("75");
  await track(page, "phan_loai").getByLabel("Nhỏ").check();
  await track(page, "tom_tat").getByLabel("Vừa").check();
  await track(page, "tra_tinh").getByLabel("Vừa").check();
  await tools(page, "tra_tinh").check();
  await tools(page, "con_lai").check();
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`the routing level at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("opens with every API call aborted, on the story's incident", async ({ page }) => {
      const asked: string[] = [];
      await page.route("**/api/**", (route) => {
        asked.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.goto(LEVEL);
      await expect(page.getByRole("heading", { level: 1, name: "Ghi ray" })).toBeVisible();
      await expect(page.locator('[data-mr-car="1"]')).toHaveAttribute("data-state", "doan");
      await expect(summary(page)).toContainText("8/12 việc đúng");
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("goes from the incident to 3 stars, within the width and accessible", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      await solve(page);
      await expect(summary(page)).toHaveText(
        "12/12 việc đúng, trung bình 45,5 xu mỗi việc, 0 việc quá hạn, 0 việc ghi nhầm ray.",
      );
      await page.locator('[data-mr-task="9"]').getByRole("button").click();
      await expect(page.getByRole("heading", { name: "Mở việc 9" })).toBeFocused();
      await expect(page.getByRole("heading", { name: "Mở việc 9" })).toBeInViewport();
      await page.getByRole("button", { name: "Chấm trên 3 kệ ẩn" }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveAttribute("data-ops-stars", "3");
      await page.getByRole("button", { name: "Lật mặt sau" }).click();

      expect(await sideways(page)).toBe(0);
      const small = await page
        .locator("[data-sim-page] :is(label:has(input), input[type=range], button)")
        .evaluateAll((nodes) =>
          nodes
            .filter((node) => node.getBoundingClientRect().height < 44)
            .map((node) => node.textContent),
        );
      expect(small, "shorter than 44 px").toEqual([]);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
      expect(consoleErrors).toEqual([]);

      await page.goto("/play/market");
      await expect(page.getByRole("link", { name: "Vào màn Ghi ray" })).toHaveAttribute(
        "href",
        LEVEL,
      );
      expect(await sideways(page)).toBe(0);
    });
  });
}

test("slides a wagon to its new track, unless the learner asked for less motion", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(LEVEL);
  const car = page.locator('[data-mr-car="5"]');
  const moving = () => car.evaluate((node) => getComputedStyle(node).transitionProperty);
  const height = async () => (await car.boundingBox())?.y ?? NaN;
  expect(await moving()).toContain("transform");

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await moving()).toBe("none");
  const before = await height();
  await page.getByLabel("Model nhỏ đọc rồi ghi").check();
  await expect(car).toHaveAttribute("data-ray", "tra_tinh");
  expect(Math.abs((await height()) - before)).toBeGreaterThan(10);
});
