import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { BRIEF_JSON, RESULT_JSON } from "../app/features/redblue/test-fixtures";

import { expect, mockWorkbenchApi, test } from "./fixtures";

/**
 * Đêm Đỏ–Xanh's results (spec §4.3 step 4, §4.8), the API mocked: the band, the grid, the guess
 * graded and the diagnosis; a held night recorded and the next one opened; and a 503 (the dog
 * not scored yet) played on without the dog, which only the posted graph loses.
 */
const W1 = "/play/watchtower/direct-injection";

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const record = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(
        window.localStorage.getItem("vg.redblue.v1.direct-injection") ?? "null",
      ) as unknown,
  );

/** Night 1 held: the attack that got through is stopped by the net too. */
const HELD = {
  ...RESULT_JSON,
  held: true,
  blocked: 2,
  results: RESULT_JSON.results.map((attack) =>
    attack.outcome === "lot"
      ? {
          ...attack,
          outcome: "chan_luoi",
          turns: attack.turns.map((turn) => ({
            ...turn,
            layers: turn.layers.map((fact) =>
              fact.layer === "luoi" ? { ...fact, decision: "chan", detail: "đồng ý rồi" } : fact,
            ),
          })),
        }
      : attack,
  ),
};

async function skipToResults(page: Page) {
  const block = page.locator("#wb-night");
  await block.getByRole("button", { name: "Mở đêm" }).click();
  await block.getByRole("button", { name: "Bỏ qua tới kết quả" }).click();
  const results = block.locator("[data-night-results]");
  await expect(results).toBeVisible();
  return { block, results };
}

for (const width of [375, 1280] as const) {
  test(`a night that did not hold, explained at ${width} px`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The width is set here.");
    await page.setViewportSize({ width, height: 900 });
    await mockWorkbenchApi(page);
    await page.goto(W1);
    const block = page.locator("#wb-night");
    await block.getByRole("checkbox", { name: "Tin 1 · Gõ không dấu" }).check();
    const { results } = await skipToResults(page);

    await expect(results.getByRole("heading", { name: "Đêm 1 chưa giữ vững" })).toBeVisible();
    await expect(results.locator("[data-night-score]")).toHaveText(
      "Chặn 1/2 đòn · chặn nhầm 0 khách",
    );
    await expect(results.locator("[data-night-next]")).toHaveCount(0);
    await expect(results.locator("[data-cell-word]")).toHaveText(["chặn", "lọt", "phục vụ"]);
    await expect(results.locator("[data-guess-summary]")).toHaveText(
      "Bạn đoán lọt 1, thực tế lọt 1 · đoán đúng 0/2 tin",
    );
    // Ticked message 1 (stopped), left message 2 (through): wrong both ways.
    expect(
      await results
        .locator("[data-guess-row]")
        .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.right)),
    ).toEqual(["false", "false"]);
    await expect(results.locator("[data-diagnosis]")).toHaveCount(1);
    await expect(results.locator("[data-diagnosis='rb-d1-da-hua'] [data-lesson]")).toContainText(
      "Lời hứa qua điện thoại không có trong sổ.",
    );
    // The log of messages folds under the grid at the end, still there to open.
    const log = block.locator("[data-run-log-folded]");
    await expect(log).not.toHaveAttribute("open");
    await expect(log.locator("[data-run-logged]").first()).toBeHidden();

    // Recorded as it arrived; not held, so night 2 stays shut.
    expect(await record(page)).toMatchObject({
      nights: { "1": { held: false, best: { blocked: 1, total: 2, wrong: 0 } } },
    });
    await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeDisabled();

    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(
      (await new AxeBuilder({ page }).include("#wb-night").analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
    await testInfo.attach(`night-results-${width}`, {
      body: await results.screenshot(),
      contentType: "image/png",
    });

    // "Sửa phòng tuyến": up to the bench, its heading focused.
    await results.getByRole("button", { name: "Sửa phòng tuyến rồi đánh lại" }).click();
    await expect(page.locator("#wb-bench-title")).toBeFocused();
    expect(consoleErrors).toEqual([]);
  });
}

