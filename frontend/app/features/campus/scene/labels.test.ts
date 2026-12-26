import { describe, expect, it } from "vitest";

import { cameraCentre, desiredCentre, HOME_YAW, toScreen, viewFor, WAY_ON } from "../camera";
import { LABEL_ANCHORS, LABEL_SLIDE, placeLabel } from "./labels";

/** A phone and a wide window: the camera follows the player in one, shows the campus in the other. */
const phone = viewFor(375, 812);
const wide = viewFor(1280, 800);
const WIDTH = 100;
const HEIGHT = 26;
/** Foot of a label whose top edge touches the next-thing button's zone, or the top bar's row. */
const UNDER_BUTTON = WAY_ON.height + HEIGHT;
const UNDER_BAR = phone.insetTop + HEIGHT;
/** Middle of a label whose left edge touches the next-thing button's zone. */
const PAST = WAY_ON.width + WIDTH / 2;

const place = (x: number, y: number, view = phone) => placeLabel(view, x, y, WIDTH, HEIGHT);

describe("where a label stands", () => {
  it("is on its anchor where no button is", () => {
    expect(phone.mode).toBe("follow");
    expect(place(180, 400)).toEqual({ x: 180, foot: 400 });
    expect(place(80, UNDER_BUTTON)).toEqual({ x: 80, foot: UNDER_BUTTON });
    expect(place(PAST, UNDER_BAR)).toEqual({ x: PAST, foot: UNDER_BAR });
  });

  it("stays inside the view, whatever its anchor does", () => {
    expect(place(10, 400)).toEqual({ x: 58, foot: 400 });
    expect(place(370, 400)).toEqual({ x: 317, foot: 400 });
    expect(place(10, 400, wide)).toEqual({ x: 58, foot: 400 });
  });

  it("slides down out from under the next-thing button, and only as far as it must", () => {
    expect(place(80, UNDER_BUTTON - 1)).toEqual({ x: 80, foot: UNDER_BUTTON });
    expect(place(80, UNDER_BUTTON - LABEL_SLIDE)).toEqual({ x: 80, foot: UNDER_BUTTON });
  });

  it("slides right instead where that is the shorter way", () => {
    expect(place(PAST - 9, UNDER_BUTTON - 45)).toEqual({ x: PAST, foot: UNDER_BUTTON - 45 });
    expect(place(PAST - 9, UNDER_BUTTON - 5)).toEqual({ x: PAST - 9, foot: UNDER_BUTTON });
  });

  it("does not slide right past the edge of the view", () => {
    // 235 + 134 px and the margin do not fit 375.
    expect(placeLabel(phone, 295, UNDER_BUTTON - 12, 134, HEIGHT)).toEqual({
      x: 295,
      foot: UNDER_BUTTON,
    });
  });

  it("has only the top bar to clear past the next-thing button", () => {
    expect(place(PAST, UNDER_BAR - 10)).toEqual({ x: PAST, foot: UNDER_BAR });
    expect(place(PAST, UNDER_BAR - LABEL_SLIDE)).toEqual({ x: PAST, foot: UNDER_BAR });
  });

  it("hides when the way out would leave what it names", () => {
    expect(place(80, UNDER_BUTTON - LABEL_SLIDE - 1)).toBeNull();
    expect(place(PAST, UNDER_BAR - LABEL_SLIDE - 1)).toBeNull();
    // Right is the shorter way here, and still too long; then short, with the bar too far up.
    expect(place(PAST - LABEL_SLIDE, UNDER_BAR)).toEqual({ x: PAST, foot: UNDER_BAR });
    expect(place(PAST - LABEL_SLIDE - 1, UNDER_BAR)).toBeNull();
    expect(place(PAST - 5, UNDER_BAR - LABEL_SLIDE - 1)).toBeNull();
  });

  it("hides with an anchor well off the view, on every side", () => {
    expect(place(-24, 400)).not.toBeNull();
    expect(place(-25, 400)).toBeNull();
    expect(place(399, 400)).not.toBeNull();
    expect(place(400, 400)).toBeNull();
    expect(place(180, 836)).not.toBeNull();
    expect(place(180, 837)).toBeNull();
  });

  it("never meets the next-thing button in the overview, whichever way the campus is turned", () => {
    // Wider and higher than any label drawn: a zone's name with its state and last night, the
    // operations room's under its operator's badge, a badge alone.
    const zone = [200, 44] as const;
    const sizes: Partial<Record<string, readonly [number, number]>> = {
      library: zone,
      watchtower: zone,
      market: zone,
      operator: [150, 60],
    };
    // The first is the smallest window that shows the whole campus.
    for (const [w, h] of [
      [1060, 650],
      [1280, 720],
      [1920, 1080],
    ] as const) {
      const view = viewFor(w, h);
      expect(view.mode).toBe("overview");
      for (const turn of [0, 1, 2, 3]) {
        const yaw = HOME_YAW + (turn * Math.PI) / 2;
        const middle = { sx: 0, sy: 0 };
        const centre = cameraCentre(desiredCentre(middle, middle, view, false, yaw), view);
        for (const [id, [x, y, z]] of Object.entries(LABEL_ANCHORS)) {
          const [width, height] = sizes[id] ?? [28, 28];
          const at = toScreen(x, y, z, yaw);
          const left = w / 2 + (at.sx - centre.sx) * view.zoom - width / 2;
          const top = h / 2 - (at.sy - centre.sy) * view.zoom - height;
          const clear = left >= WAY_ON.width || top >= WAY_ON.height;
          expect(clear, `${id}, ${w}×${h}, turned ${turn * 90}°`).toBe(true);
        }
      }
    }
  });

  it("stays on its anchor in the overview, whose corners are sky", () => {
    expect(wide.mode).toBe("overview");
    expect(place(80, 60, wide)).toEqual({ x: 80, foot: 60 });
    expect(place(640, 900, wide)).toEqual({ x: 640, foot: 900 });
  });
});
