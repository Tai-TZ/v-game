import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * A sleeping API whose host refuses the proxied call (429, no JSON): the page says so, loads by
 * itself once the API answers, and asks for no click.
 */
for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test(`a level waits out a sleeping API at ${viewport.width}×${viewport.height}`, async ({
    page,
    consoleErrors,
  }) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    await mockWorkbenchApi(page);
    let asleep = true;
    await page.route("**/api/levels/*", (route) =>
      asleep ? route.fulfill({ status: 429, body: "" }) : route.fallback(),
    );
    await page.goto("/play/library/grounded-citation");
    const card = page.locator("[data-api-waking]");
    await expect(card).toContainText("Máy chủ đang thức dậy");
    await expect(page.getByRole("button", { name: "Thử lại" })).toHaveCount(0);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(over).toBe(0);
    asleep = false;
    await page.clock.fastForward(15_000);
    await expect(page.locator("#wb-bench-title")).toBeVisible();
    await expect(card).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });
}
