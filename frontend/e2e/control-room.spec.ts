import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { bundleReport, expect, mockApi, test } from "./fixtures";

/**
 * Trạm vận hành · Phòng điều khiển (control-room.md): a 0-call simulation in its own lazy chunk.
 * It must open with the API asleep, fit 375 px with the 14-day table as the interface and the
 * strips behind "Xem biểu đồ", and replay the sample on every rule edit, the keyboard included.
 */
const LEVEL = "/play/operations/ops-control-room";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** STARTER on the sample: 4 000 ms and 2 % of 5xx, 5 minutes, no hold. */
const STARTER_COUNT = "15 đợt báo động trên đêm mẫu";

for (const viewport of VIEWPORTS) {
  const narrow = viewport.width < 1280;

  test.describe(`the control room at ${viewport.width}×${viewport.height}`, () => {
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
      await expect(page.getByRole("heading", { level: 1, name: "Phòng điều khiển" })).toBeVisible();
      await expect(page.locator("[data-cr-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-cr-table] tbody tr")).toHaveCount(14);
      await expect(page.locator("[data-cr-count]")).toHaveText(STARTER_COUNT);
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("fits the width with the table first, and replays on a rule added by keyboard", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      const table = page.locator("[data-cr-table]");
      await expect(table).toBeVisible();
      await expect(table.locator("thead th")).toHaveCount(7);
      expect(await sideways(page)).toBe(0);
      const fit = await table.evaluate((node) => ({
        inside: node.scrollWidth - node.clientWidth,
        right: node.getBoundingClientRect().right - window.innerWidth,
      }));
      expect(fit.inside).toBeLessThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(0);

      const count = page.locator("[data-cr-count]");
      await expect(count).toHaveText(STARTER_COUNT);
      // Enter on Thêm luật: a third card, with focus on its first menu.
      await page.getByRole("button", { name: "Thêm luật" }).focus();
      await page.keyboard.press("Enter");
      const third = page.locator('fieldset[data-cr-rule="2"]');
      await expect(third).toBeVisible();
      await expect(third.getByLabel("Metric")).toBeFocused();
      await expect(page.locator('[data-cr-summary-rule="2"]')).toContainText("Lượt hỏi > 400");
      // Its slider to the bottom by keyboard: 10 lượt hỏi per 5 minutes pages all day.
      const slider = third.getByLabel("Ngưỡng");
      await slider.focus();
      await page.keyboard.press("Home");
      await expect(slider).toHaveAttribute("aria-valuetext", "10 lượt/5 phút");
      await expect(count).not.toHaveText(STARTER_COUNT);
      await expect(page.locator('[data-cr-summary] ~ [role="status"]')).toHaveText(
        /^Đã phát lại 14 ngày: \d+ đợt báo động\.$/,
      );
      expect(await sideways(page)).toBe(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/ControlRoomPage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test(
      narrow ? "shows the strips behind Xem biểu đồ" : "shows the strips beside the table",
      async ({ page, consoleErrors }) => {
        await mockApi(page);
        await page.goto(LEVEL);
        const strips = page.locator("[data-cr-strips]");
        const toggle = page.getByRole("button", { name: "Xem biểu đồ" });
        if (narrow) {
          await expect(strips).toBeHidden();
          await toggle.click();
          await expect(page.getByRole("button", { name: "Ẩn biểu đồ" })).toHaveAttribute(
            "aria-expanded",
            "true",
          );
        } else {
          await expect(toggle).toBeHidden();
        }
        await expect(strips).toBeVisible();
        await expect(strips.locator("[data-cr-strip]")).toHaveCount(5);
        await expect(
          strips.locator('[data-cr-strip="p95_ms"] [data-cr-threshold="0"]'),
        ).toBeAttached();
        await expect(strips.locator("[data-cr-episode]").first()).toBeAttached();
        await expect(strips.locator("[data-cr-incident]")).toHaveCount(0);
        expect(await sideways(page)).toBe(0);
        if (!narrow) {
          const table = await page.locator("[data-cr-table]").boundingBox();
          const figure = await strips.boundingBox();
          expect(figure?.x ?? 0).toBeGreaterThan((table?.x ?? 0) + (table?.width ?? 0));
        }
        expect(consoleErrors).toEqual([]);
      },
    );

    test("has no serious axe violations, strips shown", async ({ page }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      if (narrow) await page.getByRole("button", { name: "Xem biểu đồ" }).click();
      await expect(page.locator("[data-cr-strips]")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });
  });
}

/** The learner's own keys: stars, the visit, and the level's grade record. */
const LEARNER_KEYS = ["vg-progress-v1", "vg.visit.v1", "vg.ops.v1.ops-control-room"];

/**
 * STARTER → REFERENCE (config.ts) with the keyboard only: type-ahead letters on the menus (the
 * one menu key that never opens the macOS popup), arrows on the sliders. The cards end as
 * p95 × 1,10, 5xx > 3 %, từ chối > 12 %, số chuỗi > 3.000: the reference's four rules in another
 * order, which the grade does not see.
 */
async function buildReferenceByKeyboard(page: Page) {
  const field = (rule: number, name: string) =>
    page.locator(`fieldset[data-cr-rule="${rule}"] [data-cr-field="${name}"]`);
  const press = async (rule: number, name: string, key: string, times = 1) => {
    await field(rule, name).focus();
    for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
  };
  // Rule 1: P95 > 4.000 ms, 5 phút → so với nền × 1,10, 1 giờ, giữ 1 giờ.
  await press(0, "kind", "S"); // So với nền
  await press(0, "threshold", "Home");
  await press(0, "threshold", "ArrowRight");
  await press(0, "window", "1"); // 1 giờ
  await press(0, "hold", "G", 2); // Giữ 15 phút, then Giữ 1 giờ
  // Rule 2: 5xx > 2 %, 5 phút → 3 %, 1 giờ, giữ 15 phút.
  await press(1, "threshold", "ArrowRight", 2);
  await press(1, "window", "1");
  await press(1, "hold", "G");
  // Rule 3, added by Enter: lượt hỏi → từ chối > 12 %, 1 giờ, giữ 15 phút.
  await page.getByRole("button", { name: "Thêm luật" }).focus();
  await page.keyboard.press("Enter");
  await expect(field(2, "metric")).toBeFocused();
  await page.keyboard.press("T"); // Tỉ lệ từ chối
  await press(2, "threshold", "ArrowRight", 2);
  await press(2, "window", "1");
  await press(2, "hold", "G");
  // Rule 4: lượt hỏi → số chuỗi > 3.000, 5 phút, giữ 15 phút.
  await page.getByRole("button", { name: "Thêm luật" }).focus();
  await page.keyboard.press("Enter");
  await expect(field(3, "metric")).toBeFocused();
  await page.keyboard.press("S"); // Số chuỗi metric
  await press(3, "threshold", "ArrowRight", 10);
  await press(3, "hold", "G");

  const rules = page.locator("[data-cr-summary-rule]");
  await expect(rules).toHaveCount(4);
  await expect(rules.nth(0)).toContainText(
    "P95 thời gian trả lời > nền × 1,10, cửa sổ 1 giờ, giữ 1 giờ",
  );
  await expect(rules.nth(1)).toContainText("Lỗi 5xx > 3 %, cửa sổ 1 giờ, giữ 15 phút");
  await expect(rules.nth(2)).toContainText("Tỉ lệ từ chối > 12 %, cửa sổ 1 giờ, giữ 15 phút");
  await expect(rules.nth(3)).toContainText(
    "Số chuỗi metric > 3.000 chuỗi, cửa sổ 5 phút, giữ 15 phút",
  );
}

for (const viewport of VIEWPORTS) {
  const narrow = viewport.width < 1280;

  test.describe(`grading the control room at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("fails the starter, draws the bands, earns 3 stars by keyboard, and keeps them", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      if (narrow) await page.getByRole("button", { name: "Xem biểu đồ" }).click();
      const strips = page.locator("[data-cr-strips]");
      await expect(strips).toBeVisible();
      await expect(strips.locator("[data-cr-incident]")).toHaveCount(0);
      await expect(page.locator("[data-cr-incidents]")).toHaveCount(0);

      const gradeButton = page.getByRole("button", { name: "Chấm trên 3 đêm ẩn" });
      const result = page.getByRole("heading", { name: "Kết quả trên 3 đêm ẩn" });
      await gradeButton.click();
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("0/3 sao");
      await expect(page.locator('[data-ops-star="1"]')).toHaveAttribute("data-pass", "false");
      await expect(page.locator('[data-ops-diagnosis-line="late"]')).toContainText(
        "bắt đầu kêu sau 16 giờ 10 phút, quá hạn 16 giờ của sự cố này.",
      );
      await expect(page.getByRole("button", { name: "Mở gợi ý 1" })).toBeVisible();
      // The first grade draws the sample's incidents, and lists them for the table.
      await expect(strips.locator("[data-cr-incident]")).toHaveCount(3);
      await expect(page.locator("[data-cr-incident-item]")).toHaveCount(3);

      await buildReferenceByKeyboard(page);
      await expect(page.locator("[data-ops-stale]")).toBeVisible();
      await gradeButton.focus();
      await page.keyboard.press("Enter");
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("3/3 sao");
      await expect(page.locator('[data-ops-star][data-pass="true"]')).toHaveCount(3);
      await expect(page.locator("[data-ops-win]")).toContainText("Em so P95 với nền");
      await expect(strips.locator("[data-cr-incident]")).toHaveCount(3);
      expect(await sideways(page)).toBe(0);

      // The stars outlive a reload, and the zone's level list shows them.
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Phòng điều khiển" })).toBeVisible();
      await page.goto("/play/operations");
      const card = page.locator('[data-level="ops-control-room"]');
      await expect(card.locator("[data-stars]")).toHaveAttribute("data-stars", "3");
      await expect(card.getByText("3/3 sao")).toBeAttached();
      await expect(card.locator("[data-last-visited]")).toHaveText("Lần trước");
      expect(consoleErrors).toEqual([]);
    });

    test("opens the hints and the backside, fits the width and has no serious axe violations", async ({
      page,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      await page.getByRole("button", { name: "Chấm trên 3 đêm ẩn" }).click();
      await page.getByRole("button", { name: "Mở gợi ý 1" }).click();
      await expect(page.locator('[data-ops-hint="1"]')).toBeFocused();
      await expect(page.locator("[data-ops-hint-lock]")).toHaveText(
        "Gợi ý 2 mở khi bạn sửa một luật và xem lại đêm mẫu.",
      );
      const hold = page.locator('fieldset[data-cr-rule="0"] [data-cr-field="hold"]');
      await hold.focus();
      await page.keyboard.press("G"); // Giữ 15 phút
      await page.getByRole("button", { name: "Mở gợi ý 2" }).click();
      await expect(page.locator("[data-cr-table] thead th[data-cr-hint]")).toHaveCount(2);
      await expect(page.locator("[data-ops-hint-lock]")).toContainText("đang có 1/3");

      const flip = page.locator("[data-ops-backside-toggle]");
      await expect(flip).toHaveText("Lật mặt sau");
      await flip.click();
      await expect(flip).toHaveAttribute("aria-expanded", "true");
      await expect(flip).toHaveText("Gập mặt sau");
      await expect(page.getByRole("heading", { name: "Mặt sau: ngoài đời thật" })).toBeVisible();
      await expect(page.locator("[data-cr-vgame]")).toContainText(
        "V-Game chưa có luật báo động nào như trong màn này",
      );
      expect(await sideways(page)).toBe(0);

      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });

    test("grades on the projector for the room, hides the hints and writes nothing", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const writes: string[] = [];
        (window as unknown as { __writes: string[] }).__writes = writes;
        const store = window.localStorage;
        const set = store.setItem.bind(store);
        store.setItem = (key: string, value: string) => {
          writes.push(key);
          set(key, value);
        };
      });
      await mockApi(page);
      await page.goto(`${LEVEL}?chieu=1`);
      await buildReferenceByKeyboard(page);
      await page.getByRole("button", { name: "Chấm trên 3 đêm ẩn" }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveText("3/3 sao");
      await expect(page.locator("[data-ops-grade]")).toContainText("Chế độ chiếu");
      // R3: no hints on the room's screen, the variant included; the grade still shows.
      await expect(page.locator("[data-ops-hints]")).toBeHidden();
      await expect(page.getByRole("button", { name: "Mở gợi ý 1" })).toBeHidden();
      await page.getByRole("button", { name: "Lật mặt sau" }).click();
      const writes = await page.evaluate(
        () => (window as unknown as { __writes: string[] }).__writes,
      );
      expect(
        writes.filter((key) => LEARNER_KEYS.includes(key) || key.startsWith("vg.ops")),
      ).toEqual([]);
      const stored = await page.evaluate(
        (keys) => keys.map((key) => localStorage.getItem(key)),
        LEARNER_KEYS,
      );
      expect(stored).toEqual([null, null, null]);
    });
  });
}
