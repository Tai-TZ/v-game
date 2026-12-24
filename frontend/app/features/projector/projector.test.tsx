import { act, cleanup, renderHook, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { PageFrame } from "~/components/PageFrame";
import { hydratePage, removePages } from "~/test-hydrate";

import { PROJECTOR_CLASS, useProjector, useProjectorClass, withProjector } from "./projector";

afterEach(() => {
  cleanup();
  removePages();
  document.documentElement.classList.remove(PROJECTOR_CLASS);
});

/** A data router, since `setSearchParams` needs one to navigate. */
function at(url: string) {
  let router: ReturnType<typeof createMemoryRouter> | undefined;
  const wrapper = ({ children }: { children: ReactNode }) => {
    router ??= createMemoryRouter([{ path: "*", element: children }], { initialEntries: [url] });
    return <RouterProvider router={router} />;
  };
  return { wrapper, search: () => router?.state.location.search };
}

describe("useProjector", () => {
  it("is on only for ?chieu=1", () => {
    expect(renderHook(useProjector, at("/play/library?chieu=1")).result.current.on).toBe(true);
    expect(renderHook(useProjector, at("/play/library?chieu=0")).result.current.on).toBe(false);
    expect(renderHook(useProjector, at("/play/library")).result.current.on).toBe(false);
  });

  it("leaves by dropping the parameter and keeping any other", () => {
    const route = at("/play/library?x=2&chieu=1");
    const { result } = renderHook(useProjector, route);
    act(() => result.current.exit());
    expect(result.current.on).toBe(false);
    expect(route.search()).toBe("?x=2");
  });
});

describe("projector mode on a page the build wrote", () => {
  // The HTML cannot know the query, and React leaves an attribute that differs as it was: links
  // drawn with the mode while hydrating would keep the address without it, and drop the mode.
  it("comes on once React has the page: the way out, the class and every link", async () => {
    const { html, container, complaints } = await hydratePage(
      <PageFrame back="/play/library" backLabel="Về danh sách màn">
        <h1>Thôi bịa điều luật</h1>
      </PageFrame>,
      "/play/library/grounded-citation?chieu=1",
    );
    expect(html).toContain('href="/play/library"');
    expect(html).not.toContain("Thoát chế độ chiếu");
    expect(complaints).toEqual([]);
    const page = within(container);
    expect(page.getByRole("link", { name: "Về danh sách màn" }).getAttribute("href")).toBe(
      "/play/library?chieu=1",
    );
    expect(page.getByRole("button", { name: "Thoát chế độ chiếu" })).toBeDefined();
    expect(document.documentElement.classList.contains(PROJECTOR_CLASS)).toBe(true);
  });
});

describe("useProjectorClass", () => {
  it("puts the class on <html> while on, and takes it off when the mode or the page goes", () => {
    const root = document.documentElement;
    const { rerender, unmount } = renderHook((on: boolean) => useProjectorClass(on), {
      initialProps: true,
    });
    expect(root.classList.contains(PROJECTOR_CLASS)).toBe(true);
    rerender(false);
    expect(root.classList.contains(PROJECTOR_CLASS)).toBe(false);
    rerender(true);
    unmount();
    expect(root.classList.contains(PROJECTOR_CLASS)).toBe(false);
  });

  it("never touches <html> when off", () => {
    renderHook(() => useProjectorClass(false));
    expect(document.documentElement.classList.contains(PROJECTOR_CLASS)).toBe(false);
  });
});

describe("withProjector", () => {
  it("carries the mode to a zone page, a level and a warm-up, keeping their own query and hash", () => {
    expect(withProjector("/play/watchtower", true)).toBe("/play/watchtower?chieu=1");
    expect(withProjector("/play/watchtower/direct-injection", true)).toBe(
      "/play/watchtower/direct-injection?chieu=1",
    );
    expect(withProjector("/play/library/vi-mo/x?a=1#cau-2", true)).toBe(
      "/play/library/vi-mo/x?a=1&chieu=1#cau-2",
    );
    // Already there: once, not twice.
    expect(withProjector("/play/library?chieu=1", true)).toBe("/play/library?chieu=1");
  });

  it("leaves every link alone off the projector, and the hub, which cannot show the mode", () => {
    expect(withProjector("/play/watchtower", false)).toBe("/play/watchtower");
    expect(withProjector("/play?at=library", true)).toBe("/play?at=library");
    expect(withProjector("/play", true)).toBe("/play");
    expect(withProjector("/", true)).toBe("/");
  });
});
