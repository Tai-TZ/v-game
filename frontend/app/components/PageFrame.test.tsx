import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useHydrated } from "~/lib/useHydrated";
import { hydratePage, removePages } from "~/test-hydrate";

import { PageFrame } from "./PageFrame";

// What React Router's script in a pre-rendered page has done by the time any module runs: the
// entry this document opened on has a key of its own, not "default".
vi.hoisted(() => window.history.replaceState({ key: "k0" }, ""));

afterEach(removePages);

const frame = (title: string) => (
  <PageFrame back="/play" backLabel="Về khuôn viên">
    <h1>{title}</h1>
  </PageFrame>
);

/** A page that stands in for its shell, as the zone and level pages do. */
function ShellThenPage() {
  return useHydrated() ? <div>{frame("Cả trang")}</div> : frame("Khung");
}

describe("where a page puts the focus", () => {
  it("leaves it alone on the page this document opened on, pre-rendered or not", async () => {
    const { container } = await hydratePage(frame("Thư viện"), "/play/library", { key: "k0" });
    expect(container.querySelector("h1")?.textContent).toBe("Thư viện");
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves it alone when the whole page takes the place of its shell", async () => {
    const { container } = await hydratePage(<ShellThenPage />, "/play/library", { key: "k0" });
    expect(container.querySelector("h1")?.textContent).toBe("Cả trang");
    expect(document.activeElement).toBe(document.body);
  });

  it("moves it to the title of a page reached by a link", async () => {
    const { container, router } = await hydratePage(frame("Thư viện"), "/play/library", {
      key: "k0",
    });
    await act(() => router.navigate("/play/library/grounded-citation"));
    // One route here, so the frame stays mounted and only the address changes.
    expect(router.state.location.key).not.toBe("k0");
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });
});
