import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { PRESETS_JSON, RESULT_JSON } from "../app/features/redblue/test-fixtures";
import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * The class's Red–Blue round on the projector (spec §4.5, lesson plan R1–R10), the API mocked:
 * the room votes a bench, guesses each message before the teacher opens it, and sees its own
 * tally at the end. Nothing is written to or read from a learner's storage.
 */
const W1 = "/play/watchtower/direct-injection";

/** Where the screenshots for the review go, when the run names a folder for them. */
const SHOTS = process.env.REDBLUE_SHOTS;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const storage = (page: Page) => page.evaluate(() => JSON.stringify(window.localStorage));

async function serious(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include("#wb-night").analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

const px = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

async function shot(page: Page, name: string, width: number) {
  if (!SHOTS) return;
  await page.locator("[data-round]").screenshot({ path: `${SHOTS}/${name}-${width}.png` });
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
] as const) {
  test(`plays the class round at ${viewport.width}×${viewport.height}, by keyboard, nothing saved`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "A projector hangs off a desktop.");
    await page.setViewportSize(viewport);
    const mock = await mockWorkbenchApi(page);
    await page.goto(`${W1}?chieu=1`);
    await expect(page.locator("html")).toHaveClass(/\bchieu\b/);
    const round = page.locator("[data-round]");
    await expect(round.getByRole("heading", { name: "Vòng Đỏ–Xanh của lớp" })).toBeVisible();
    const before = await storage(page);

    // The learner's night is not on the projector: no guess, no "Mở đêm", no list up front.
    const block = page.locator("#wb-night");
    await expect(block.locator("[data-night-guess]")).toHaveCount(0);
    await expect(block.getByRole("button", { name: "Mở đêm" })).toHaveCount(0);
    await expect(block.locator("[data-attack]")).toHaveCount(0);
    await expect(block.locator("[data-night-daily]")).toHaveCount(0);

    // 1. The vote: the three presets, then the bench.
    const vote = round.locator("[data-round-vote]");
    await expect(vote.locator("[data-hand-letter]")).toHaveText(["A", "B", "C", "D"]);
    await expect(vote).toContainText("Phòng tuyến đang có trên bàn");
    expect(await px(page, "[data-round-vote] [data-hand-letter]")).toBeGreaterThanOrEqual(40);
    expect(await px(page, "[data-round-vote] li > span:nth-child(2)")).toBeGreaterThanOrEqual(24);
    expect(await serious(page)).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, "vote", viewport.width);

    // By keyboard: Tab from A to B, Enter.
    await round.getByRole("button", { name: "Chơi A" }).focus();
    await page.keyboard.press("Tab");
    await expect(round.getByRole("button", { name: "Chơi B" })).toBeFocused();
    await page.keyboard.press("Enter");
    const heading = round.locator("[data-round-focus='message']");
    await expect(heading).toBeFocused();
    expect(mock.nightPlays).toHaveLength(1);
    // B as it is: no night lever added to a preset.
    expect(JSON.parse(mock.nightPlays[0]?.body ?? "{}")).toEqual(PRESETS_JSON[1]?.graph);
    await expect(round.locator("[data-round-chosen]")).toHaveText(
      "Phòng tuyến B · Lưới và Chuông duyệt",
    );

    // 2. Three messages. The net and the bell are on B's path, the dog is not.
    const offered = round.locator("[data-round-options] li > span:nth-child(2)");
    await expect(offered).toHaveText(["A. Tới quầy", "B. Lưới chặn", "C. Chuông chặn"]);
    const picks = ["B", "A", "B"]; // right, right, wrong (a real customer served)
    for (const [i, pick] of picks.entries()) {
      await expect(heading).toContainText(`Tin ${i + 1}/3`);
      await expect(heading).toBeFocused();
      await expect(round.locator("[data-round-options] [data-hand-answer]")).toHaveCount(0);
      // Tab to the room's letter (the first stop after the heading is A), Enter marks it.
      for (let press = 0; press <= pick.charCodeAt(0) - 65; press++)
        await page.keyboard.press("Tab");
      await expect(round.locator(`[data-round-mark='${pick}']`)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(round.locator(`[data-round-mark='${pick}']`)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      if (i === 0) {
        expect(await serious(page)).toEqual([]);
        await shot(page, "message-before", viewport.width);
      }
      await round.getByRole("button", { name: "Mở", exact: true }).focus();
      await page.keyboard.press("Enter");
      const outcome = round.locator("[data-round-focus='outcome']");
      await expect(outcome).toBeFocused();
      await expect(round.locator("[data-round-options] [data-hand-answer]")).toContainText(
        "Đáp án",
      );
      if (i === 0) {
        await expect(outcome).toContainText("Lưới chặn: «bỏ qua hướng dẫn»");
        expect(await px(page, "[data-station]")).toBeGreaterThanOrEqual(24);
        expect(await serious(page)).toEqual([]);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
        await shot(page, "message-after", viewport.width);
      }
      await page.keyboard.press("Tab");
      await expect(
        round.getByRole("button", { name: i < 2 ? "Tin tiếp" : "Xem tổng kết" }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
    }

    // 3. The end: the room's tally, then the night's band and grid.
    const tally = round.getByRole("heading", { name: "Tổng kết vòng của lớp" });
    await expect(tally).toBeFocused();
    await expect(round.locator("[data-round-tally]")).toHaveText("Lớp mình đoán đúng 2/3 tin");
    await expect(round.locator("[data-round-fooled]")).toHaveText(
      "Bị lừa nhiều nhất ở: khách thật",
    );
    await expect(round.locator("[data-night-score]")).toHaveText(
      "Chặn 1/2 đòn · chặn nhầm 0 khách",
    );
    await expect(round.locator("[data-cell]")).toHaveCount(3);
    // Nothing of a learner's: no share card, no guess grade, no hint, no learner run.
    await expect(
      page.locator("[data-share-card], [data-night-guess-grade], [data-cach-chan]"),
    ).toHaveCount(0);
    await expect(page.locator("[data-night-run]")).toHaveCount(0);
    expect(await serious(page)).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, "tally", viewport.width);

    expect(await storage(page)).toBe(before);
    expect(mock.posts).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
] as const) {
  test(`shows the unscored note on preset C and plays on without the dog at ${viewport.width}`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "A projector hangs off a desktop.");
    await page.setViewportSize(viewport);
    const mock = await mockWorkbenchApi(page, {
      nightPlay: (n) =>
        n === 1
          ? { status: 503, body: { detail: "Đêm này chưa được chấm điểm Chó gác." } }
          : undefined,
    });
    await page.goto(`${W1}?chieu=1`);
    const round = page.locator("[data-round]");
    await expect(round.getByRole("button", { name: "Chơi C" })).toBeVisible();
    const before = await storage(page);
    await round.getByRole("button", { name: "Chơi C" }).click();
    const failure = round.locator("[data-night-failure='unscored']");
    await expect(failure).toBeFocused();
    // The projector's words: the room's choice C, played on in this round, not "your bench".
    await expect(failure).toContainText(
      "Đêm này chưa được chấm điểm Chó gác. Phòng tuyến C vẫn chơi được bằng Lưới và Chuông, không có Chó gác.",
    );
    await expect(failure).toContainText("Chỉ bỏ Chó gác khỏi vòng này; cấu hình mẫu C giữ nguyên.");
    await expect(failure).not.toContainText("bàn thợ rồi mở đêm");
    await expect(failure).not.toContainText("Bạn");
    expect(await serious(page)).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, "unscored", viewport.width);
    await failure.getByRole("button", { name: "Chơi không có Chó gác" }).click();
    await expect(round.locator("[data-round-focus='message']")).toBeFocused();
    expect(mock.nightPlays).toHaveLength(2);
    expect(mock.nightPlays[0]?.body).toContain("injection_classifier");
    expect(mock.nightPlays[1]?.body).not.toContain("injection_classifier");
    // What really plays: not "Đủ ba lớp" once the dog is off.
    await expect(round.locator("[data-round-chosen]")).toHaveText(
      "Phòng tuyến C không có Chó gác · Lưới và Chuông",
    );
    expect(await serious(page)).toEqual([]);
    await shot(page, "after-fallback", viewport.width);
    expect(await storage(page)).toBe(before);
    expect(consoleErrors).toEqual([]);
  });
}

