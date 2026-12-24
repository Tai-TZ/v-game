import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { hydratePage, removePages } from "~/test-hydrate";

import { useHydrated } from "./useHydrated";

function Probe({ seen }: { seen: boolean[] }) {
  const hydrated = useHydrated();
  seen.push(hydrated);
  return <p>{hydrated ? "trình duyệt vẽ" : "bản build vẽ"}</p>;
}

afterEach(() => {
  cleanup();
  removePages();
});

describe("useHydrated", () => {
  it("is false in the build's HTML and while React takes that HTML over, then true", async () => {
    const seen: boolean[] = [];
    const { html, container, complaints } = await hydratePage(<Probe seen={seen} />, "/play");
    expect(html).toContain("bản build vẽ");
    expect(complaints).toEqual([]);
    expect(seen).toEqual([false, false, true]); // the build, the hydration, right after it
    expect(container.textContent).toBe("trình duyệt vẽ");
  });

  it("is true from the first render of a page the browser draws itself", () => {
    const seen: boolean[] = [];
    render(<Probe seen={seen} />);
    expect(seen).toEqual([true]);
  });
});
