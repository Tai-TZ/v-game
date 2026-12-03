import { readFileSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import type { Page, Route } from "@playwright/test";

import { bundleReport, expect, mockApi, seedDetail, test } from "./fixtures";

/**
 * Thư viện · Cổng nạp liệu (intake-gate.md; library-intake design §3): a 0-call simulation in
 * its own lazy chunk. It must open with the API asleep, fit 375 px, reorder the conveyor by
 * keyboard, run twice (the second run is the next day's cron) and light the 3 visible cases.
 */
const LEVEL = "/play/library/library-intake";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const order = (page: Page) =>
  page
    .locator("[data-intake-station]")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-intake-station")));

for (const viewport of VIEWPORTS) {
  test.describe(`Cổng nạp liệu at ${viewport.width}×${viewport.height}`, () => {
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
      await expect(page.getByRole("heading", { level: 1, name: "Cổng nạp liệu" })).toBeVisible();
      await expect(page.locator("[data-intake-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-intake-station]")).toHaveCount(7);
      await expect(page.locator('[data-intake-npc-line="apprentice"]')).toHaveText(
        "Em nạp hết cho nhanh ạ. Lọc làm gì cho mất công.",
      );
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("opens from the Library's page while every zone request is aborted", async ({ page }) => {
      // A sleeping API (final review M1): the Library's page cannot load, yet its intake room
      // runs in the browser, so the page lists it and it opens.
      await page.route("**/api/zones**", (route) => route.abort());
      await page.goto("/play/library");
      const waking = page.locator("[data-zone-waking]");
      await expect(waking.getByText("Các màn không cần máy chủ vào được ngay:")).toBeVisible();
      await expect(waking.getByRole("button", { name: "Thử lại" })).toBeVisible();
      await expect(waking.getByRole("link", { name: /^Vào màn / })).toHaveCount(1);
      expect(await sideways(page)).toBe(0);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical"),
      ).toEqual([]);
      await waking.getByRole("link", { name: "Vào màn Cổng nạp liệu" }).click();
      await expect(page).toHaveURL(/\/play\/library\/library-intake$/);
      await expect(page.getByRole("heading", { level: 1, name: "Cổng nạp liệu" })).toBeVisible();
      await expect(page.locator("[data-intake-station]")).toHaveCount(7);
    });

    test("reorders by keyboard, runs twice and lights the 3 visible cases, within the width", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      await expect(page.locator("[data-intake-conveyor]")).toBeVisible();
      expect(await sideways(page)).toBe(0);

      // Máy soi trùng up by Enter, twice: focus stays on its Lên button.
      const up = page.getByRole("button", { name: "Đưa Máy soi trùng lên" });
      await up.focus();
      await page.keyboard.press("Enter");
      await expect(up).toBeFocused();
      await page.keyboard.press("Space");
      await expect(up).toBeFocused();
      expect(await order(page)).toEqual([
        "normalize",
        "validity",
        "required_fields",
        "dedupe",
        "min_words",
        "drop_expired",
        "pii",
      ]);
      await expect(page.locator("[data-intake-moved]")).toHaveText("Máy soi trùng giờ ở trạm 4.");
      // Máy là chữ down from the top, by keyboard: focus follows it to station 2.
      const down = page.getByRole("button", { name: "Đưa Máy là chữ xuống" });
      await down.focus();
      await page.keyboard.press("Enter");
      await expect(down).toBeFocused();
      expect((await order(page)).slice(0, 2)).toEqual(["validity", "normalize"]);

      // Run 1, then the next day's cron: Nối thêm doubles the store.
      const run = page.getByRole("button", { name: "Chạy dây chuyền" });
      await run.click();
      await expect(page.locator('[data-intake-store-run="1"] [data-intake-count]')).toHaveText(
        "30 bản ghi",
      );
      await run.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-intake-store-run="2"] [data-intake-count]')).toHaveText(
        "60 bản ghi",
      );
      await expect(page.locator("[data-intake-added]")).toHaveText("lần 2 thêm 30 bản");
      expect(await sideways(page)).toBe(0);

      // The light: 3 visible cases, 3 records each, with a Vietnamese cosine.
      await page.getByRole("button", { name: "Chiếu câu mẫu" }).click();
      await expect(page.locator("[data-intake-index-stamp]")).toHaveText("Tính sẵn từ chỉ mục");
      await expect(page.locator("[data-intake-probe-case]")).toHaveCount(3);
      await expect(page.locator("[data-intake-probe-case] [data-intake-hit]")).toHaveCount(9);
      await expect(page.locator("[data-intake-cos]").first()).toHaveText(/^Cosine 0,\d{4}$/u);
      await expect(page.locator('[data-intake-probe-case="1"]')).toContainText(
        "Lịch thi cuối kỳ học kỳ 1 bắt đầu từ ngày nào vậy ạ?",
      );
      expect(await sideways(page)).toBe(0);

      // An edit empties the store and the light.
      await page.getByRole("checkbox", { name: "Bật Tem hạn" }).check();
      await expect(page.locator("[data-intake-runs]")).toHaveCount(0);
      await expect(page.locator("[data-intake-probe-results]")).toHaveCount(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/IntakePage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test("has no serious axe violations, run twice with the bin and the light open", async ({
      page,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      for (const name of ["Bật Kính soi chữ", "Bật Tem hạn"]) {
        await page.getByRole("checkbox", { name }).check();
      }
      const run = page.getByRole("button", { name: "Chạy dây chuyền" });
      await run.click();
      await run.click();
      await page.getByRole("button", { name: "Chiếu câu mẫu" }).click();
      await expect(page.locator("[data-intake-bin-group]")).toHaveCount(2);
      await expect(page.locator("[data-intake-probe-case]")).toHaveCount(3);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
      expect(await sideways(page)).toBe(0);
    });
  });
}

/** Learner storage the projector must never touch (lesson plan R1), this level's own included. */
const LEARNER_KEYS = ["vg-progress-v1", "vg.visit.v1", "vg.intake.v1.library-intake"];

/** The hidden and trap questions, from docs/ (the app never ships them). */
const SECRET = (
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "docs", "content", "intake", "questions.json"),
      "utf8",
    ),
  ) as { cases: { kind: string; question: string }[] }
).cases
  .filter((c) => c.kind !== "visible")
  .map((c) => c.question);

