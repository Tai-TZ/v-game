import { closed, expect, mockApi, seedDetail, test } from "./fixtures";

test.describe("zone page", () => {
  test("lists the library's four levels in order, each with a way into its workbench", async ({
    page,
    consoleErrors,
  }) => {
    await mockApi(page);
    await page.goto("/play/library");

    await expect(page.getByRole("heading", { level: 1, name: "Thư viện" })).toBeVisible();
    // The levels, without the warm-up rows that sit before L1 and L3 (plan v0.7 4.5). The fourth is
    // the intake room, a simulation (library-intake design).
    const levels = page.locator("main ol > li[data-level]");
    await expect(levels).toHaveCount(4);
    await expect(levels.getByRole("heading", { level: 2 })).toHaveText([
      "Thôi bịa điều luật",
      "Lược dao chunk",
      "Hỏi bằng số điều",
      "Cổng nạp liệu",
    ]);
    await expect(levels.nth(2).getByText("Sự cố", { exact: true })).toBeVisible();
    await expect(levels.nth(0).getByText("Sự cố", { exact: true })).toHaveCount(0);
    const enter = levels.getByRole("link", { name: /^Vào màn / });
    await expect(enter).toHaveCount(4);
    await expect(enter.nth(0)).toHaveAttribute("href", "/play/library/grounded-citation");
    await expect(enter.nth(2)).toHaveAccessibleName("Vào màn Hỏi bằng số điều");
    await expect(enter.nth(3)).toHaveAttribute("href", "/play/library/library-intake");
    await expect(enter.nth(3)).toHaveAccessibleName("Vào màn Cổng nạp liệu");
    await expect(levels.nth(3)).toHaveAttribute("data-level", "library-intake");

    await page.getByRole("main").getByRole("link", { name: "Về khuôn viên" }).click();
    await expect(page).toHaveURL(/\/play\?at=library$/);
    await expect(page.locator("canvas")).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("shows a coming-soon zone as locked", async ({ page }) => {
    await mockApi(page, closed("market"));
    await page.goto("/play/market");
    await expect(page.getByRole("heading", { level: 1, name: "Chợ model" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Khu này sắp mở" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Đang xây" })).toHaveCount(0);
  });

  test("explains an unknown zone", async ({ page }) => {
    await mockApi(page);
    await page.goto("/play/abc");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy khu này" }),
    ).toBeVisible();
    await expect(page.getByText("Đường dẫn không khớp khu nào trong khuôn viên.")).toBeVisible();
  });

  test("shows an API error with a retry that recovers", async ({ page }) => {
    let fail = true;
    await mockApi(page, { detail: (id) => (fail ? { status: 500 } : seedDetail(id)) });
    await page.goto("/play/library");
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("button", { name: "Thử lại" })).toBeVisible();

    fail = false;
    await alert.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Thư viện" })).toBeVisible();
  });
});

test.describe("the zone page at 375 px", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("keeps the way back on one line, the theme button down to its icon", async ({ page }) => {
    await mockApi(page);
    await page.goto("/play/library");
    const header = page.locator("header").first();
    const back = header.getByRole("link", { name: "Về khuôn viên" });
    const box = await back.boundingBox();
    // One line of text inside a 44 px control; a wrapped label grows past it.
    expect(box?.height ?? 0).toBeLessThanOrEqual(44);
    const theme = header.getByRole("button", { name: /Đổi giao diện/ });
    const width = (await theme.boundingBox())?.width ?? 0;
    expect(width).toBeLessThanOrEqual(48);
  });

  test("starts the warm-up link on the edge of its card's text", async ({ page }) => {
    await mockApi(page);
    await page.goto("/play/library");
    const row = page.locator("[data-warmup-row]").first();
    // Where the first letter is drawn: the box also holds the padding that used to indent it.
    const textLeft = (selector: string) =>
      row
        .locator(selector)
        .first()
        .evaluate((el) => {
          const text = document.createRange();
          text.selectNodeContents(el);
          return text.getClientRects()[0]?.left ?? NaN;
        });
    expect(Math.abs((await textLeft("a")) - (await textLeft("p")))).toBeLessThan(1);
  });

  test("starts a closing link that wraps on the page's own edge", async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto("/play/library");
    const exits = page.locator("[data-zone-exits]");
    const row = (await exits.boundingBox()) ?? { x: NaN, y: NaN };
    const last = exits.getByRole("link", { name: "Mở sổ ôn" });
    const at = await last.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return { left: text.getBoundingClientRect().left, top: el.getBoundingClientRect().top };
    });
    // It did wrap: at this width the three links take two lines.
    expect(at.top).toBeGreaterThan(row.y + 40);
    expect(Math.abs(at.left - row.x)).toBeLessThan(1);
  });
});

test("downloads this browser's session data as a CSV named by its code", async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() =>
    window.localStorage.setItem(
      "vg.history.v1.grounded-citation",
      JSON.stringify({
        runs: [
          {
            body: "{}",
            at: 1,
            stars: 1,
            tokens: 900,
            budget: 15000,
            cases: [{ n: 1, role: "visible", passed: true }],
          },
        ],
      }),
    ),
  );
  await page.goto("/play/library");
  // Few people need it, so it waits folded under its heading.
  const heading = page.locator("[data-session-export] summary");
  const button = page.getByRole("button", { name: "Tải dữ liệu buổi học" });
  await expect(heading).toHaveText("Dữ liệu buổi học của bạn");
  await expect(button).toBeHidden();
  await heading.click();
  const download = page.waitForEvent("download");
  await button.click();
  const file = await download;
  const code = await page.evaluate(() => window.localStorage.getItem("vg.session.v1"));
  expect(file.suggestedFilename()).toBe(`v-game-${code}.csv`);
  const path = await file.path();
  const { readFileSync } = await import("node:fs");
  const csv = readFileSync(path, "utf8");
  expect(csv.split("\n")[0]).toBe(
    "code,level,kind,at,stars,tokens,budget,passed,cases,why,next,hint_target,star,hint_n,principle,right",
  );
  expect(csv).toContain(`${code},grounded-citation,run,1,1,900,15000,1,1`);
  // The code is copied onto a paper test by hand: folding the rest away must not hide it.
  await heading.click();
  await expect(button).toBeHidden();
  await expect(page.getByText(code ?? "", { exact: true })).toBeVisible();
});
