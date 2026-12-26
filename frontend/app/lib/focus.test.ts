import { afterEach, describe, expect, it, vi } from "vitest";

import { focusOn } from "./focus";

type Drawn = readonly [first: Element | null, last: Element | null];

/** Focus on a field 100 px tall. `drawn`: what is seen at its first line, and at its last. */
function press(drawn: (at: Record<"field" | "words" | "cover", Element>) => Drawn) {
  const [field, words, cover] = [
    document.createElement("div"),
    document.createElement("b"),
    document.createElement("div"),
  ];
  field.append(words);
  document.body.replaceChildren(field, cover);
  field.getBoundingClientRect = () => new DOMRect(20, 300, 200, 100);
  const [first, last] = drawn({ field, words, cover });
  vi.spyOn(document, "elementFromPoint").mockImplementation((x, y) => {
    if (x !== 120) return null;
    if (y === 301) return first;
    return y === 399 ? last : null;
  });
  const focus = vi.spyOn(field, "focus");
  const scroll = vi.spyOn(field, "scrollIntoView");
  focusOn(field);
  return { still: focus.mock.calls[0]?.[0]?.preventScroll, scrolled: scroll.mock.calls };
}

describe("focusOn", () => {
  afterEach(() => vi.restoreAllMocks());

  it("scrolls nothing when all of the target can be seen", () => {
    const left = { still: true, scrolled: [] };
    expect(press(({ field }) => [field, field])).toEqual(left);
    expect(press(({ field, words }) => [words, field])).toEqual(left);
  });

  it("brings it into view when its first or last line is off the screen or covered", () => {
    const shown = { still: false, scrolled: [[{ block: "nearest" }]] };
    expect(press(({ field }) => [field, null])).toEqual(shown);
    expect(press(({ field }) => [null, field])).toEqual(shown);
    expect(press(({ field, cover }) => [field, cover])).toEqual(shown);
    expect(press(() => [null, null])).toEqual(shown);
  });

  it("does nothing without a target", () => {
    expect(() => {
      focusOn(null);
      focusOn(undefined);
    }).not.toThrow();
  });
});
