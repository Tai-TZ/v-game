import { useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { hydratePage, removePages } from "./test-hydrate";

afterEach(removePages);

/** Reads the query while hydrating: what `useHydrated` is there to prevent. */
function Careless() {
  return <a href={`/play${useLocation().search}`}>Khuôn viên</a>;
}

describe("hydratePage", () => {
  // Every page's "no complaints" test leans on this: a helper that heard nothing would pass them all.
  it("hears React when a page is not what the build wrote", async () => {
    const { html, complaints } = await hydratePage(<Careless />, "/play/library?chieu=1");
    expect(html).toBe('<a href="/play">Khuôn viên</a>');
    expect(complaints.join("\n")).toContain("didn't match");
  });
});
