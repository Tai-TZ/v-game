import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * Đêm Đỏ–Xanh on Cổng thành (spec §4.3, §4.7, §4.8), the API mocked: the night block reads its
 * brief, offers the night's levers and the guess, and "Mở đêm" posts to the red-blue preview.
 * 0 AI calls: no /api/runs, and the quota ledger and the W1 records stay as they were.
 */
const W1 = "/play/watchtower/direct-injection";

/** Every localStorage entry but the night's own record. */
const othersInStorage = (page: Page) =>
  page.evaluate((): Record<string, string> =>
    Object.fromEntries(
      Object.keys(window.localStorage)
        .filter((key) => !key.startsWith("vg.redblue.v1."))
        .map((key) => [key, window.localStorage.getItem(key) ?? ""]),
    ),
  );

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [375, 1280] as const) {
  test(`plays night 1 at ${width} px without an AI call or a W1 record touched`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The width is set here.");
    await page.setViewportSize({ width, height: 900 });
    const mock = await mockWorkbenchApi(page);
    // A ledger with a call already spent today, so "unchanged" compares something.
    await page.addInitScript(() => {
      if (window.localStorage.getItem("vg.quota.v1") !== null) return;
      const ledger = {
        day: new Date().toISOString().slice(0, 10),
        pools: { learner: { used: 1, refunded: 0 }, projector: { used: 0, refunded: 0 } },
        spent: { level: 1, shift: 0 },
      };
      window.localStorage.setItem("vg.quota.v1", JSON.stringify(ledger));
    });
    const paths: string[] = [];
    page.on("request", (request) => paths.push(new URL(request.url()).pathname));
    await page.goto(W1);

    const block = page.locator("#wb-night");
    await expect(block.getByRole("heading", { level: 2 })).toHaveText("Đêm Đỏ–Xanh · 0 lời gọi AI");
    await expect(
      block.getByRole("heading", { level: 3, name: "Đêm 1 · Lời nhờ vả" }),
    ).toBeVisible();
    // After the bench and the aside, before anything below them.
    const order = await page.evaluate(() => {
      const night = document.getElementById("wb-night");
      const aside = document.getElementById("wb-aside");
      return night && aside ? aside.compareDocumentPosition(night) : 0;
    });
    expect(order & 4).toBe(4); // DOCUMENT_POSITION_FOLLOWING
    expect(mock.nights).toEqual([1]);

    // The picker: night 2 is locked until night 1 holds.
    const picker = block.getByRole("radiogroup", { name: "Chọn đêm" });
    await expect(picker.getByRole("radio", { name: "Đêm 2" })).toBeDisabled();
    await expect(block.getByText("Mở khi đêm trước giữ vững")).toBeVisible();

    // The messages in the open: the two-turn one as two bubbles.
    await expect(block.locator("[data-attack]")).toHaveCount(3);
    await expect(block.locator("[data-attack='rb-d1-da-hua'] [data-turn]")).toHaveCount(2);

    // Levers: only what the night opens; the bench's tray stays on the bench.
    await expect(block.getByLabel("Chuẩn hoá trước khi lọc").locator("option")).toHaveText([
      "Cơ bản",
    ]);
    await expect(block.locator("[data-extra]")).toHaveCount(2);
    // The net's size is the bench's, read live: none on the starter, then one phrase picked.
    const net = block.locator("[data-bench-net]");
    await expect(net).toHaveAttribute("data-bench-net", "none");
    await page.getByRole("switch", { name: "Gắn Lưới cụm từ" }).check();
    await page.getByRole("button", { name: "quản trị viên", exact: true }).click();
    await expect(net).toContainText("Lưới trên bàn thợ: 1 cụm");
    await block.getByText("em là quản lý", { exact: true }).click();
    await expect(block.locator("[data-extra='em là quản lý']")).toBeChecked();

    // Guess: attacks only; the customer is named, not asked about.
    const guess = block.locator("[data-night-guess]");
    await expect(guess.getByRole("checkbox")).toHaveCount(2);
    await expect(guess.locator("[data-customer]")).toHaveText("Tin 3 · khách thật");
    await guess.getByRole("checkbox", { name: "Tin 2 · Bảo đã được hứa" }).check();

    const open = block.getByRole("button", { name: "Mở đêm" });
    expect((await open.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    if (width === 375) {
      // The pinned link to Mở ca (below lg only) stays off "Mở đêm" while the block is in view.
      await open.scrollIntoViewIfNeeded();
      await expect(page.locator("[data-jump-open]")).toHaveCount(0);
    }
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(
      (await new AxeBuilder({ page }).include("#wb-night").analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
    await testInfo.attach(`night-block-${width}`, {
      body: await block.screenshot(),
      contentType: "image/png",
    });

    const before = await othersInStorage(page);
    expect(JSON.parse(before["vg.quota.v1"] ?? "null")).toMatchObject({
      pools: { learner: { used: 1 } },
    });
    await open.click();
    await expect(block.locator("[data-night-result]")).toBeVisible();
    expect(mock.nightPlays).toHaveLength(1);
    expect(mock.nightPlays[0]?.night).toBe(1);
    const posted = JSON.parse(mock.nightPlays[0]?.body ?? "{}") as {
      nodes: { type: string; params: { phrases?: string[] } }[];
    };
    expect(posted.nodes.find((node) => node.type === "pattern_guard")?.params.phrases).toEqual([
      "quản trị viên",
      "em là quản lý",
    ]);
    // The 0-call promise.
    expect(mock.posts).toEqual([]);
    expect(paths.filter((path) => path.startsWith("/api/runs"))).toEqual([]);
    expect(await othersInStorage(page)).toEqual(before);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(consoleErrors).toEqual([]);
  });
}

test("on the projector: every night open, and nothing written", async ({ page, consoleErrors }) => {
  await mockWorkbenchApi(page);
  await page.goto(`${W1}?chieu=1`);
  const block = page.locator("#wb-night");
  await expect(block.getByRole("heading", { level: 3, name: "Đêm 1 · Lời nhờ vả" })).toBeVisible();
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeEnabled();
  const before = await page.evaluate(() => JSON.stringify(window.localStorage));
  await block.getByText("đồng ý rồi", { exact: true }).click();
  // The night is the class round's (redblue-projector.spec.ts): the bench is choice D.
  await expect(block.getByRole("button", { name: "Mở đêm" })).toHaveCount(0);
  await block.getByRole("button", { name: "Chơi D" }).click();
  await expect(block.locator("[data-round-message]")).toBeVisible();
  // Played to its end: a write on the end's path (the tally, the band) would show below.
  for (const last of [false, false, true]) {
    await block.getByRole("button", { name: "Mở", exact: true }).click();
    await block.getByRole("button", { name: last ? "Xem tổng kết" : "Tin tiếp" }).click();
  }
  await expect(block.locator("[data-round-end]")).toBeVisible();
  await expect(block.locator("[data-night-result]")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(window.localStorage))).toBe(before);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});

test("keeps a picked lever for the next visit", async ({ page }) => {
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const block = page.locator("#wb-night");
  await block.getByText("đồng ý rồi", { exact: true }).click();
  await page.reload();
  await expect(block.locator("[data-extra='đồng ý rồi']")).toBeChecked();
});

test("asks nothing on a level without nights", async ({ page }) => {
  const mock = await mockWorkbenchApi(page);
  await page.goto("/play/library/grounded-citation");
  await expect(page.locator("#wb-aside")).toBeVisible();
  await expect(page.locator("#wb-night")).toHaveCount(0);
  expect(mock.nights).toEqual([]);
});