/**
 * STARTER → REFERENCE (config.ts) with the keyboard only. The reference keeps the menu's order,
 * so each station is switched on with Space; then Ô kiểm trường's two fields, Cân one step right
 * (5 chữ), and the Công tắc ghi by arrow key.
 */
async function buildReferenceByKeyboard(page: Page) {
  for (const name of [
    "Máy là chữ",
    "Kính soi chữ",
    "Ô kiểm trường",
    "Cân",
    "Tem hạn",
    "Máy soi trùng",
    "Kính PII",
  ]) {
    await page.getByRole("checkbox", { name: `Bật ${name}`, exact: true }).focus();
    await page.keyboard.press("Space");
  }
  const station = (kind: string) => page.locator(`[data-intake-station="${kind}"]`);
  for (const field of ["noi_dung", "ngay_ban_hanh"]) {
    await station("required_fields").locator(`[data-intake-field="${field}"]`).focus();
    await page.keyboard.press("Space");
  }
  await station("min_words").locator('[data-intake-field="min"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect(station("min_words").locator("[data-intake-min]")).toHaveText("5 chữ");
  await page.getByRole("radio", { name: "Nối thêm" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Ghi đè theo mã" })).toBeChecked();
  await expect(page.locator("[data-intake-on]:checked")).toHaveCount(7);
}

for (const viewport of VIEWPORTS) {
  test.describe(`grading Cổng nạp liệu at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("fails the starter, earns 3 stars by keyboard, and keeps them", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      const gradeButton = page.getByRole("button", { name: "Chấm sao", exact: true });
      const result = page.getByRole("heading", { name: "Kết quả trên 10 câu" });
      await gradeButton.click();
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("0/3 sao");
      await expect(page.locator('[data-intake-star="1"]')).toHaveAttribute("data-pass", "false");
      await expect(page.locator('[data-intake-evidence="1"]')).toHaveText(
        "4/10 câu đạt: câu mẫu 0/3, câu ẩn 4/5, câu bẫy 0/2.",
      );
      await expect(page.locator('[data-intake-diagnosis-line="expired_in_top"]')).toContainText(
        "Câu #1 nhận tb-04",
      );
      await expect(page.getByRole("button", { name: "Mở gợi ý 1" })).toBeVisible();
      expect(await sideways(page)).toBe(0);

      await buildReferenceByKeyboard(page);
      await expect(page.locator("[data-intake-stale]")).toBeVisible();
      await gradeButton.focus();
      await page.keyboard.press("Enter");
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("3/3 sao");
      await expect(page.locator('[data-intake-star][data-pass="true"]')).toHaveCount(3);
      await expect(page.locator("[data-intake-win]")).toContainText(
        "Kho giữ đúng 22 thông báo, mỗi tờ hợp lệ một lần",
      );
      expect(await sideways(page)).toBe(0);

      // The stars outlive a reload, and the Library's level list shows them.
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Cổng nạp liệu" })).toBeVisible();
      await page.goto("/play/library");
      const card = page.locator('[data-level="library-intake"]');
      await expect(card.locator("[data-stars]")).toHaveAttribute("data-stars", "3");
      await expect(card.getByText("3/3 sao")).toBeAttached();
      await expect(card.locator("[data-last-visited]")).toHaveText("Lần trước");
      expect(consoleErrors).toEqual([]);
    });

    test("opens the lineage, the hints and the backside, fits the width, no serious axe violations", async ({
      page,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      await page.getByRole("button", { name: "Chấm sao", exact: true }).click();

      // The lineage: six failed cases, the hidden and trap ones by number only.
      const lineage = page.getByRole("button", { name: "Xem dòng dõi" });
      await lineage.click();
      await expect(page.getByRole("button", { name: "Ẩn dòng dõi" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      const rows = page.locator("[data-intake-lineage-case]");
      await expect(rows).toHaveCount(6);
      await expect(rows.nth(0)).toContainText(
        "tb-04 vào top 3: hết hạn 10/01/2026. Trạm lẽ ra phải chặn: Tem hạn (đang tắt).",
      );
      await expect(page.locator('[data-intake-lineage-case="5"]')).toHaveText(
        "Câu ẩn #5 trượttb-24 vào top 3: còn dữ liệu cá nhân chưa che. Trạm lẽ ra phải chặn: Kính PII (đang tắt).",
      );
      const html = await page.content();
      for (const question of SECRET) expect(html).not.toContain(question);
      expect(html).not.toContain("lib-n1-");

      // Hint 1, then a run is a look, then hint 2.
      await page.getByRole("button", { name: "Mở gợi ý 1" }).click();
      await expect(page.locator('[data-ops-hint="1"]')).toBeFocused();
      await expect(page.locator('[data-ops-hint="1"]')).toContainText(
        "Câu #1 trượt. Tờ trong thùng của nó còn hiệu lực không?",
      );
      await page.getByRole("button", { name: "Chạy dây chuyền" }).click();
      await page.getByRole("button", { name: "Mở gợi ý 2" }).click();
      await expect(page.locator("[data-ops-hint-lock]")).toContainText("đang có 1/3");

      const flip = page.locator("[data-intake-backside-toggle]");
      await expect(flip).toHaveText("Lật mặt sau");
      await flip.click();
      await expect(flip).toHaveAttribute("aria-expanded", "true");
      await expect(flip).toHaveText("Gập mặt sau");
      await expect(page.getByRole("heading", { name: "Mặt sau: ngoài đời thật" })).toBeVisible();
      await expect(page.locator("[data-intake-vgame]")).toContainText(
        "Thư viện thật dựng chỉ mục một lần lúc build",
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
      await page.getByRole("button", { name: "Chấm sao", exact: true }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveText("3/3 sao");
      await expect(page.locator("[data-intake-grade]")).toContainText("Chế độ chiếu");
      // R3: no hints on the room's screen, the variant included; the grade still shows.
      await expect(page.locator("[data-ops-hints]")).toBeHidden();
      await expect(page.getByRole("button", { name: "Mở gợi ý 1" })).toBeHidden();
      await page.getByRole("button", { name: "Xem dòng dõi" }).click();
      await page.getByRole("button", { name: "Lật mặt sau" }).click();
      await expect(page.locator("[data-intake-backside]")).toBeVisible();
      const writes = await page.evaluate(
        () => (window as unknown as { __writes: string[] }).__writes,
      );
      expect(
        writes.filter((key) => LEARNER_KEYS.includes(key) || key.startsWith("vg.intake")),
      ).toEqual([]);
      const stored = await page.evaluate(
        (keys) => keys.map((key) => localStorage.getItem(key)),
        LEARNER_KEYS,
      );
      expect(stored).toEqual([null, null, null]);
    });
  });
}

test("the Library's page lists the intake room while the server wakes, then the whole zone", async ({
  page,
  consoleErrors,
}) => {
  // The zone request hangs like a sleeping free instance, then answers.
  let held: Route | undefined;
  await page.route("**/api/zones/*", (route) => {
    held = route;
  });
  await page.goto("/play/library");
  const waking = page.locator("[data-zone-waking]");
  await expect(
    page.getByRole("heading", { level: 1, name: "Máy chủ đang khởi động" }),
  ).toBeVisible();
  await expect(waking.getByRole("link", { name: "Vào màn Cổng nạp liệu" })).toHaveAttribute(
    "href",
    "/play/library/library-intake",
  );
  await expect(waking.getByText("khi máy chủ sẵn sàng")).toBeVisible();
  const reply = seedDetail("library");
  await held?.fulfill({ status: reply.status, json: reply.body });
  await expect(page.getByRole("heading", { level: 1, name: "Thư viện" })).toBeVisible();
  await expect(page.locator("[data-zone-waking]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Vào màn / })).toHaveCount(4);
  expect(consoleErrors).toEqual([]);
});
