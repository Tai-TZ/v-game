import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, mockWorkbenchApi, sse, test, type WorkbenchMock } from "./fixtures";

// daily-shift §3.4: with a class code set on the server, a run needs it, and nothing else does.

const L1 = "/play/library/grounded-citation";
const L2 = "/play/library/chunk-tuning";
const CODE = "k7pm4xqt";
const MISSING = "Cần mã lớp để chạy AI. Nhập mã giảng viên đưa cho lớp.";
const WRONG = "Mã lớp chưa khớp. Xem lại từng ký tự, hoặc hỏi giảng viên mã đang dùng.";

/** The API of a class whose code is `api.code`; it can change while a page is open. */
async function classApi(page: Page, learnerDaily = 999, events?: (n: number) => string) {
  const api = { code: CODE };
  const mock: WorkbenchMock = await mockWorkbenchApi(page, {
    quota: { learner_daily: learnerDaily, class_code_required: true },
    post: (_, request) => {
      const sent = request.headers()["class-code"];
      if (sent === api.code) return undefined;
      return {
        status: 403,
        body:
          sent === undefined
            ? { detail: MISSING, code: "class_code_missing" }
            : { detail: WRONG, code: "class_code_wrong" },
      };
    },
    // Odd streams answer the samples, even ones the star run they open.
    events: events ?? ((n) => (n % 2 === 1 ? sse.sample() : sse.reference())),
  });
  return { api, mock };
}

const field = (page: Page) => page.getByLabel("Mã lớp", { exact: true });
const open = (page: Page) => page.getByRole("button", { name: "Mở ca", exact: true });
const results = (page: Page) => page.getByRole("heading", { name: "Kết quả ca tối nay" });

test("asks once, and every run after that carries the code", async ({ page, consoleErrors }) => {
  const { mock } = await classApi(page);
  await page.goto(L1);
  // As it stands on a whiteboard, and the Enter key instead of the button.
  await field(page).fill("K7PM-4XQT");
  await field(page).press("Enter");
  await expect(results(page)).toBeFocused();
  // The samples and the star run they open: two requests, one question.
  expect(mock.posts.map((p) => [p.scope, p.classCode])).toEqual([
    ["mau", CODE],
    [null, CODE],
  ]);
  await expect(field(page)).toHaveCount(0);

  // Another level after a reload: nothing to type, and still the code on the request.
  await page.goto(L2);
  await expect(open(page)).toBeEnabled();
  await expect(page.locator("#wb-quota")).toContainText("Còn");
  await expect(field(page)).toHaveCount(0);
  await open(page).click();
  await expect.poll(() => mock.posts.length).toBeGreaterThan(2);
  expect(mock.posts[2]?.classCode).toBe(CODE);
  expect(consoleErrors).toEqual([]);
});

test("says what is wrong on the field itself, and keeps what was typed", async ({ page }) => {
  const { mock } = await classApi(page);
  await page.goto(L1);
  await expect(field(page)).toHaveAccessibleDescription(/^Lấy mã từ giảng viên/);

  // Nothing typed: nothing is sent, and the field says so and has the focus.
  await open(page).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAccessibleDescription("Nhập mã lớp để mở ca.");
  expect(mock.posts).toEqual([]);

  await field(page).fill("k7pm4xqz");
  await expect(field(page)).toHaveAttribute("aria-invalid", "false");
  await open(page).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAccessibleDescription(WRONG);
  await expect(field(page)).toHaveValue("k7pm4xqz");

  await field(page).press("Backspace");
  await expect(field(page)).toHaveAccessibleDescription(/^Lấy mã từ giảng viên/);
  await field(page).pressSequentially("t");
  await field(page).press("Enter");
  await expect(results(page)).toBeFocused();
});

test("asks again when the class's code has changed, and says why", async ({ page }) => {
  const { api, mock } = await classApi(page);
  await page.goto(L1);
  await field(page).fill(CODE);
  await open(page).click();
  await expect(results(page)).toBeFocused();

  api.code = "newterm2";
  await page.goto(L1);
  await expect(field(page)).toHaveCount(0);
  await open(page).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toHaveAccessibleDescription(
    "Mã lớp đã nhớ trên trình duyệt này không còn đúng. Nhập mã mới của lớp.",
  );
  await field(page).fill("newterm2");
  await open(page).click();
  await expect(results(page)).toBeFocused();
  expect(mock.posts.at(-1)?.classCode).toBe("newterm2");
});