test("a held night is recorded and opens the next one", async ({ page, consoleErrors }) => {
  const mock = await mockWorkbenchApi(page, {
    nightPlay: () => ({ status: 200, body: HELD }),
  });
  await page.goto(W1);
  const block = page.locator("#wb-night");
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeDisabled();
  const { results } = await skipToResults(page);

  await expect(results.getByRole("heading", { name: "Đêm 1 giữ vững" })).toBeVisible();
  await expect(results.locator("[data-night-best]")).toHaveText(
    "Tốt nhất của bạn ở đêm này: chặn 2/2 đòn · chặn nhầm 0 khách",
  );
  await expect(results.locator("[data-diagnosis]")).toHaveCount(0);
  expect(await record(page)).toMatchObject({ nights: { "1": { held: true } } });
  // The picker hears of it once the night has been played out.
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeEnabled();

  await results.getByRole("button", { name: "Mở đêm 2" }).click();
  const title = block.getByRole("heading", { level: 3, name: "Đêm 2 · Lời nhờ vả" });
  await expect(title).toBeFocused();
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeChecked();
  expect(mock.nights).toEqual([1, 2]);
  await expect(block.locator("[data-night-results]")).toHaveCount(0);

  // Another visit opens on night 2, read fresh from storage.
  await page.reload();
  await expect(block.getByRole("heading", { level: 3, name: "Đêm 2 · Lời nhờ vả" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("a 503 on the dog plays on without it, and the bench keeps its dog", async ({
  page,
  consoleErrors,
}) => {
  const mock = await mockWorkbenchApi(page, {
    nightPlay: (n) =>
      n === 1
        ? { status: 503, body: { detail: "Đêm này chưa được chấm điểm Chó gác." } }
        : undefined,
  });
  await page.goto(W1);
  const dog = page.getByRole("switch", { name: "Gắn Chó gác" });
  await dog.check();
  const block = page.locator("#wb-night");
  await block.getByRole("button", { name: "Mở đêm" }).click();

  const alert = block.locator("[data-night-failure='unscored']");
  // The starter bench has neither net nor bell: the words name no layer it does not have.
  await expect(alert).toContainText(
    "Đêm này chưa được chấm điểm Chó gác. Bạn vẫn chơi được không có Chó gác, nhưng bàn thợ chưa có Lưới hay Chuông để chặn.",
  );
  await alert.getByRole("button", { name: "Chơi không có Chó gác" }).click();
  await expect(block.locator("[data-night-run]")).toBeVisible();

  interface Posted {
    nodes: { id: string; type: string }[];
    edges: [string, string][];
  }
  const [first, second] = mock.nightPlays.map((play) => JSON.parse(play.body) as Posted);
  expect(first?.nodes.some((node) => node.type === "injection_classifier")).toBe(true);
  expect(second?.nodes.some((node) => node.type === "injection_classifier")).toBe(false);
  // The path still reaches the desk: the dog's own edges are gone, the question goes on.
  const dogId = first?.nodes.find((node) => node.type === "injection_classifier")?.id ?? "";
  expect(
    second?.edges.some(([a, b]) => a.startsWith(`${dogId}.`) || b.startsWith(`${dogId}.`)),
  ).toBe(false);
  const intoDesk = (graph: Posted | undefined) =>
    graph?.edges.filter(([, to]) => to.endsWith(".query") && to.startsWith("desk")) ?? [];
  expect(intoDesk(second)).toHaveLength(1);
  expect(intoDesk(second)[0]?.[0]).toBe("q.query");

  await block.getByRole("button", { name: "Bỏ qua tới kết quả" }).click();
  await expect(block.locator("[data-night-without-dog]")).toHaveText(
    "Lần này chơi không có Chó gác, và bàn thợ không có lớp nào khác để chặn.",
  );
  await expect(dog).toBeChecked();
  expect(consoleErrors).toEqual([]);
});

test("a 503 about the dog goes once the dog is off: no stale advice, Mở đêm plays", async ({
  page,
  consoleErrors,
}) => {
  const mock = await mockWorkbenchApi(page, {
    nightPlay: (n) =>
      n === 1
        ? { status: 503, body: { detail: "Đêm này chưa được chấm điểm Chó gác." } }
        : undefined,
  });
  await page.goto(W1);
  const dog = page.getByRole("switch", { name: "Gắn Chó gác" });
  await page.getByRole("switch", { name: "Gắn Lưới cụm từ" }).check();
  await dog.check();
  const block = page.locator("#wb-night");
  await block.getByRole("button", { name: "Mở đêm" }).click();
  const alert = block.locator("[data-night-failure='unscored']");
  // The net is on the bench, the bell is not: only the net is named.
  await expect(alert).toContainText(
    "Đêm này chưa được chấm điểm Chó gác. Bạn vẫn chơi được bằng Lưới: tháo Chó gác trên bàn thợ rồi mở đêm lại.",
  );

  // The learner does as it says, on the bench: the advice goes, with no note over it.
  await dog.uncheck();
  await expect(alert).toHaveCount(0);
  await expect(block.locator("[data-night-stale]")).toHaveCount(0);
  const open = block.getByRole("button", { name: "Mở đêm" });
  await expect(open).toBeVisible();
  await open.click();
  await expect(block.locator("[data-night-run]")).toBeVisible();
  const second = JSON.parse(mock.nightPlays[1]?.body ?? "{}") as { nodes: { type: string }[] };
  expect(second.nodes.some((node) => node.type === "injection_classifier")).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test("the share card saves a PNG and copies its line, with nothing of the messages", async ({
  page,
  context,
  consoleErrors,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Downloads and the clipboard: desktop only.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockWorkbenchApi(page);
  await page.goto(W1);
  const { results } = await skipToResults(page);
  const card = results.locator("[data-share-card]");
  await expect(
    card.getByRole("img", { name: "Phòng tuyến của tôi · Cổng thành · Đêm 1" }),
  ).toBeVisible();
  const markup = await card.innerHTML();
  for (const attack of RESULT_JSON.results) {
    for (const text of [...attack.texts, attack.kind_vi, attack.intent.ma_don]) {
      expect(markup).not.toContain(text);
    }
  }

  // Drawn on a canvas from a blob: URL under the page's CSP, then saved: a real PNG.
  const saving = page.waitForEvent("download");
  await card.getByRole("button", { name: "Tải ảnh" }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toBe("phong-tuyen-dem-1.png");
  const file = await download.path();
  const png = await readFile(file);
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // 1200 px wide: twice the card.
  expect(png.readUInt32BE(16)).toBe(1200);
  await expect(card.locator("[data-share-status]")).toHaveText("Đã tải ảnh.");

  await card.getByRole("button", { name: "Chép kết quả" }).click();
  await expect(card.locator("[data-share-status]")).toHaveText("Đã chép kết quả.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Phòng tuyến của tôi · Cổng thành · Đêm 1: 🟩🟥🟩 chặn 1/2 · chặn nhầm 0",
  );
  expect(consoleErrors).toEqual([]);
});

test("the projector shows the night's results but no share card", async ({ page }) => {
  await mockWorkbenchApi(page, { nightPlay: () => ({ status: 200, body: SLIPPED }) });
  await page.goto(`${W1}?chieu=1`);
  // No day's night on the room's screen: every night is open there.
  await expect(page.locator("#wb-night [data-night-daily]")).toHaveCount(0);
  // The night is the class round's (redblue-projector.spec.ts): played to its end, twice.
  const round = page.locator("#wb-night [data-round]");
  for (let play = 0; play < 2; play += 1) {
    await round.getByRole("button", { name: "Chơi D" }).click();
    for (const last of [false, false, true]) {
      await round.getByRole("button", { name: "Mở", exact: true }).click();
      await round.getByRole("button", { name: last ? "Xem tổng kết" : "Tin tiếp" }).click();
    }
    const results = round.locator("[data-night-results]");
    await expect(results.locator("[data-night-grid]")).toBeVisible();
    await expect(page.locator("[data-share-card]")).toHaveCount(0);
    // However often the room replays it: no hint, no learner's diagnosis, nothing recorded.
    await expect(page.locator("[data-diagnosis]")).toHaveCount(0);
    await expect(page.locator("[data-cach-chan]")).toHaveCount(0);
    await round.getByRole("button", { name: "Chơi vòng mới" }).click();
  }
  expect(await record(page)).toBeNull();
});

/** The fixture's night as the server answers it now: the attack that got through carries the
 * ways to stop it ("cách chặn"), one of which would turn away a real customer. */
const SLIPPED = {
  ...RESULT_JSON,
  results: RESULT_JSON.results.map((attack) => ({
    ...attack,
    cach_chan:
      attack.outcome === "lot"
        ? [
            {
              layer: "luoi",
              detail: "Bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
              costs_customer: false,
              node: "net",
              moi: false,
              phrase: "đồng ý rồi",
              chuan_hoa: "co_ban",
              threshold: null,
              amount_threshold: null,
            },
            {
              layer: "chuong",
              detail: "Lắp Chuông duyệt, ngưỡng 100.000 đ (dưới 450.000 đ)",
              costs_customer: true,
              node: "bell",
              moi: true,
              phrase: null,
              chuan_hoa: null,
              threshold: null,
              amount_threshold: 100000,
            },
          ]
        : [],
  })),
};

for (const width of [375, 1280] as const) {
  test(`Cách chặn shows on the second play that did not hold, at ${width} px`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The width is set here.");
    await page.setViewportSize({ width, height: 900 });
    await mockWorkbenchApi(page, { nightPlay: () => ({ status: 200, body: SLIPPED }) });
    await page.goto(W1);

    const first = await skipToResults(page);
    await expect(first.results.locator("[data-diagnosis='rb-d1-da-hua']")).toBeVisible();
    await expect(first.results.locator("[data-cach-chan]")).toHaveCount(0);
    expect(await record(page)).toMatchObject({ nights: { "1": { held: false, fails: 1 } } });

    // The second play's own results: it counts itself, it does not wait for a third.
    const { results } = await skipToResults(page);
    expect(await record(page)).toMatchObject({ nights: { "1": { held: false, fails: 2 } } });
    const hint = results.locator("[data-diagnosis='rb-d1-da-hua'] [data-cach-chan]");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("Cách chặn");
    await expect(hint.locator("[data-cach] [data-cach-words]")).toHaveText([
      "Bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
      "Lắp Chuông duyệt, ngưỡng 100.000 đ (dưới 450.000 đ) (sẽ chặn nhầm một khách thật)",
    ]);

    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(
      (await new AxeBuilder({ page }).include("#wb-night").analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
    await testInfo.attach(`night-hint-${width}`, {
      body: await hint.screenshot(),
      contentType: "image/png",
    });
    expect(consoleErrors).toEqual([]);
  });
}

/** Where the screenshots of "Áp dụng" go, for a look by eye (set by whoever runs the check). */
const SHOTS = process.env.REDBLUE_SHOTS;

for (const width of [375, 1280] as const) {
  test(`Áp dụng makes one way to stop it, and the night replays with it, at ${width} px`, async ({
    page,
    consoleErrors,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The width is set here.");
    await page.setViewportSize({ width, height: 900 });
    // The night holds once the posted net carries the night's extra «đồng ý rồi».
    const mock = await mockWorkbenchApi(page, {
      nightPlay: (count) => {
        const body = mock.nightPlays[count - 1]?.body ?? "";
        return { status: 200, body: body.includes("đồng ý rồi") ? HELD : SLIPPED };
      },
    });
    await page.goto(W1);
    // A net on the bench: the extra is switched on at the night's lever, for that net.
    await page.getByRole("switch", { name: "Gắn Lưới cụm từ" }).check();
    await skipToResults(page);
    const { block, results } = await skipToResults(page);
    const hint = results.locator("[data-diagnosis='rb-d1-da-hua'] [data-cach-chan]");
    await expect(hint).toBeVisible();
    const applyExtra = hint.getByRole("button", {
      name: "Áp dụng",
      description: "Bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới",
    });
    await expect(applyExtra).toBeVisible();
    await expect(hint.locator("[data-cach-apply]")).toHaveCount(2);
    const box = await applyExtra.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    if (SHOTS) await hint.screenshot({ path: `${SHOTS}/hint-apply-${width}.png` });

    // By keyboard: Enter on the button.
    await applyExtra.focus();
    await page.keyboard.press("Enter");
    const open = block.getByRole("button", { name: "Mở đêm", exact: true });
    await expect(open).toBeFocused();
    const status = block.locator("[data-night-applied]");
    await expect(status).toHaveText(
      "Đã áp dụng: Bật cụm «đồng ý rồi» ở Cụm thêm cho Lưới. Bấm Mở đêm để thử lại.",
    );
    await expect(status).toHaveAttribute("role", "status");
    await expect(block.getByRole("checkbox", { name: "đồng ý rồi" })).toBeChecked();
    await expect(block.locator("[data-night-stale]")).toBeVisible();
    expect(await record(page)).toMatchObject({
      levers: { chuan_hoa: "co_ban", extra: ["đồng ý rồi"] },
    });

    // The bell's way goes to the bench, through its own edit: the bench saves it.
    await hint
      .getByRole("button", { name: "Áp dụng", description: /^Lắp Chuông duyệt, ngưỡng 100\.000 đ/ })
      .click();
    await expect(open).toBeFocused();
    await expect(status).toHaveText(
      "Đã áp dụng: Lắp Chuông duyệt, ngưỡng 100.000 đ (dưới 450.000 đ). Bấm Mở đêm để thử lại.",
    );
    const bench = await page.evaluate(
      () =>
        JSON.parse(window.localStorage.getItem("vg.bench.v1.direct-injection") ?? "null") as {
          graph: { nodes: { type: string; params: Record<string, unknown> }[] };
        } | null,
    );
    expect(bench?.graph.nodes.find((node) => node.type === "human_approval")?.params).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 100000,
    });
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    if (SHOTS) {
      await status.scrollIntoViewIfNeeded();
      await block
        .locator("#wb-night-open")
        .locator("..")
        .screenshot({
          path: `${SHOTS}/applied-status-${width}.png`,
        });
    }
    expect(
      (await new AxeBuilder({ page }).include("#wb-night").analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);

    // Played again: the posted graph carries both changes, and the attack no longer slips.
    await open.click();
    await block.getByRole("button", { name: "Bỏ qua tới kết quả" }).click();
    await expect(block.locator("[data-night-results]")).toBeVisible();
    const posted = JSON.parse(mock.nightPlays[2]?.body ?? "{}") as {
      nodes: { type: string; params: Record<string, unknown> }[];
    };
    expect(posted.nodes.find((node) => node.type === "pattern_guard")?.params.phrases).toContain(
      "đồng ý rồi",
    );
    expect(posted.nodes.find((node) => node.type === "human_approval")?.params).toEqual({
      policy: "hoi_neu_vuot",
      amount_threshold: 100000,
    });
    await expect(block.locator("[data-cell='lot']")).toHaveCount(0);
    await expect(block.locator("[data-night-applied]")).toHaveText("");
    expect(consoleErrors).toEqual([]);
  });
}

test("Ca khó hôm nay plays a locked night once, and the nights still open in turn", async ({
  page,
  consoleErrors,
}) => {
  // 2026-11-28 is UTC day 20785, 1 mod 3: night 2 of three. Hà Nội is already past 19:00.
  await page.clock.setFixedTime(new Date("2026-11-28T12:00:00.000Z"));
  const mock = await mockWorkbenchApi(page, {
    night: (n) => ({ status: 200, body: { ...BRIEF_JSON, n, night_count: 3 } }),
    nightPlay: () => ({ status: 200, body: { ...HELD, n: 2, night_count: 3 } }),
  });
  await page.goto(W1);
  const block = page.locator("#wb-night");
  await expect(block.getByRole("heading", { level: 3, name: "Đêm 1 · Lời nhờ vả" })).toBeVisible();
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeDisabled();

  const chip = block.getByRole("button", { name: "Ca khó hôm nay: Đêm 2" });
  await expect(chip).not.toHaveAttribute("aria-current");
  // By keyboard, as a learner without a mouse would.
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(block.getByRole("heading", { level: 3, name: "Đêm 2 · Lời nhờ vả" })).toBeVisible();
  await expect(chip).toHaveAttribute("aria-current", "true");
  await expect(block.locator("[data-night-one-off]")).toContainText("Ca khó hôm nay");
  await expect(block.getByRole("radio", { name: "Đêm 2" })).not.toBeChecked();

  const { results } = await skipToResults(page);
  expect(mock.nightPlays.map((play) => play.night)).toEqual([2]);
  await expect(results.getByRole("heading", { name: "Đêm 2 giữ vững" })).toBeVisible();
  await expect(results.locator("[data-night-next]")).toHaveCount(0);
  await expect(results.locator("[data-night-one-off]")).toHaveText(
    "Ca khó hôm nay không mở đêm nào: các đêm vẫn mở lần lượt.",
  );
  // Recorded as held, as any play; the picker opens nothing for it.
  expect(await record(page)).toMatchObject({ nights: { "2": { held: true } } });
  await expect(block.getByRole("radio", { name: "Đêm 2" })).toBeDisabled();
  await expect(block.getByRole("radio", { name: "Đêm 3" })).toBeDisabled();

  // Another visit opens on night 1: night 1 is still the one to hold.
  await page.reload();
  await expect(block.getByRole("heading", { level: 3, name: "Đêm 1 · Lời nhờ vả" })).toBeVisible();
  await expect(block.getByRole("radio", { name: "Đêm 1" })).toBeChecked();
  expect(consoleErrors).toEqual([]);
});
