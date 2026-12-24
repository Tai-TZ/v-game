import { expect, mockApi, test } from "./fixtures";

/**
 * On a phone a simulation's knobs and their result are screens apart, so the sample's numbers stay
 * at the foot of the screen while the knobs are in view (`SimSection`'s strip). Whether it sticks,
 * and whether it covers the control in use, is the browser's layout: jsdom cannot tell.
 */
const LEVELS = [
  "/play/operations/ops-rush-hour",
  "/play/operations/ops-control-room",
  "/play/market/history-compaction",
  "/play/market/context-packing",
];

for (const level of LEVELS) {
  test(`${level} keeps its result beside the knobs on a phone, and only there`, async ({
    page,
  }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(level);
    const strip = page.locator("[data-sim-strip]");
    const controls = page
      .locator("section:has(> [data-sim-strip])")
      .locator("input:enabled, select:enabled, button:enabled");

    await controls.first().evaluate((node) => node.scrollIntoView({ block: "start" }));
    await expect(strip).toBeInViewport({ ratio: 1 });
    const foot = await strip.boundingBox();
    expect(Math.round((foot?.y ?? 0) + (foot?.height ?? 0))).toBe(812);

    // Every control reached by keyboard stops above the strip, never under it.
    await controls.first().focus();
    for (let n = await controls.count(); n > 0; n--) {
      const under = await page.evaluate(() => {
        const box = document.activeElement?.getBoundingClientRect();
        const bar = document.querySelector("[data-sim-strip]")?.getBoundingClientRect();
        return box && bar && box.bottom > bar.top + 1 && box.top < bar.bottom - 1;
      });
      expect(under, `control ${n} from the end`).toBe(false);
      await page.keyboard.press("Tab");
    }

    // Past the knobs it is gone: the board and the grade have the whole screen.
    await page
      .locator("[data-sim-grade-button]")
      .evaluate((node) => node.scrollIntoView({ block: "start" }));
    await expect(strip).not.toBeInViewport();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(strip).toBeHidden();
  });
}
