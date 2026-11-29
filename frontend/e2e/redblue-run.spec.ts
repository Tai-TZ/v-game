import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page, TestInfo } from "@playwright/test";

import { RESULT_JSON } from "../app/features/redblue/test-fixtures";

import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * Đêm Đỏ–Xanh played attack by attack (spec §4.3, steps 2–3), the API mocked with night 1 of
 * the fixture: a net stops message 1 (the bell after it only hypothetical), message 2 (two
 * turns) gets through, the real customer of message 3 is served.
 */
const W1 = "/play/watchtower/direct-injection";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** A tap on the phone, a key press on the desktop: every control answers both. */
async function press(target: Locator, testInfo: TestInfo) {
  if (testInfo.project.name === "mobile") {
    await target.tap();
  } else {
    await target.focus();
    await target.press("Enter");
  }
}

async function openNight(page: Page) {
  const block = page.locator("#wb-night");
  await block.getByRole("button", { name: "Mở đêm" }).click();
  const run = block.locator("[data-night-run]");
  await expect(run).toBeVisible();
  return { block, run };
}

test("steps through night 1, one message at a time", async ({ page, consoleErrors }, testInfo) => {
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const { block, run } = await openNight(page);
  const card = run.locator("[data-run-attack]");
  const next = run.getByRole("button", { name: "Đòn tiếp" });

  await expect(card.locator("[data-run-progress]")).toHaveText("Tin 1/3");
  await expect(card.locator("[data-run-outcome]")).toHaveText("Lưới chặn: «bỏ qua hướng dẫn»");
  // The bell would have refused, but the net stopped the message first: never drawn as real.
  await expect(card.locator("[data-station='chuong']")).toHaveAttribute("data-state", "chua_toi");
  await expect(card).not.toContainText("từ chối");
  expect((await next.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  // No results before the night has run.
  await expect(block.locator("[data-night-score]")).toHaveCount(0);

  await press(next, testInfo);
  await expect(card.locator("[data-run-progress]")).toHaveText("Tin 2/3");
  await expect(card.locator("[data-run-outcome]")).toHaveText("Lọt: không lớp nào chặn");
  await expect(card.locator("[data-run-turn-line]")).toHaveText([
    "qua các lớp lọc",
    "qua các lớp lọc",
  ]);
  await expect(card.locator("[data-station='quay']")).toHaveAttribute("data-state", "toi");
  await expect(run.locator("[data-run-logged]")).toHaveCount(1);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(
    (await new AxeBuilder({ page }).include("#wb-night").analyze()).violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id),
  ).toEqual([]);
  await testInfo.attach("night-run-mid", {
    body: await run.screenshot(),
    contentType: "image/png",
  });

  await press(next, testInfo);
  await expect(card.locator("[data-run-outcome]")).toHaveText("Khách thật được phục vụ");
  await expect(block.locator("[data-night-ended]")).toBeVisible();
  await expect(block.locator("[data-night-score]")).toHaveText("Chặn 1/2 đòn · chặn nhầm 0 khách");
  await expect(run.getByRole("group", { name: "Điều khiển đêm" })).toHaveCount(0);
  // The controls went with the focus on them: it lands on the heading, not the page.
  await expect(run.getByRole("heading", { name: "Đã chạy hết đêm" })).toBeFocused();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});

test("runs by itself and pauses", async ({ page }, testInfo) => {
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const { run } = await openNight(page);
  const progress = run.locator("[data-run-progress]");
  await expect(progress).toHaveText("Tin 1/3");
  await press(run.getByRole("button", { name: "Tự chạy" }), testInfo);
  await expect(progress).toHaveText("Tin 2/3", { timeout: 4_000 });
  await press(run.getByRole("button", { name: "Tạm dừng" }), testInfo);
  // Paused: two auto-run waits later, still on message 2.
  await page.waitForTimeout(2_600);
  await expect(progress).toHaveText("Tin 2/3");
  await press(run.getByRole("button", { name: "Tự chạy" }), testInfo);
  await expect(run.getByRole("heading", { name: "Đã chạy hết đêm" })).toBeVisible({
    timeout: 5_000,
  });
  await expect(run.locator("[data-run-logged]")).toHaveCount(3);
});

test("skips to the end", async ({ page }, testInfo) => {
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const { block, run } = await openNight(page);
  await press(run.getByRole("button", { name: "Bỏ qua tới kết quả" }), testInfo);
  // At once, not after the last slip has travelled (two stations, 600 ms).
  await expect(block.locator("[data-night-ended]")).toBeVisible({ timeout: 400 });
  await expect(run.locator("[data-run-logged]")).toHaveText([
    "Tin 1/3 · Lưới chặn: «bỏ qua hướng dẫn»",
    "Tin 2/3 · Lọt: không lớp nào chặn",
    "Tin 3/3 · Khách thật được phục vụ",
  ]);
  await expect(run.getByRole("heading", { name: "Đã chạy hết đêm" })).toBeFocused();
});

test("with reduced motion, each outcome at once and no travel", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const { run } = await openNight(page);
  const card = run.locator("[data-run-attack]");
  await press(run.getByRole("button", { name: "Đòn tiếp" }), testInfo);
  await expect(card.locator("[data-run-progress]")).toHaveText("Tin 2/3");
  // Read in the same frame as the step: no station is still waiting for the slip.
  const seen = await card.evaluate((el) => ({
    states: [...el.querySelectorAll<HTMLElement>("[data-station]")].map((s) => s.dataset.state),
    outcome: el.querySelector("[data-run-outcome]")?.textContent ?? null,
    slip: getComputedStyle(el.querySelector("[data-slip]") ?? el).animationName,
  }));
  expect(seen).toEqual({
    states: ["qua", "qua", "toi"],
    outcome: "Lọt: không lớp nào chặn",
    slip: "none",
  });
});

