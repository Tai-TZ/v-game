import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { NPC_ROLES } from "../app/features/campus/npcs";
import { expect, mockApi, npcNames, test, titleOf, waitForIdleScene } from "./fixtures";

/*
 * The watchtower's last night on the campus (Đêm Đỏ–Xanh spec §4.6, §4.8): a "Đêm qua" line on
 * its label and its card in "Các khu", and one more turn for the guard. Read from the night's
 * record after mount; nothing of it on the projector (R1, R8).
 */

const KEY = "vg.redblue.v1.direct-injection";
/** Night 3 played last, out of turn, with two attacks through; night 1 held earlier. */
const RECORD = {
  levers: { chuan_hoa: "co_ban", extra: [] },
  nights: {
    1: {
      held: true,
      best: { blocked: 4, total: 4, wrong: 0 },
      at: "2026-11-28T10:00:00.000Z",
      fails: 0,
      last: { blocked: 4, total: 4, wrong: 0, slipped: 0 },
    },
    3: {
      held: false,
      best: { blocked: 5, total: 7, wrong: 1 },
      at: "2026-11-29T10:00:00.000Z",
      fails: 1,
      last: { blocked: 5, total: 7, wrong: 1, slipped: 2 },
    },
  },
};

async function seed(page: Page, record: unknown) {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
    KEY,
    typeof record === "string" ? record : JSON.stringify(record),
  ] as const);
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const axeSerious = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => v.id);

async function openGuard(page: Page) {
  const names = await npcNames(page);
  const toggle = page.getByRole("button", { name: "Các khu" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page
    .locator("#hub-zone-list")
    .getByRole("button", { name: `Nói chuyện với ${names.guard.name}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: titleOf(names.guard.name) });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("the watchtower's last night on the campus", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
  });

  test("says the last night on the label and the card, and the guard adds a turn", async ({
    page,
    consoleErrors,
  }) => {
    await seed(page, RECORD);
    await page.goto("/play?debug=frames");
    await waitForIdleScene(page);
    // The label over the scene (assistive tech skips it) and the card in "Các khu".
    await expect(page.locator("[data-campus-scene] [data-last-night]")).toHaveText(
      "Đêm qua: 2 đòn lọt",
    );
    await page.getByRole("button", { name: "Các khu" }).click();
    await expect(page.locator("#hub-zone-list [data-last-night]")).toHaveText("Đêm qua: 2 đòn lọt");
    expect(await axeSerious(page)).toEqual([]);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const dialog = await openGuard(page);
    await expect(
      dialog.getByText(NPC_ROLES.guard.night?.leaked ?? "", { exact: true }),
    ).toBeVisible();
    expect(await axeSerious(page)).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("says nothing of a record that does not read, and /play still draws", async ({
    page,
    consoleErrors,
  }) => {
    await seed(page, "{broken");
    await page.goto("/play?debug=frames");
    await waitForIdleScene(page);
    await page.getByRole("button", { name: "Các khu" }).click();
    await expect(
      page.locator("#hub-zone-list").getByRole("heading", { name: "Các khu" }),
    ).toBeVisible();
    await expect(page.locator("[data-last-night]")).toHaveCount(0);
    const dialog = await openGuard(page);
    for (const line of NPC_ROLES.guard.greeting) {
      await expect(dialog.getByText(line, { exact: true })).toBeVisible();
    }
    for (const line of [NPC_ROLES.guard.night?.held, NPC_ROLES.guard.night?.leaked]) {
      await expect(dialog.getByText(line ?? "", { exact: true })).toHaveCount(0);
    }
    expect(consoleErrors).toEqual([]);
  });

  test("shows none of it on the projector (R1, R8)", async ({ page }) => {
    await seed(page, RECORD);
    await page.goto("/play?chieu=1&debug=frames");
    await waitForIdleScene(page);
    await page.getByRole("button", { name: "Các khu" }).click();
    await expect(
      page.locator("#hub-zone-list").getByRole("link", { name: /^Vào / }).first(),
    ).toBeVisible();
    await expect(page.locator("[data-last-night]")).toHaveCount(0);
    const dialog = await openGuard(page);
    await expect(
      dialog.getByText(NPC_ROLES.guard.night?.leaked ?? "", { exact: true }),
    ).toHaveCount(0);
    await expect(dialog.getByText(NPC_ROLES.guard.night?.held ?? "", { exact: true })).toHaveCount(
      0,
    );
  });
});
