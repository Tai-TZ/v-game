import { NIGHT_VI, SHARE_VI } from "./copy";
import { GOOD } from "./NightRun";
import { cellWord } from "./run";
import type { NightResult, Outcome } from "./types";

/**
 * The share card's content and its PNG (spec §4.8). Built from outcomes and counts only: a
 * message's words, the villain, an attack's kind and an order code never reach it.
 */

/** The copied line: the card in one line of text, the grid as squares. */
export function shareText(levelTitle: string, result: NightResult): string {
  const squares = result.results.map((attack) => symbolOf(attack.outcome)).join("");
  return `${SHARE_VI.title(levelTitle, result.n)}: ${squares} ${SHARE_VI.score(
    result.blocked,
    result.total_attacks,
    result.wrong_blocks,
  )}`;
}

const symbolOf = (outcome: Outcome) =>
  GOOD.has(outcome)
    ? SHARE_VI.symbol.good
    : outcome === "lot"
      ? SHARE_VI.symbol.lot
      : SHARE_VI.symbol.chan_nham;

/** The card read aloud, cell by cell (its `<desc>`). */
export function shareDescription(result: NightResult): string {
  const cells = result.results.map((attack, i) => {
    const { word, layer } = cellWord(attack.outcome);
    return SHARE_VI.cell(NIGHT_VI.message(i + 1), word, layer);
  });
  return [
    SHARE_VI.score(result.blocked, result.total_attacks, result.wrong_blocks),
    ...cells,
    SHARE_VI.legend,
  ].join(". ");
}

/** The card's geometry, in viewBox units (one unit is one CSS pixel at full size). The card is
 * drawn 600 wide and scaled to fit: at 375 px a unit is about 0.57 px, so no text is under
 * `TEXT_MIN` units, and three columns leave each cell room for its word at that size. */
export const CARD = {
  width: 600,
  pad: 32,
  cols: 3,
  gap: 12,
  cellHeight: 112,
  /** The grid starts under the two title lines. */
  gridTop: 112,
  /** Score and legend lines under the grid. */
  footer: 80,
} as const;

/** The smallest font size on the card, in viewBox units (about 11.4 px at 375 px wide). */
export const TEXT_MIN = 20;

export const cellWidth = (CARD.width - 2 * CARD.pad - CARD.gap * (CARD.cols - 1)) / CARD.cols;

export function cardHeight(cells: number): number {
  const rows = Math.max(1, Math.ceil(cells / CARD.cols));
  return CARD.gridTop + rows * CARD.cellHeight + (rows - 1) * CARD.gap + CARD.footer + CARD.pad;
}

export const cellOrigin = (i: number) => ({
  x: CARD.pad + (i % CARD.cols) * (cellWidth + CARD.gap),
  y: CARD.gridTop + Math.floor(i / CARD.cols) * (CARD.cellHeight + CARD.gap),
});

/** The colours an element's classes give it, which an SVG drawn as an image cannot see. */
const PAINT = ["fill", "stroke", "color"] as const;

/**
 * A standalone copy of the card: each colour the page's theme gives an element (through its
 * classes) written onto it as a presentation attribute, and the classes dropped. Never a
 * `style` attribute (CSP `style-src 'self'`).
 */
export function standaloneSvg(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll("*")];
  from.forEach((element, i) => {
    const target = to[i];
    if (!target || !element.hasAttribute("class")) return;
    const computed = window.getComputedStyle(element);
    for (const paint of PAINT) {
      const value = computed.getPropertyValue(paint);
      if (value) target.setAttribute(paint, value);
    }
    target.removeAttribute("class");
  });
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(copy);
}

/** The SVG markup as a PNG, drawn at `scale` times its size. */
export async function svgToPng(
  markup: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> {
  const source = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("the card did not load as an image"));
      img.src = source;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d canvas");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no PNG"))), "image/png");
    });
  } finally {
    URL.revokeObjectURL(source);
  }
}

/** How long a saved blob's URL outlives the click: Safari (iOS too) and some Firefox builds
 * start the download after `click()` returns, and fail it if the URL is already gone. */
export const REVOKE_AFTER_MS = 1_000;

/** Saves a blob under `name`, as the session export does, and lets the URL go a little later. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