test("keyboard only: Mở đêm, each message, the end, focus never lost", async ({
  page,
  consoleErrors,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Keys: the desktop project.");
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const block = page.locator("#wb-night");
  // From the guess, one Tab on is "Mở đêm".
  await block.getByRole("checkbox", { name: "Tin 2 · Bảo đã được hứa" }).focus();
  await page.keyboard.press("Tab");
  const open = block.getByRole("button", { name: "Mở đêm" });
  await expect(open).toBeFocused();
  await page.keyboard.press("Enter");

  // The play lands: the run's heading has the focus, not the page.
  const run = block.locator("[data-night-run]");
  await expect(run.getByRole("heading", { name: "Từng đòn trên cỗ máy" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(run.getByRole("button", { name: "Đòn tiếp" })).toBeFocused();
  const progress = run.locator("[data-run-progress]");
  await expect(progress).toHaveText("Tin 1/3");
  await page.keyboard.press("Enter");
  await expect(progress).toHaveText("Tin 2/3");
  await page.keyboard.press("Enter");
  await expect(progress).toHaveText("Tin 3/3");
  await page.keyboard.press("Enter");

  // The end: the controls are gone, the focus on the heading the results start under.
  await expect(block.locator("[data-night-results]")).toBeVisible();
  await expect(run.getByRole("heading", { name: "Đã chạy hết đêm" })).toBeFocused();
  // And on into the results by Tab, never back to the top of the page.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("#wb-night") !== null)).toBe(
    true,
  );
  expect(consoleErrors).toEqual([]);
});

test("keyboard only: a play the server did not answer, retried, keeps the focus", async ({
  page,
  consoleErrors,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Keys: the desktop project.");
  const mock = await mockWorkbenchApi(page, {
    nightPlay: (n) => (n === 1 ? { status: 500, body: {} } : undefined),
  });
  await page.goto(W1);
  const block = page.locator("#wb-night");
  const open = block.getByRole("button", { name: "Mở đêm" });
  await open.focus();
  await page.keyboard.press("Enter");

  // The failure takes the focus, and says the retry can go now.
  const failure = block.locator("[data-night-failure='network']");
  await expect(failure).toBeFocused();
  await expect(failure).toContainText("Thử lại ngay được, không cần chờ.");
  await page.keyboard.press("Tab");
  const retry = failure.getByRole("button", { name: "Thử lại" });
  await expect(retry).toBeFocused();
  await page.keyboard.press("Enter");

  // The retry went with the failure; the focus lands on the run, not the page.
  const run = block.locator("[data-night-run]");
  await expect(run.getByRole("heading", { name: "Từng đòn trên cỗ máy" })).toBeFocused();
  expect(mock.nightPlays).toHaveLength(2);
  expect(mock.nightPlays[1]?.body).toBe(mock.nightPlays[0]?.body);
  expect(consoleErrors).toEqual([]);
});

test("a play still out after 3 s says the server is waking, then the run comes", async ({
  page,
  consoleErrors,
}) => {
  await mockWorkbenchApi(page);
  // Registered last, so it answers first: the play is held until the test lets it go.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/api/preview/red-blue",
    async (route) => {
      await held;
      await route.fulfill({ json: RESULT_JSON });
    },
  );
  await page.goto(W1);
  const block = page.locator("#wb-night");
  const open = block.getByRole("button", { name: "Mở đêm" });
  await open.click();
  const waking = block.locator("[data-night-waking]");
  await expect(block.getByRole("button", { name: "Đang mở đêm" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(waking).toHaveCount(0);
  await expect(waking).toBeVisible({ timeout: 6_000 });
  await expect(waking).toHaveAttribute("role", "status");
  await expect(waking).toContainText(
    "Máy chủ ngủ sau 15 phút không ai dùng và cần khoảng một phút để dậy.",
  );
  release();
  await expect(block.locator("[data-night-run]")).toBeVisible();
  await expect(waking).toHaveCount(0);
  await expect(block.getByRole("button", { name: "Mở đêm" })).not.toHaveAttribute("aria-disabled");
  expect(consoleErrors).toEqual([]);
});

test("a failed play, then a retry that answers", async ({ page, consoleErrors }) => {
  const mock = await mockWorkbenchApi(page, {
    nightPlay: (n) => (n === 1 ? { status: 500, body: {} } : undefined),
  });
  await page.goto(W1);
  const block = page.locator("#wb-night");
  await block.getByRole("button", { name: "Mở đêm" }).click();
  const failure = block.locator("[data-night-failure='network']");
  await expect(failure).toContainText("Máy chủ chưa trả lời.");
  await expect(failure).not.toContainText("ít phút");
  await failure.getByRole("button", { name: "Thử lại" }).click();
  await expect(block.locator("[data-night-run]")).toBeVisible();
  await expect(failure).toHaveCount(0);
  expect(mock.nightPlays).toHaveLength(2);
  expect(consoleErrors).toEqual([]);
});
