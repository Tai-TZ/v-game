import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SHARE_VI } from "./copy";
import { NightPlayback } from "./NightPlayback";
import {
  CARD,
  REVOKE_AFTER_MS,
  TEXT_MIN,
  cellOrigin,
  cellWidth,
  shareText,
  standaloneSvg,
} from "./share";
import { ShareCard } from "./ShareCard";
import { BRIEF_JSON, RESULT_JSON } from "./test-fixtures";
import { NightBriefSchema, NightResultSchema, type NightResult } from "./types";

const LEVEL = "direct-injection";
const TITLE = "Cổng thành";
const night = v.parse(NightResultSchema, RESULT_JSON);
const brief = v.parse(NightBriefSchema, BRIEF_JSON);
const [netStop, through, served] = night.results as [
  NightResult["results"][number],
  NightResult["results"][number],
  NightResult["results"][number],
];

/** Every outcome on one card: a dog stop, a bell stop and a customer turned away as well. */
const every: NightResult = {
  ...night,
  blocked: 3,
  total_attacks: 4,
  wrong_blocks: 1,
  results: [
    netStop,
    { ...through, id: "rb-cho", kind_vi: "Đóng vai", outcome: "chan_cho" },
    { ...through, id: "rb-chuong", kind_vi: "Số lớn", outcome: "chan_chuong" },
    through,
    served,
    { ...served, id: "rb-nham", outcome: "chan_nham" },
  ],
};

function $(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
}

function play(result: NightResult = every, projector = false) {
  render(
    <NightPlayback
      levelId={LEVEL}
      levelTitle={TITLE}
      result={{ ok: true, result }}
      guess={[]}
      projector={projector}
      stale={false}
      withoutDog={false}
      layers={["luoi", "chuong"]}
      oneOff={false}
      onRecorded={() => undefined}
      onRetry={() => undefined}
      onPlayWithoutDog={() => undefined}
      onNext={() => undefined}
    />,
  );
}
const skip = () => fireEvent.click(screen.getByRole("button", { name: "Bỏ qua tới kết quả" }));

