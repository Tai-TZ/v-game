import { afterEach, describe, expect, it, vi } from "vitest";

import { scrollKey } from "./scroll";

const at = (pathname: string, hash = "", key = "default") => ({ pathname, hash, key });

afterEach(() => vi.unstubAllGlobals());

describe("scrollKey", () => {
  it("tells the first page of a visit from its own hash entry (both have the key 'default')", () => {
    const page = scrollKey(at("/play/library/grounded-citation"));
    const hash = scrollKey(at("/play/library/grounded-citation", "#cau-1"));
    expect(page).not.toBe(hash);
  });

  it("keeps the history key of every entry the router made", () => {
    expect(scrollKey(at("/play/library", "", "k1"))).toBe("k1");
    expect(scrollKey(at("/play/library", "#cau-1", "k2"))).toBe("k2");
  });

  // React Router writes a key of our own into the page's HTML, where its script looks up that one
  // place for every visit; with none of our own it looks up the visit's entry.
  it("is the entry's own in the HTML the build writes, whatever that entry turns out to be", () => {
    vi.stubGlobal("window", undefined);
    expect(scrollKey(at("/play/tu-dien"))).toBe("default");
  });
});
