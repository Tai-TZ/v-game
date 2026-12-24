import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { TERMS } from "../app/features/glossary/terms";
import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * The one-tap glossary: a dotted word on a level or the zone page opens a card under it, and the
 * card leads to `/play/tu-dien`. Which words and what they say is held by the unit tests; this is
 * what only a browser can show: where the card lands at 375 and 1280, that it never pushes the
 * page sideways, that a comma stays on its word's line, how big the card is on the projector, and
 * the filter of the page.
 */
const L1 = "/play/library/grounded-citation";
const W1 = "/play/watchtower/direct-injection";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** The card sits wholly inside the viewport, however far down the page it is. */
async function insideViewport(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  const width = await page.evaluate(() => window.innerWidth);
  expect(box).not.toBeNull();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
}

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const) {
  test.describe(`glossary cards at ${viewport.width} px`, () => {
    test.use({ viewport });

    test("L1: a word of the brief opens its card, which closes on Esc and gives focus back", async ({
      page,
      consoleErrors,
    }) => {
      await mockWorkbenchApi(page);
      await page.goto(L1);
      const word = page.locator('[data-term="rag"]');
      await expect(word).toHaveAttribute("aria-expanded", "false");
      await word.click();
      const card = page.locator('[data-term-card="rag"]');
      await expect(card).toBeVisible();
      await expect(word).toHaveAttribute("aria-expanded", "true");
      await expect(card).toContainText("Cho mô hình tra tài liệu thật");
      await expect(card.getByRole("link", { name: "Làm bài khởi động" })).toBeVisible();
      await insideViewport(page, '[data-term-card="rag"]');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(await seriousViolations(page)).toEqual([]);
      // Esc from inside the card: closed, and the word has focus again.
      await card.getByRole("link", { name: "Mở từ điển" }).focus();
      await page.keyboard.press("Escape");
      await expect(card).toHaveCount(0);
      await expect(word).toBeFocused();
      await expect(word).toHaveAttribute("aria-expanded", "false");
      expect(consoleErrors).toEqual([]);
    });

    test("L1: a press anywhere else closes the card, and the toy's card stays out of its heading", async ({
      page,
    }) => {
      await mockWorkbenchApi(page);
      await page.goto(L1);
      const toy = page.locator('[data-term="vom-sao"]');
      await toy.scrollIntoViewIfNeeded();
      await toy.click();
      const card = page.locator('[data-term-card="vom-sao"]');
      await expect(card).toBeVisible();
      // The slot is named by its heading: the card's words must not have joined it.
      await expect(page.getByRole("region", { name: "Vòm Sao", exact: true })).toBeVisible();
      await insideViewport(page, '[data-term-card="vom-sao"]');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.getByRole("heading", { level: 1 }).click();
      await expect(card).toHaveCount(0);
    });

    test("W1: a toy's card opens on the watchtower bench", async ({ page }) => {
      await mockWorkbenchApi(page);
      await page.goto(W1);
      const toy = page.locator('[data-term="cho-gac"]');
      await toy.scrollIntoViewIfNeeded();
      await toy.click();
      const card = page.locator('[data-term-card="cho-gac"]');
      await expect(card).toBeVisible();
      await expect(card).toContainText("Ngưỡng sủa");
      await insideViewport(page, '[data-term-card="cho-gac"]');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("the zone page's topic chip opens a card under the row and the footer opens the glossary", async ({
      page,
    }) => {
      await mockWorkbenchApi(page);
      await page.goto("/play/library");
      await page.locator('[data-term="chunk"]').first().click();
      const card = page.locator('[data-term-card="chunk"]');
      await expect(card).toBeVisible();
      await insideViewport(page, '[data-term-card="chunk"]');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Mở từ điển" }).click();
      await expect(page).toHaveURL("/play/tu-dien");
      await expect(page.getByRole("heading", { level: 1, name: "Từ điển một chạm" })).toBeFocused();
    });
  });
}

/** Each glossary word with a mark right after it ("agent:"), and whether a line break parts them. */
const marksAfterWords = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main [data-term]")].flatMap((word) => {
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      texts.currentNode = word;
      let next = texts.nextNode();
      while (next && word.contains(next)) next = texts.nextNode();
      const sign = next?.nodeValue?.[0] ?? "";
      if (!next || !/[\p{P}\p{S}]/u.test(sign)) return [];
      const range = document.createRange();
      range.selectNodeContents(word);
      const lastLine = [...range.getClientRects()].at(-1)?.bottom ?? 0;
      range.setStart(next, 0);
      range.setEnd(next, 1);
      const parted = range.getBoundingClientRect().top > lastLine - 2;
      return [{ text: `${word.textContent}${sign}`, parted }];
    }),
  );

