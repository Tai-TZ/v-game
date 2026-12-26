import { expect, mockWorkbenchApi, test, themeIds } from "./fixtures";

// Task 6 of the graphics upgrade (spec 4.2.1): captions and callouts are set in a self-hosted
// IBM Plex Mono, core to the app and the same in every theme pack.

const W1 = "/play/watchtower/direct-injection";
// The Vietnamese marks that stack highest and widest on a capital or sit below the line.
const MARKS = "Ắ Ặ Ừ Ở ỹ";

test.describe("type", () => {
  test("sets captions in Plex Mono with every Vietnamese mark", async ({ page }) => {
    await mockWorkbenchApi(page, {});
    const fontUrls: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "font") fontUrls.push(request.url());
    });
    await page.goto(W1);
    await expect(page.locator("[data-beat-readout]")).toBeVisible();

    // fonts.check() is true for a family nobody declared, so the faces are asked to load and
    // their unicode-range read back: the marks' own subset (U+1EA0-1EF9) and the latin one
    // (U+0-FF) must both be among them, at both weights.
    const loaded = await page.evaluate(
      async ([marks, plain]) => {
        const out: Record<string, { faces: string[]; ranges: string[] }> = {};
        for (const weight of [400, 600]) {
          const faces = [
            ...(await document.fonts.load(`${weight} 12px "IBM Plex Mono"`, marks)),
            ...(await document.fonts.load(`${weight} 12px "IBM Plex Mono"`, plain)),
          ];
          out[weight] = {
            faces: faces.map((face) => `${face.family} ${face.weight} ${face.status}`),
            ranges: faces.map((face) => face.unicodeRange),
          };
        }
        await document.fonts.ready;
        return { out, check: document.fonts.check('600 12px "IBM Plex Mono"', marks) };
      },
      [MARKS, "Abc 0123 system_prompt"],
    );
    expect(loaded.check).toBe(true);
    for (const weight of [400, 600]) {
      const { faces, ranges } = loaded.out[weight] ?? { faces: [], ranges: [] };
      expect(faces.length).toBeGreaterThan(0);
      for (const face of faces) expect(face).toBe(`IBM Plex Mono ${weight} loaded`);
      expect(ranges.some((range) => /1EA0-1EF9/i.test(range))).toBe(true);
      expect(ranges.some((range) => /U\+0-FF\b/i.test(range))).toBe(true);
    }

    const family = await page
      .locator("[data-beat-readout]")
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toMatch(/^"?IBM Plex Mono"?/);

    // font-src 'self': every font file came from the page's own origin.
    expect(fontUrls.length).toBeGreaterThan(0);
    for (const url of fontUrls) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
  });

  // A page's text is on screen before its font is here (font-display: swap): in a stand-in of
  // another width, or a column that follows the font's digits, the lines break elsewhere and the
  // page jumps when the font arrives.
  for (const theme of themeIds) {
    test(`${theme}: the text's stand-in is as wide as its font`, async ({ page }) => {
      await page.addInitScript((id) => localStorage.setItem("vg-theme", id), theme);
      await page.goto("/play/tu-dien");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).not.toHaveClass(/vg-theme-loading/);
      const [font, standIn] = await page.evaluate(async () => {
        const lead = document.querySelector<HTMLElement>("main p.max-w-prose");
        const pen = document.createElement("canvas").getContext("2d");
        if (!lead || !pen) throw new Error("no lead, or no canvas");
        const text = document.querySelector("main")?.textContent ?? "";
        const out: { faces: number[]; widths: number[]; column: string }[] = [];
        for (const family of getComputedStyle(document.body).fontFamily.split(",").slice(0, 2)) {
          const faces: number[] = [];
          const widths: number[] = [];
          for (const weight of [400, 600, 700]) {
            pen.font = `${weight} 100px ${family}`;
            faces.push((await document.fonts.load(pen.font, text)).length);
            widths.push(pen.measureText(text).width);
          }
          lead.style.fontFamily = family;
          out.push({ faces, widths, column: getComputedStyle(lead).maxWidth });
        }
        return out;
      });
      if (!font || !standIn) throw new Error("the text has no stand-in");
      expect(Math.min(...font.faces)).toBeGreaterThan(0);
      expect(standIn.faces, "a font of this machine for each weight").toEqual([1, 1, 1]);
      for (const [index, width] of standIn.widths.entries()) {
        const ratio = width / (font.widths[index] ?? 0);
        expect(Math.abs(ratio - 1), `${ratio.toFixed(3)} as wide`).toBeLessThan(0.015);
      }
      expect(standIn.column).toBe(font.column);
    });
  }
});