test("sends a refused variant again on Enter, not a whole shift (N16)", async ({ page }) => {
  // The worked example is open already, as after a few tries, and the samples fail, so there is
  // something to help with.
  await page.addInitScript(() => {
    const opened = { opened: 3, looked: true };
    window.localStorage.setItem(
      "vg.hints.v1.grounded-citation",
      JSON.stringify({ targets: { s1: opened, s1_source: opened }, log: [] }),
    );
  });
  const { api, mock } = await classApi(page, 4, () => sse.sample(false));
  await page.goto(L1);
  await field(page).fill(CODE);
  await field(page).press("Enter");
  const variant = page.getByRole("button", { name: "Chạy câu biến thể" });
  await expect(variant).toBeVisible();
  await expect(page.locator("#wb-open-button")).toHaveText("Thử 3 câu mẫu");

  const met = () =>
    page.evaluate(() => window.localStorage.getItem("vg.variants.v1.grounded-citation"));
  api.code = "newterm2";
  await variant.click();
  await expect(field(page)).toBeFocused();
  // The ladder is far from the field: the page goes to what it asks for.
  await expect(field(page)).toBeInViewport({ ratio: 1 });
  // Refused, so the case is still to be met.
  expect(await met()).toBeNull();
  await field(page).fill("newterm2");
  await field(page).press("Enter");
  await expect.poll(met).toBe('{"lib-l1-r01":1}');
  expect(mock.posts.map((p) => [p.scope, p.classCode])).toEqual([
    ["mau", CODE],
    ["bien_the", CODE],
    ["bien_the", "newterm2"],
  ]);
});

test("leaves everything free without a code: the recorded run, the bench, its preview", async ({
  page,
}) => {
  const { mock } = await classApi(page);
  await page.goto(L1);
  await expect(field(page)).toBeVisible();
  await page.getByRole("switch", { name: "Gắn Vòm Sao" }).check();
  await expect.poll(() => mock.previews).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Xem lượt đã ghi" }).click();
  await expect(results(page)).toBeFocused();
  expect(mock.posts).toEqual([]);
});

test("covers the code on the projector (lesson plan R8)", async ({ page }) => {
  await classApi(page);
  await page.goto(`${L1}?chieu=1`);
  await field(page).fill(CODE);
  // The browser itself draws dots: the room sees how long the code is, never what it is.
  await expect(field(page)).toHaveAttribute("type", "password");
});

for (const { viewport, from, block } of [
  { viewport: { width: 375, height: 812 }, from: "#wb-class-code", block: "center" },
  // At the bench's title the column beside it is at its own top, and Mở ca is stuck to its foot.
  { viewport: { width: 1280, height: 800 }, from: "#wb-bench-title", block: "start" },
] as const) {
  test(`fits beside Mở ca at ${viewport.width} px, asking and refusing`, async ({ page }) => {
    await page.setViewportSize(viewport);
    // A learner's real share: 3 samples, so the dock is at its tallest.
    await classApi(page, 4);
    await page.goto(L1);
    await expect(field(page)).toBeVisible();
    // Another font wraps the words elsewhere, and the button would move for that alone.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.locator(from).evaluate((el, at) => el.scrollIntoView({ block: at }), block);
    const button = page.locator("#wb-open-button");
    const place = async () => {
      const [input, press] = [await field(page).boundingBox(), await button.boundingBox()];
      if (!input || !press) throw new Error("the field or the button is not drawn");
      return { input, press };
    };
    const before = await place();
    expect(before.input.height).toBeGreaterThanOrEqual(44);
    // Under 16 px, iOS zooms the page in on focus and leaves it there.
    const size = await field(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);

    const clean = async () => {
      const { violations } = await new AxeBuilder({ page }).include("[data-open-dock]").analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    };
    await clean();
    for (const [typed, said] of [
      ["", "Nhập mã lớp để mở ca."],
      ["lớp-ai", "Mã lớp chỉ có chữ không dấu và số. Tắt bộ gõ tiếng Việt rồi nhập lại."],
      ["k7pm4xqz", WRONG],
    ] as const) {
      await field(page).fill(typed);
      await button.click();
      await expect(field(page)).toHaveAccessibleDescription(said);
      // The words change under the field and the focus goes to it; nothing moves on the screen,
      // so a second press lands on the button and not on what is under it.
      expect(await place()).toEqual(before);
      await clean();
    }
  });
}