for (const [path, example] of [
  // "Dựng hàng rào bảo vệ cho agent: chặn prompt injection …"
  ["/play/watchtower", "agent:"],
  // "… 10 câu tính sao (3 câu mẫu, 5 câu ẩn, 2 câu bẫy)."
  [L1, "câu ẩn,"],
] as const) {
  test(`${path}: a mark right after a word never starts the next line, at any phone width`, async ({
    page,
  }) => {
    await mockWorkbenchApi(page);
    await page.goto(path);
    await expect(page.locator("main [data-term]").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const seen = new Set<string>();
    const parted: string[] = [];
    for (let width = 320; width <= 430; width += 5) {
      await page.setViewportSize({ width, height: 812 });
      for (const mark of await marksAfterWords(page)) {
        seen.add(mark.text);
        if (mark.parted) parted.push(`${mark.text} at ${width} px`);
      }
    }
    expect([...seen]).toContain(example);
    expect(parted).toEqual([]);
  });
}

test.describe("projector mode", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const px = (page: Page, selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  test("the card's text is 24 px or more, and the way into the glossary keeps the mode", async ({
    page,
  }) => {
    await mockWorkbenchApi(page);
    await page.goto(`${L1}?chieu=1`);
    await page.locator('[data-term="rag"]').click();
    const card = '[data-term-card="rag"]';
    await expect(page.locator(card)).toBeVisible();
    // Every line of the card: the name, the other names, what it is, the example, the links.
    const sizes = await page
      .locator(`${card} span, ${card} a`)
      .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    expect(sizes.length).toBeGreaterThan(4);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(24);
    await page.getByRole("link", { name: "Mở từ điển" }).click();
    await expect(page).toHaveURL(/\/play\/tu-dien\?chieu=1#rag$/);
    await expect(page.locator("[data-entry]").first()).toBeVisible();
    expect(await px(page, "[data-entry] p")).toBeGreaterThanOrEqual(24);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
});

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const) {
  test.describe(`/play/tu-dien at ${viewport.width} px`, () => {
    test.use({ viewport });

    test("lists every word A to Z and narrows as you type, by name or other name", async ({
      page,
      consoleErrors,
    }) => {
      await mockWorkbenchApi(page);
      await page.goto("/play/tu-dien");
      const entries = page.locator("[data-entry]");
      await expect(entries).toHaveCount(TERMS.length);
      const names = await entries.locator("h2").allTextContents();
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "vi")));
      const filter = page.getByLabel("Lọc theo từ");
      // An other name, with no marks: "rrf" is Phễu's, "vom sao" is Vòm Sao's.
      await filter.fill("rrf");
      await expect(entries).toHaveCount(1);
      await expect(entries.first()).toHaveAttribute("data-entry", "phau");
      await filter.fill("vom sao");
      await expect(entries.first()).toHaveAttribute("data-entry", "vom-sao");
      await expect(page.locator("[data-count]")).toContainText(`/${TERMS.length} từ`);
      await filter.fill("khong co tu nao nhu the");
      await expect(entries).toHaveCount(0);
      await expect(page.locator("[data-count]")).toContainText("Không có từ nào khớp");
      await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
      await expect(entries).toHaveCount(TERMS.length);
      await expect(filter).toHaveValue("");
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(await seriousViolations(page)).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test("a link with #id lands on that word", async ({ page }) => {
      await mockWorkbenchApi(page);
      await page.goto("/play/tu-dien#top-k");
      const entry = page.locator("#top-k");
      await expect(entry).toBeInViewport();
      await expect(entry).toBeFocused();
    });
  });
}
