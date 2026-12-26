/**
 * Focus, then bring the whole target into view: Chromium does not scroll on focus when the
 * target is already partly visible (a heading on the last line at 375 px).
 */
export function focusOn(target: HTMLElement | null | undefined) {
  target?.focus();
  target?.scrollIntoView({ block: "nearest" });
}

/**
 * Focus on what opens something to read, at the top of the screen. Focus alone puts it anywhere
 * on the screen: a fresh result showed its heading on the last line and its stars under the fold.
 */
export function focusAtTop(target: HTMLElement | null | undefined) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
}
