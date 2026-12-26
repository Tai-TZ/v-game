import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRoutesStub, useLoaderData, useRouteError } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseThemeIndex, parseThemeManifest } from "~/features/theme/schema";

import App, { ErrorBoundary, HydrateFallback, Layout, meta, shouldRevalidate } from "./root";
import NotFound, { clientLoader as notFoundLoader } from "./routes/not-found";

const read = (...parts: string[]): unknown =>
  JSON.parse(readFileSync(path.resolve(process.cwd(), ...parts), "utf8"));

const themes = parseThemeIndex(read("public", "themes", "index.json"));
const catalog = {
  themes,
  defaultId: themes[0]?.id ?? "",
  manifests: Object.fromEntries(
    themes.map(({ id }) => [id, parseThemeManifest(read("public", "themes", id, "manifest.json"))]),
  ),
};

type AppProps = Parameters<typeof App>[0];
type BoundaryProps = Parameters<typeof ErrorBoundary>[0];

/** The app's own root, dressed in its Layout the way the framework does it, on the real 404. */
const Site = createRoutesStub([
  {
    id: "root",
    path: "/",
    loader: () => ({ catalog }),
    meta: meta as never,
    shouldRevalidate,
    HydrateFallback,
    Component: function Root() {
      const props = { loaderData: useLoaderData<{ catalog: typeof catalog }>() };
      return (
        <Layout>
          <App {...(props as unknown as AppProps)} />
        </Layout>
      );
    },
    ErrorBoundary: function Boundary() {
      const props = { error: useRouteError() };
      return (
        <Layout>
          <ErrorBoundary {...(props as unknown as BoundaryProps)} />
        </Layout>
      );
    },
    children: [
      { index: true, Component: () => <h1>Trang chủ</h1> },
      { path: "play", Component: () => <h1>Khuôn viên</h1> },
      {
        path: "broken",
        loader: () => {
          throw new Error("no such chunk");
        },
        Component: () => null,
      },
      { path: "*", loader: notFoundLoader, Component: NotFound },
    ],
  },
]);

/** Layout draws <html>, so the document itself is the container. */
const open = (url: string) => render(<Site initialEntries={[url]} />, { container: document });

const SITE_TITLE = "V-Game · Học AI thực chiến bằng cách chơi";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  // React warns about Layout's <script> tags on the client, and the stub's manifest has no entry.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the site's title", () => {
  it("uses the separator of every other page, and no em dash anywhere in the head", async () => {
    open("/");
    expect(await screen.findByRole("heading", { name: "Trang chủ" })).toBeTruthy();
    expect(document.title).toBe(SITE_TITLE);
    const description = document.querySelector('meta[name="description"]');
    expect(description?.getAttribute("content")).toMatch(/^Trò chơi học AI/);
    expect(document.head.innerHTML).not.toContain("—");
  });
});

describe("the 404 page", () => {
  it("has a title of its own, that of its heading", async () => {
    open("/khong-co-trang-nay");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeTruthy();
    expect(document.title).toBe("Không tìm thấy trang · V-Game");
  });

  it("offers the campus first, then home, and the title goes back on the way out", async () => {
    open("/khong-co-trang-nay");
    await screen.findByRole("heading", { name: "Không tìm thấy trang" });
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
      [
        ["Vào khuôn viên", "/play"],
        ["Về trang chủ", "/"],
      ],
    );
    fireEvent.click(screen.getByRole("link", { name: "Vào khuôn viên" }));
    expect(await screen.findByRole("heading", { name: "Khuôn viên" })).toBeTruthy();
    expect(document.title).toBe(SITE_TITLE);
  });
});

describe("any other error", () => {
  it("is titled as an error, not as a missing page, and leads home", async () => {
    open("/broken");
    await screen.findByRole("heading", { level: 1, name: "Đã có lỗi xảy ra" });
    expect(document.title).toBe("Đã có lỗi xảy ra · V-Game");
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/"]);
  });
});

describe("a link that prefetches", () => {
  // The root's data is baked into the HTML. Without an opt-out React Router still asks for
  // "<page>.data", and for a level that is no file: production answers with a whole HTML page.
  it("fetches the page's modules and asks for no loader data", async () => {
    open("/khong-co-trang-nay");
    fireEvent.focus(await screen.findByRole("link", { name: "Vào khuôn viên" }));
    await waitFor(() =>
      expect(document.querySelector('link[rel="modulepreload"][href*="stub-path"]')).not.toBeNull(),
    );
    expect(document.querySelectorAll('link[rel="prefetch"]')).toHaveLength(0);
  });
});
