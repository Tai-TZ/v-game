/** Whether its first and last lines can both be seen: on the screen, cut off and covered by nothing. */
function inSight(target: HTMLElement) {
  const { left, width, top, bottom } = target.getBoundingClientRect();
  return [top + 1, bottom - 1].every((y) =>
    target.contains(document.elementFromPoint(left + width / 2, y)),
  );
}

/**
 * Focus, then bring the whole target into view: Chromium does not scroll on focus when the
 * target is already partly visible (a heading on the last line at 375 px). What can be seen
 * already stays where it is: in a dock stuck to the foot of its column Chromium scrolls to where
 * the target would sit unstuck, and Mở ca moved 208 px away from the press on it.
 */
export function focusOn(target: HTMLElement | null | undefined) {
  if (!target) return;
  const seen = inSight(target);
  target.focus({ preventScroll: seen });
  if (!seen) target.scrollIntoView({ block: "nearest" });
}

/**
 * Focus on what opens something to read, at the top of the screen. Focus alone puts it anywhere
 * on the screen: a fresh result showed its heading on the last line and its stars under the fold.
 */
export function focusAtTop(target: HTMLElement | null | undefined) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
}
