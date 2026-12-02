import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { NPC_ROLES } from "../app/features/campus/npcs";
import {
  bundleReport,
  expect,
  mockApi,
  npcNames,
  test,
  titleOf,
  waitForIdleScene,
} from "./fixtures";

/**
 * Trạm vận hành · Giờ cao điểm (rush-hour.md): a 0-call simulation in its own lazy chunk. It
 * must open with the API asleep, fit 375 px with the per-minute table as the interface, and
 * re-run on every knob change, the keyboard included.
 */
const LEVEL = "/play/operations/ops-rush-hour";

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const;

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const cardValue = (page: Page, key: string) =>
  page.locator(`[data-ops-card="${key}"] [data-ops-value]`);

for (const viewport of VIEWPORTS) {
  const narrow = viewport.width < 1024;

  test.describe(`the rush-hour board at ${viewport.width}×${viewport.height}`, () => {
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
      await expect(page.getByRole("heading", { level: 1, name: "Giờ cao điểm" })).toBeVisible();
      await expect(page.locator("[data-ops-stamp]")).toHaveText("Mô phỏng");
      await expect(page.locator("[data-ops-board] tbody tr")).toHaveCount(10);
      await expect(cardValue(page, "p95")).toHaveText("52,0 s");
      expect(asked.filter((path) => !path.startsWith("/api/health"))).toEqual([]);
    });

    test("fits the width with the table first, and re-runs on a keyboard slider move", async ({
      page,
      consoleErrors,
    }) => {
      const scripts: string[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
      });
      await mockApi(page);
      await page.goto(LEVEL);
      const table = page.locator("[data-ops-board]");
      await expect(table).toBeVisible();
      await expect(table.locator("thead th")).toHaveCount(6);
      expect(await sideways(page)).toBe(0);
      // The table fits its column: nothing inside it scrolls sideways either.
      const fit = await table.evaluate((node) => ({
        inside: node.scrollWidth - node.clientWidth,
        right: node.getBoundingClientRect().right - window.innerWidth,
      }));
      expect(fit.inside).toBeLessThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(0);

      // The starter retries at once and burns the whole daily cap.
      await expect(cardValue(page, "calls")).toHaveText("500");
      const retries = page.getByLabel("Số lần thử lại tối đa", { exact: true });
      await retries.focus();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect(retries).toHaveValue("0");
      await expect(retries).toHaveAttribute("aria-valuetext", "Không thử lại");
      await expect(cardValue(page, "calls")).not.toHaveText("500");
      // The ghost is the run one keypress back (retries at 1), not the opening one.
      await expect(page.locator('[data-ops-card="calls"] [data-ops-before]')).toHaveText(
        /^trước: \d+$/,
      );
      await expect(page.locator('[data-ops-board] tfoot [data-ops-col="retries"]')).toHaveText("0");
      expect(await sideways(page)).toBe(0);

      // The page's own chunk, and never the scene's three.js.
      expect(scripts.some((path) => path.includes("/OpsLevelPage-"))).toBe(true);
      expect(
        scripts.filter((path) => bundleReport.threeChunks.some((c) => path.endsWith(c))),
      ).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test(
      narrow ? "shows the overlay behind Xem biểu đồ" : "shows the overlay beside the table",
      async ({ page, consoleErrors }) => {
        await mockApi(page);
        await page.goto(LEVEL);
        const overlay = page.locator("[data-ops-overlay]");
        const toggle = page.getByRole("button", { name: "Xem biểu đồ" });
        if (narrow) {
          await expect(overlay).toBeHidden();
          await toggle.click();
          await expect(page.getByRole("button", { name: "Ẩn biểu đồ" })).toHaveAttribute(
            "aria-expanded",
            "true",
          );
        } else {
          await expect(toggle).toBeHidden();
        }
        await expect(overlay).toBeVisible();
        await expect(overlay.locator('path[data-ops-rpm="primary"]')).toBeVisible();
        await expect(overlay.locator("line[data-ops-slo]")).toBeAttached();
        await expect(overlay.locator("path[data-ops-retry-wave]")).toBeAttached();
        expect(await sideways(page)).toBe(0);
        if (!narrow) {
          // Beside the table, not under it.
          const table = await page.locator("[data-ops-board]").boundingBox();
          const figure = await overlay.boundingBox();
          expect(figure?.x ?? 0).toBeGreaterThan((table?.x ?? 0) + (table?.width ?? 0));
        }

        // A knob change leaves the last run as a ghost.
        await page.getByLabel("Đánh thức API trước 19:00").check();
        await expect(overlay.locator('[data-ops-ghost="rpm"]')).toBeAttached();
        expect(consoleErrors).toEqual([]);
      },
    );

    test("has no serious axe violations, overlay shown", async ({ page }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      if (narrow) await page.getByRole("button", { name: "Xem biểu đồ" }).click();
      await expect(page.locator("[data-ops-overlay]")).toBeVisible();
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
const LEARNER_KEYS = ["vg-progress-v1", "vg.visit.v1", "vg.ops.v1.ops-rush-hour"];

/** STARTER → REFERENCE (config.ts) with the keyboard only: Space on switches, arrows on sliders. */
async function setReferenceByKeyboard(page: Page) {
  const knob = (name: string) => page.locator(`[data-ops-knob="${name}"]`);
  const press = async (name: string, key: string, times = 1) => {
    await knob(name).focus();
    for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
  };
  await press("warmup", "Space");
  await press("limit-on", "Space");
  await press("limit", "ArrowLeft", 2); // 5 → 3 câu/phút
  await press("retry-max", "ArrowLeft", 2); // 3 → 1 lần
  await press("backoff", "ArrowRight"); // 0 → 1 s
  await press("jitter", "Space");
  await press("respect", "Space");
  await press("breaker-on", "Space");
  await press("breaker-after", "ArrowRight", 2); // 3 → 5 lỗi
  await press("breaker-open", "ArrowRight", 2); // 20 → 30 s
  await press("fallback-on", "Space"); // 15 s
  await press("queue", "ArrowRight", 10); // 10 → 20 s
  await expect(knob("limit")).toHaveAttribute("aria-valuetext", "3 câu/phút");
  await expect(knob("queue")).toHaveAttribute("aria-valuetext", "20 s");
  await expect(knob("min-time-left")).toHaveValue("15");
}

for (const viewport of VIEWPORTS) {
  test.describe(`grading the rush hour at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("fails the starter, earns 3 stars with the reference set by keyboard, and keeps them", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto(LEVEL);
      const gradeButton = page.getByRole("button", { name: "Chấm trên 3 đêm ẩn" });
      const result = page.getByRole("heading", { name: "Kết quả trên 3 đêm ẩn" });

      await gradeButton.click();
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("0/3 sao");
      await expect(page.locator('[data-ops-star="1"]')).toHaveAttribute("data-pass", "false");
      await expect(page.locator('[data-ops-diagnosis-line="retry_storm"]')).toBeVisible();
      await expect(page.getByRole("button", { name: "Mở gợi ý 1" })).toBeVisible();

      await setReferenceByKeyboard(page);
      await gradeButton.focus();
      await page.keyboard.press("Enter");
      await expect(result).toBeFocused();
      await expect(page.locator("[data-ops-stars]")).toHaveText("3/3 sao");
      await expect(page.locator("[data-ops-win]")).toBeVisible();
      expect(await sideways(page)).toBe(0);

      // The stars outlive a reload, and the zone's level list shows them.
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Giờ cao điểm" })).toBeVisible();
      await page.goto("/play/operations");
      const card = page.locator('[data-level="ops-rush-hour"]');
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
      await page.getByLabel("Đánh thức API trước 19:00").check();
      await page.getByRole("button", { name: "Mở gợi ý 2" }).click();
      await expect(page.locator("[data-ops-board] thead th[data-ops-hint]")).toHaveCount(2);
      await expect(page.locator("[data-ops-hint-lock]")).toContainText("đang có 1/3");

      const flip = page.locator("[data-ops-backside-toggle]");
      await expect(flip).toHaveText("Lật mặt sau");
      await flip.click();
      await expect(flip).toHaveAttribute("aria-expanded", "true");
      await expect(flip).toHaveText("Gập mặt sau");
      await expect(page.getByRole("heading", { name: "Mặt sau: ngoài đời thật" })).toBeVisible();
      await expect(page.locator("[data-ops-latency]")).toContainText("(tạm)");
      await expect(page.locator("[data-ops-backside-row]")).toHaveCount(7);
      expect(await sideways(page)).toBe(0);

      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });

    test("grades on the projector for the room and writes nothing of the learner's", async ({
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
      await setReferenceByKeyboard(page);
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

/**
 * The room on the campus (spec 2026-12-01 §4.4): no building, so the way in is the "Các khu"
 * card and the operator, who hands over to anh Tùng; a DOM label stands over her.
 */
for (const viewport of VIEWPORTS) {
  test.describe(`the operations room from the hub at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("goes from Các khu to the room's card, its page, then Giờ cao điểm", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto("/play");
      await page.getByRole("button", { name: "Các khu" }).click();
      const list = page.locator("#hub-zone-list");
      const card = list.locator("article").filter({
        has: page.getByRole("heading", { name: "Trạm vận hành", exact: true }),
      });
      await expect(card.getByText("Đang mở", { exact: true })).toBeVisible();
      await expect(card.getByText("2 màn", { exact: true })).toBeVisible();
      await card.getByRole("link", { name: "Vào Trạm vận hành" }).click();
      await expect(page).toHaveURL(/\/play\/operations$/);
      await expect(page.getByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeVisible();
      await page.getByRole("link", { name: "Vào màn Giờ cao điểm" }).click();
      await expect(page).toHaveURL(/\/play\/operations\/ops-rush-hour$/);
      await expect(page.getByRole("heading", { level: 1, name: "Giờ cao điểm" })).toBeVisible();
      expect(await sideways(page)).toBe(0);
      expect(consoleErrors).toEqual([]);
    });

    test("lists both levels in order on the zone page and opens the control room", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto("/play");
      await page.getByRole("button", { name: "Các khu" }).click();
      await page.locator("#hub-zone-list").getByRole("link", { name: "Vào Trạm vận hành" }).click();
      await expect(page).toHaveURL(/\/play\/operations$/);
      await expect(page.getByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeVisible();
      const levels = page.locator("[data-level]");
      await expect(levels).toHaveCount(2);
      await expect(levels.nth(0)).toHaveAttribute("data-level", "ops-rush-hour");
      await expect(levels.nth(0)).toContainText("Giờ cao điểm");
      await expect(levels.nth(1)).toHaveAttribute("data-level", "ops-control-room");
      await expect(levels.nth(1)).toContainText("Phòng điều khiển");
      expect(await sideways(page)).toBe(0);
      await page.getByRole("link", { name: "Vào màn Phòng điều khiển" }).click();
      await expect(page).toHaveURL(/\/play\/operations\/ops-control-room$/);
      await expect(page.getByRole("heading", { level: 1, name: "Phòng điều khiển" })).toBeVisible();
      await expect(page.locator("[data-cr-stamp]")).toHaveText("Mô phỏng");
      expect(await sideways(page)).toBe(0);
      expect(consoleErrors).toEqual([]);
    });

    test("leads from the hub to a level that plays with every zone request aborted", async ({
      page,
    }) => {
      // A sleeping API (final review I2): neither the zone list nor the zone answers. The way
      // in is the operator, and the zone page opens from the bundle.
      await mockApi(page);
      const asked: string[] = [];
      await page.route("**/api/zones**", (route) => {
        asked.push(new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.goto("/play");
      const names = await npcNames(page);
      await page.getByRole("button", { name: "Các khu" }).click();
      await page
        .locator("#hub-zone-list")
        .getByRole("button", { name: `Nói chuyện với ${names.operator.name}`, exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: titleOf(names.operator.name) });
      await dialog.getByRole("button", { name: "Vào Trạm vận hành" }).click();
      await expect(page).toHaveURL(/\/play\/operations$/);
      await expect(page.getByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeVisible();
      expect(asked).toContain("/api/zones/operations");
      await page.getByRole("link", { name: "Vào màn Giờ cao điểm" }).click();
      await expect(page).toHaveURL(/\/play\/operations\/ops-rush-hour$/);
      await expect(page.getByRole("heading", { level: 1, name: "Giờ cao điểm" })).toBeVisible();
      // It plays: a knob re-runs the night and the grade answers, all in the browser.
      await expect(cardValue(page, "calls")).toHaveText("500");
      await page.getByLabel("Đánh thức API trước 19:00").check();
      await expect(page.locator('[data-ops-card="calls"] [data-ops-before]')).toHaveText(
        "trước: 500",
      );
      await page.getByRole("button", { name: "Chấm trên 3 đêm ẩn" }).click();
      await expect(page.locator("[data-ops-stars]")).toHaveText("0/3 sao");
      expect(await sideways(page)).toBe(0);
    });

    test("opens the control room from the zone page with every zone request aborted", async ({
      page,
    }) => {
      // The second level also runs in the browser: the bundled zone lists both, and the route
      // opens its own lazy page (no API, no workbench).
      await mockApi(page);
      await page.route("**/api/zones**", (route) => route.abort());
      await page.goto("/play/operations");
      await expect(page.getByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeVisible();
      await expect(page.locator("[data-level]")).toHaveCount(2);
      await page.getByRole("link", { name: "Vào màn Phòng điều khiển" }).click();
      await expect(page).toHaveURL(/\/play\/operations\/ops-control-room$/);
      await expect(page.getByRole("heading", { level: 1, name: "Phòng điều khiển" })).toBeVisible();
      await expect(page.locator("[data-ops-control-page]")).toBeVisible();
      await expect(page.locator("[data-ops-page]")).toHaveCount(0);
      expect(await sideways(page)).toBe(0);
    });

    test("has the operator offer the room first, under its card, and lead there", async ({
      page,
      consoleErrors,
    }) => {
      await mockApi(page);
      await page.goto("/play");
      const names = await npcNames(page);
      await page.getByRole("button", { name: "Các khu" }).click();
      await page
        .locator("#hub-zone-list")
        .getByRole("button", { name: `Nói chuyện với ${names.operator.name}`, exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: titleOf(names.operator.name) });
      for (const line of NPC_ROLES.operator.greeting) {
        await expect(dialog.getByText(line, { exact: true })).toBeVisible();
      }
      await expect(
        dialog.getByText("Con số cô tin là của người chờ lâu ở phần đuôi", { exact: false }),
      ).toBeVisible();
      await expect(dialog.getByRole("heading", { name: "Trạm vận hành" })).toBeVisible();
      const enter = dialog.getByRole("button", { name: "Vào Trạm vận hành" });
      await expect(enter).toBeFocused();
      expect(await sideways(page)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
      expect(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/play\/operations$/);
      await expect(page.getByRole("heading", { level: 1, name: "Trạm vận hành" })).toBeVisible();
      expect(consoleErrors).toEqual([]);
    });
  });
}

test("stands the room's label over the operator, DOM only, and a click walks to her", async ({
  page,
  consoleErrors,
}) => {
  await mockApi(page);
  await page.goto("/play?debug=frames");
  await waitForIdleScene(page);
  const names = await npcNames(page);
  const label = page.locator('[data-zone-label="operations"]');
  await expect(label).toHaveText("Trạm vận hành · Đang mở");
  // Revealed by the frame loop over her spot, inside the viewport, beside nothing in WebGL.
  await expect(label.locator("..")).toBeVisible();
  const box = await label.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);

  // From the spawn the walk is 40 units round the main building: seconds at full speed, over a
  // minute in software WebGL under load (dt is capped per frame). Only its start is timed here.
  const player = () => page.locator("html").getAttribute("data-player");
  const spawn = await player();
  await label.click();
  await expect.poll(player).not.toBe(spawn);

  // Its end, frame-rate free: stand where she is talked to (the list's talk puts the player
  // there), then a click on her label is a walk of no length that ends in her dialog, as her
  // badge's does. A label that walked anywhere else, or forgot to talk, opens nothing.
  await page.getByRole("button", { name: "Các khu" }).click();
  await page
    .locator("#hub-zone-list")
    .getByRole("button", { name: `Nói chuyện với ${names.operator.name}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: titleOf(names.operator.name) });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#hub-zone-list")).toBeHidden();
  await label.click();
  await expect(dialog).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("shows no stars and no place last visited on the projected room page (R1)", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("vg-progress-v1", JSON.stringify({ operations: { "ops-rush-hour": 3 } }));
    localStorage.setItem(
      "vg.visit.v1",
      JSON.stringify({ zone: "operations", level: "ops-rush-hour", at: Date.now() }),
    );
  });
  await mockApi(page);
  // This browser's own record shows off the projector...
  await page.goto("/play/operations");
  const card = page.locator('[data-level="ops-rush-hour"]');
  await expect(card.locator("[data-stars]")).toHaveAttribute("data-stars", "3");
  await expect(card.locator("[data-last-visited]")).toBeVisible();
  // ...and none of it on the room's screen.
  await page.goto("/play/operations?chieu=1");
  await expect(page.locator("html")).toHaveClass(/\bchieu\b/);
  await expect(card).toBeVisible();
  await expect(page.locator("[data-stars]")).toHaveCount(0);
  await expect(page.locator("[data-last-visited]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Vào màn Giờ cao điểm" })).toHaveAttribute(
    "href",
    "/play/operations/ops-rush-hour?chieu=1",
  );
});
