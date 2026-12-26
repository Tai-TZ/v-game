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
  "/play/market/model-routing",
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
    await expect(strip).toBeInViewport({ ratio: 0.95 });
    // The browser rounds where a sticky box stands: up to a pixel off, by the fonts of the machine.
    const foot = await strip.boundingBox();
    expect(Math.abs((foot?.y ?? 0) + (foot?.height ?? 0) - 812)).toBeLessThan(1);

    // Every control reached by keyboard stops above the strip, never under it. A radio group is
    // one stop however many choices it has, so the walk ends where the focus leaves the section.
    await controls.first().focus();
    let stops = 0;
    for (let most = await controls.count(); stops <= most; stops++) {
      const under = await page.evaluate(() => {
        const at = document.activeElement;
        const bar = document.querySelector("[data-sim-strip]");
        if (!at || !bar?.parentElement?.contains(at)) return null;
        const box = at.getBoundingClientRect();
        const { top, bottom } = bar.getBoundingClientRect();
        return box.bottom > top + 1 && box.top < bottom - 1 ? at.outerHTML : "";
      });
      if (under === null) break;
      expect(under, `stop ${stops + 1}`).toBe("");
      await page.keyboard.press("Tab");
    }
    expect(stops).toBeGreaterThan(2);

    // Past the knobs it is gone: the board and the grade have the whole screen.
    await page
      .locator("[data-sim-grade-button]")
      .evaluate((node) => node.scrollIntoView({ block: "start" }));
    await expect(strip).not.toBeInViewport();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(strip).toBeHidden();
  });
}