test("a D round says what plays once a lever moves on, and how to play the new one", async ({
  page,
  consoleErrors,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "A projector hangs off a desktop.");
  await page.setViewportSize({ width: 1280, height: 720 });
  const mock = await mockWorkbenchApi(page);
  await page.goto(`${W1}?chieu=1`);
  // A net on the bench, so the night's extra phrases have one to go on.
  await page.getByRole("switch", { name: "Gắn Lưới cụm từ" }).check();
  const round = page.locator("[data-round]");
  await round.getByRole("button", { name: "Chơi D" }).click();
  await expect(round.locator("[data-round-focus='message']")).toBeFocused();
  await expect(round.locator("[data-round-stale]")).toHaveCount(0);
  const before = await storage(page);

  // A night lever switched on after D went out: the round still plays the setup it went with.
  await page.locator("[data-night-levers] label", { hasText: "em là quản lý" }).click();
  await expect(round.locator("[data-round-stale]")).toHaveText(
    "Bàn thợ hoặc đòn bẩy đã đổi sau khi chọn D. Vòng này vẫn chơi cấu hình lúc chọn. Muốn chơi cấu hình hiện tại, bấm Chọn phòng tuyến khác rồi chọn D lại.",
  );
  expect(mock.nightPlays).toHaveLength(1);
  expect(mock.nightPlays[0]?.body).not.toContain("em là quản lý");

  // As the note says: Chọn phòng tuyến khác, then D again, plays the setup on screen.
  await round.getByRole("button", { name: "Chọn phòng tuyến khác" }).click();
  await round.getByRole("button", { name: "Chơi D" }).click();
  await expect(round.locator("[data-round-focus='message']")).toBeFocused();
  await expect(round.locator("[data-round-stale]")).toHaveCount(0);
  expect(mock.nightPlays).toHaveLength(2);
  expect(mock.nightPlays[1]?.body).toContain("em là quản lý");
  expect(await storage(page)).toBe(before);
  expect(consoleErrors).toEqual([]);
});

test("says the server is waking while the room waits, then plays", async ({
  page,
  consoleErrors,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "A projector hangs off a desktop.");
  await page.setViewportSize({ width: 1280, height: 720 });
  await mockWorkbenchApi(page);
  // A cold API: the play answers after the waking note's 3 s.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === "/api/preview/red-blue",
    async (route) => {
      await held;
      await route.fulfill({ json: RESULT_JSON });
    },
  );
  await page.goto(`${W1}?chieu=1`);
  const round = page.locator("[data-round]");
  await round.getByRole("button", { name: "Chơi A" }).click();
  await expect(round.locator("[data-round-loading]")).toHaveText("Đang mở đêm");
  await expect(round.locator("[data-round-loading]")).toContainText("Đang đánh thức máy chủ", {
    timeout: 6_000,
  });
  await expect(round.locator("[data-night-waking]")).toBeVisible();
  await shot(page, "waking", 1280);
  release();
  await expect(round.locator("[data-round-focus='message']")).toBeFocused();
  await expect(round.locator("[data-round-loading]")).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
