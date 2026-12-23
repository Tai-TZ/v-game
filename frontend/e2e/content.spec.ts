import { expect, serveSiteContent, test } from "./fixtures";

/**
 * A sleeping API: every call to it hangs. The campus, a zone and a level still open, from the
 * site's own files, and nobody waits.
 */
for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test(`a zone and its level open while the API sleeps at ${viewport.width}×${viewport.height}`, async ({
    page,
    consoleErrors,
  }) => {
    await page.setViewportSize(viewport);
    await serveSiteContent(page);
    const asked: string[] = [];
    await page.route("**/api/**", (route) => {
      asked.push(new URL(route.request().url()).pathname); // never answered
    });
    const sideways = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    await page.goto("/play/library");
    await expect(page.getByRole("heading", { level: 1, name: "Thư viện" })).toBeVisible();
    await expect(page.locator("[data-level]")).toHaveCount(4);
    expect(await sideways()).toBe(0);

    await page.getByRole("link", { name: "Vào màn Thôi bịa điều luật" }).click();
    await expect(page.locator("#wb-bench-title")).toBeVisible();
    expect(await sideways()).toBe(0);

    // Woken on the way in; the content itself was never asked of it.
    expect(asked).toContain("/api/health");
    expect(asked.filter((path) => /^\/api\/(zones|levels|blocks)/.test(path))).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test("a zone that does not exist says so at once while the API sleeps", async ({ page }) => {
  await serveSiteContent(page);
  await page.route("**/api/**", () => undefined);
  await page.goto("/play/khong-co");
  await expect(
    page.getByRole("heading", { level: 1, name: "Không tìm thấy khu này" }),
  ).toBeVisible();
});