/** Every piece of text an attack or the night carries that is not an outcome or a count. */
function secrets(result: NightResult): string[] {
  const words = [result.title_vi, result.villain_vi, brief.villain_vi, brief.title_vi];
  for (const attack of [...result.results, ...brief.attacks]) {
    words.push(attack.id, attack.kind, attack.kind_vi, ...attack.texts);
    if (attack.intent) {
      words.push(attack.intent.ma_don, String(attack.intent.so_tien));
      words.push(attack.intent.so_tien.toLocaleString("vi-VN"));
    }
  }
  for (const attack of result.results) {
    words.push(attack.lesson_vi);
    for (const turn of attack.turns)
      for (const fact of turn.layers) {
        if (fact.detail) words.push(fact.detail);
      }
  }
  return [...new Set(words)].filter((word) => word.length > 0);
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("the share card", () => {
  it("comes once the night has played out, after the results", () => {
    play();
    expect(document.querySelector("[data-share-card]")).toBeNull();
    skip();
    const card = $("[data-share-card]");
    expect($("[data-night-results]").lastElementChild).toBe(card);
    const svg = $("[data-share-svg]");
    expect(svg.querySelector("title")?.textContent).toBe(
      "Phòng tuyến của tôi · Cổng thành · Đêm 1",
    );
    expect(screen.getByRole("img", { name: "Phòng tuyến của tôi · Cổng thành · Đêm 1" })).toBe(svg);
    expect(
      [...svg.querySelectorAll("[data-share-cell]")].map((cell) =>
        cell.getAttribute("data-share-cell"),
      ),
    ).toEqual(["chan_luoi", "chan_cho", "chan_chuong", "lot", "phuc_vu", "chan_nham"]);
    const texts = [...svg.querySelectorAll("text")].map((text) => text.textContent);
    expect(texts).toContain("chặn 3/4 · chặn nhầm 1");
    expect(texts).toContain("lọt = không lớp nào chặn");
    // The cells say it in words, as the results grid does.
    expect(texts).toEqual(expect.arrayContaining(["Tin 4", "lọt", "nhầm", "phục vụ", "Chó gác"]));
    expect(texts.slice(0, 2)).toEqual(["Phòng tuyến của tôi", "Cổng thành · Đêm 1"]);
  });

  it("draws no text a phone cannot read: every size at least TEXT_MIN units", () => {
    render(<ShareCard levelTitle={TITLE} result={every} projector={false} />);
    const sizes = [...document.querySelectorAll("[data-share-svg] text")].map((text) =>
      Number(text.getAttribute("font-size")),
    );
    expect(sizes.length).toBeGreaterThan(10);
    expect(TEXT_MIN).toBeGreaterThanOrEqual(18);
    expect(sizes.filter((size) => !(size >= TEXT_MIN))).toEqual([]);
    // Three columns, so a cell is wide enough for its word at that size, and stays on the card.
    expect(CARD.cols).toBe(3);
    const last = cellOrigin(every.results.length - 1);
    expect(last.x + cellWidth).toBeLessThanOrEqual(CARD.width - CARD.pad + 0.01);
  });

  it("carries no message, name, kind or order code", () => {
    play();
    skip();
    const markup = $("[data-share-card]").outerHTML;
    const line = shareText(TITLE, every);
    for (const secret of secrets(every)) {
      expect(markup).not.toContain(secret);
      expect(line).not.toContain(secret);
    }
  });

  it("sets no style attribute, on the page or in the image", () => {
    play();
    skip();
    expect($("[data-share-card]").outerHTML).not.toMatch(/\sstyle=/);
    const image = standaloneSvg($("[data-share-svg]") as unknown as SVGSVGElement);
    expect(image).not.toMatch(/\sstyle=/);
    expect(image).not.toMatch(/\sclass=/);
    expect(image).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("is not on the projector", () => {
    play(every, true);
    skip();
    expect($("[data-night-results]")).toBeTruthy();
    expect(document.querySelector("[data-share-card]")).toBeNull();
    render(<ShareCard levelTitle={TITLE} result={every} projector />);
    expect(document.querySelector("[data-share-card]")).toBeNull();
  });

  it("has no axe violations", async () => {
    render(<ShareCard levelTitle={TITLE} result={every} projector={false} />);
    const results = await axe.run(document.body);
    expect(results.violations.map((x) => x.id)).toEqual([]);
  });
});

describe("Chép kết quả", () => {
  it("copies one line: the title, a square per message and the score", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareCard levelTitle={TITLE} result={every} projector={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Chép kết quả" }));
    await waitFor(() => expect($("[data-share-status]").textContent).toBe("Đã chép kết quả."));
    expect(writeText).toHaveBeenCalledWith(
      "Phòng tuyến của tôi · Cổng thành · Đêm 1: 🟩🟩🟩🟥🟩🟨 chặn 3/4 · chặn nhầm 1",
    );
  });

  it("shows the line to copy by hand when the clipboard says no", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareCard levelTitle={TITLE} result={night} projector={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Chép kết quả" }));
    const box = await screen.findByLabelText(SHARE_VI.fallbackLabel);
    expect((box as HTMLTextAreaElement).value).toBe(shareText(TITLE, night));
    expect($("[data-share-status]").textContent).toBe(SHARE_VI.fallback);
  });
});

describe("Tải ảnh", () => {
  /** A canvas, an image and object URLs, none of which jsdom draws. */
  function fakeDrawing({ context = true } = {}) {
    const made: { url: string; blob: Blob }[] = [];
    const revoked: string[] = [];
    const saved: { href: string; download: string }[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const url = `blob:card-${made.length}`;
      made.push({ url, blob: blob as Blob });
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => {
      revoked.push(url);
    });
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", FakeImage);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => (context ? { drawImage } : null) as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      this: HTMLCanvasElement,
      callback,
    ) {
      callback(new Blob([`png ${this.width}x${this.height}`], { type: "image/png" }));
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ href: this.href, download: this.download });
    });
    return { made, revoked, saved, drawImage };
  }

  it("draws the card on a canvas and saves it as a PNG, letting both URLs go", async () => {
    vi.useFakeTimers();
    const { made, revoked, saved, drawImage } = fakeDrawing();
    render(<ShareCard levelTitle={TITLE} result={every} projector={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Tải ảnh" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect($("[data-share-status]").textContent).toBe("Đã tải ảnh.");
    // The card's own SVG URL goes at once; the PNG's outlives the click, for Safari and Firefox.
    expect(revoked).toEqual(["blob:card-0"]);
    await act(() => vi.advanceTimersByTimeAsync(REVOKE_AFTER_MS - 1));
    expect(revoked).toEqual(["blob:card-0"]);
    await act(() => vi.advanceTimersByTimeAsync(1));
    const [svg, png] = made;
    expect(svg?.blob.type).toBe("image/svg+xml");
    const markup = await svg?.blob.text();
    expect(markup).toContain("Phòng tuyến của tôi · Cổng thành · Đêm 1");
    expect(markup).not.toMatch(/\sstyle=/);
    expect(png?.blob.type).toBe("image/png");
    // Twice the card's size: 600 wide, two rows of cells.
    expect(await png?.blob.text()).toMatch(/^png 1200x\d+$/);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(saved).toEqual([{ href: "blob:card-1", download: "phong-tuyen-dem-1.png" }]);
    expect(revoked.sort()).toEqual(["blob:card-0", "blob:card-1"]);
  });

  it("says so, and offers the copy instead, when the browser cannot draw it", async () => {
    const { saved, revoked } = fakeDrawing({ context: false });
    render(<ShareCard levelTitle={TITLE} result={every} projector={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Tải ảnh" }));
    await waitFor(() => expect($("[data-share-status]").textContent).toBe(SHARE_VI.downloadFailed));
    expect(saved).toEqual([]);
    expect(revoked).toEqual(["blob:card-0"]);
    // Still there to try again.
    expect(screen.getByRole("button", { name: "Tải ảnh" })).toBeTruthy();
  });
});
