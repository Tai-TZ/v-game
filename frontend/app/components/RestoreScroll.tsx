import { useLayoutEffect } from "react";
import { useLocation } from "react-router";

import { hashId, keptPosition } from "~/lib/scroll";

/** The first whole page of a document finds its place here; React Router keeps every later one. */
let placed = false;

/**
 * Beside the whole of a page that the build wrote with only its head. A reader who reloads it, or
 * comes back from another site, was further down than that HTML reaches, and React Router leaves
 * the place on a page it did not draw to the browser. This does what React Router does on the
 * pages it draws: the place that was kept, else the part the address names.
 */
export function RestoreScroll() {
  const location = useLocation();
  useLayoutEffect(() => {
    if (placed) return;
    placed = true;
    // After every effect of this commit, and still before the browser paints. Where a loader runs
    // again as the app starts (a warm-up), React Router has noted the reader's place on the page
    // while it was short, and an effect of its own puts them back there with the rest of the page.
    queueMicrotask(() => {
      const y = keptPosition(location);
      if (y !== null) window.scrollTo(0, y);
      else document.getElementById(hashId(location.hash))?.scrollIntoView();
    });
  }, [location]);
  return null;
}
