import { WAY_ON, type View } from "../camera";
import { speakerSpot, type Speaker } from "../layout";

/** A person's "!" badge stands 1.85 above their spot. */
const badge = (who: Speaker) => [speakerSpot(who).x, 1.85, speakerSpot(who).z] as const;

/** World anchors of the DOM labels (art §5.10, campus-scene v0.2 §2.3, npc-cast v0.4 §7.1). */
export const LABEL_ANCHORS = {
  library: [-10.8, 2.9, -3.3],
  watchtower: [10.6, 6.6, -4.8],
  market: [9.0, 2.9, 3.9],
  lan: badge("lan"),
  registrar: badge("registrar"),
  guard: badge("guard"),
  examiner: badge("examiner"),
  operator: badge("operator"),
} as const satisfies Record<string, readonly [number, number, number]>;

export type LabelId = keyof typeof LABEL_ANCHORS;

/**
 * Mounted label elements, filled by WorldLabels' ref callbacks and positioned by the frame
 * loop. Module scope because the labels are DOM next to the canvas while the loop runs inside
 * it; there is one hub per page.
 */
export const labelElements = new Map<LabelId, HTMLElement>();

/**
 * Rendered sizes of the labels (px), kept current by a ResizeObserver in WorldLabels. A label
 * that hides keeps its last size, which decides whether it may show again.
 */
export const labelSizes = new Map<LabelId, { width: number; height: number }>();

/** Keeps labels this far (px) from the edges of the view. */
const LABEL_MARGIN = 8;
/** How far (px) a label may slide off its anchor to come out from under the buttons. */
export const LABEL_SLIDE = 40;
/** How far (px) off a follow view an anchor may be before its label hides. */
const OFF_VIEW = 24;

/**
 * Where a label stands: its middle and its foot, px from the left and the top. On its anchor and
 * inside the view; in a follow view also out from under the top bar and the next-thing button,
 * the shorter way of right and down. Null hides it: its anchor is well off the view, or it would
 * have to slide so far that it seemed to name something else.
 */
export function placeLabel(
  view: View,
  anchorX: number,
  anchorY: number,
  width: number,
  height: number,
): { x: number; foot: number } | null {
  const half = width / 2 + LABEL_MARGIN;
  const x = Math.min(Math.max(anchorX, half), view.width - half);
  // The overview keeps the buttons over sky, and every anchor in view.
  if (view.mode === "overview") return { x, foot: anchorY };
  const off = (at: number, end: number) => at < -OFF_VIEW || at > end + OFF_VIEW;
  if (off(anchorX, view.width) || off(anchorY, view.height)) return null;

  const foot = Math.max(anchorY, view.insetTop + height);
  const below = WAY_ON.height + height;
  const right = WAY_ON.width + width / 2;
  if (x >= right || foot >= below) return foot - anchorY > LABEL_SLIDE ? null : { x, foot };
  if (right - x < below - anchorY && right <= view.width - half) {
    return right - x > LABEL_SLIDE || foot - anchorY > LABEL_SLIDE ? null : { x: right, foot };
  }
  return below - anchorY > LABEL_SLIDE ? null : { x, foot: below };
}

/** The compass needle of the view buttons (hud/ViewControls), turned by the frame loop. */
export const viewNeedle: { element: SVGGElement | null } = { element: null };
