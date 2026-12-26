import { bundleReport, expect, mockApi, mockWorkbenchApi, test, textBox } from "./fixtures";

test("landing page loads without any three.js or scene chunk", async ({ page, consoleErrors }) => {
  await mockApi(page);
  const requested: string[] = [];
  page.on("request", (request) => requested.push(new URL(request.url()).pathname));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("© 2026 Tai Thanh Nguyen");
  await page.waitForLoadState("networkidle");

  expect(bundleReport.threeChunks.length).toBeGreaterThan(0);
  const forbidden = new Set([...bundleReport.threeChunks, ...bundleReport.sceneChunks]);
  const loaded = requested.filter((pathname) => forbidden.has(pathname.replace(/^\//, "")));
  expect(loaded).toEqual([]);
  // Vietnamese text must come from the vietnamese subset, not the 72 kB latin-ext one.
  expect(requested.filter((pathname) => pathname.includes("latin-ext"))).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("the closing call opens the first level", async ({ page, consoleErrors }) => {
  await mockWorkbenchApi(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Vào màn đầu tiên" }).click();
  await expect(page).toHaveURL("/play/library/grounded-citation");
  await expect(page.getByRole("heading", { level: 1, name: "Thôi bịa điều luật" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("an unknown address has a title of its own and a way into the campus", async ({
  page,
  consoleErrors,
}) => {
  await mockApi(page);
  await page.goto("/khong-co-trang-nay");
  await expect(page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" })).toBeVisible();
  await expect(page).toHaveTitle("Không tìm thấy trang · V-Game");
  await expect(page.getByRole("link")).toHaveText(["Vào khuôn viên", "Về trang chủ"]);

  await page.getByRole("link", { name: "Vào khuôn viên" }).click();
  await expect(page).toHaveURL("/play");
  await expect(page).toHaveTitle("Khuôn viên · V-Game");
  await expect(page.getByRole("button", { name: "Các khu" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test.describe("landing page at 375 px", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("gives a section heading the whole width of the phone", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    const headings = page.locator("[data-section-heading]");
    await expect(headings).toHaveCount(4);
    for (const heading of await headings.all()) {
      const { left, lines } = await textBox(heading);
      expect(left - ((await heading.boundingBox())?.x ?? 0)).toBeLessThan(1);
      expect(lines).toBeLessThanOrEqual(2);
    }
  });

  test("keeps the demo's empty result small until a run fills it", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    const result = page.locator("#ca-truc [aria-live]");
    const height = async () => (await result.boundingBox())?.height ?? Infinity;
    await expect(result).toHaveText("Kết quả chạy sẽ hiện ở đây.");
    expect(await height()).toBeLessThan(100);

    await page.getByRole("radio", { name: "Bịa ra một điều khoản" }).check();
    await page.getByRole("button", { name: "Chạy agent" }).click();
    await expect(
      result.getByRole("heading", { name: "Lần chạy 1: không truy xuất" }),
    ).toBeVisible();
    expect(await height()).toBeGreaterThan(200);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
});
