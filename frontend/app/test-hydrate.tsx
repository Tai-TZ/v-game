// Test-only helper (vitest): a page as the build writes it into its HTML, then as the browser takes
// that HTML over. Never imported by app code.
import { act } from "@testing-library/react";
import type { ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  createMemoryRouter,
  createStaticHandler,
  createStaticRouter,
  RouterProvider,
  StaticRouterProvider,
} from "react-router";
import { vi } from "vitest";

import { catalog } from "~/features/micro/test-render";
import { ThemeProvider } from "~/features/theme/context";

const mounted: { root: Root; container: HTMLElement }[] = [];

/** Takes the pages of this test off the document; call it in `afterEach`. */
export function removePages() {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
}

/** What the build writes for `path`: it knows the path, never a query, a hash or a storage. */
export async function buildHtml(page: ReactNode, path: string): Promise<string> {
  const handler = createStaticHandler([{ path: "*", element: page }]);
  const context = await handler.query(new Request(new URL(path, "http://v-game.invalid")));
  if (context instanceof Response) throw new Error(`${path} answered ${context.status}`);
  // What the test kept for the visitor is not there for the build to read.
  const storage = vi.spyOn(Storage.prototype, "getItem").mockReturnValue(null);
  try {
    return renderToString(
      <ThemeProvider catalog={catalog}>
        <StaticRouterProvider
          router={createStaticRouter(handler.dataRoutes, context)}
          context={context}
          hydrate={false}
        />
      </ThemeProvider>,
    );
  } finally {
    storage.mockRestore();
  }
}

/**
 * The build's HTML for the path of `url`, hydrated at `url` itself (query and hash included).
 * `complaints` holds what React said about HTML that is not what it rendered: it repairs text by
 * drawing the page again, and never repairs an attribute. `key` is the history entry's: a page the
 * build wrote has its own from the start, put there by React Router's script in the HTML. `before` is
 * what the visitor does while the page's code is still loading.
 */
export async function hydratePage(
  page: ReactNode,
  url: string,
  { key = "default", before }: { key?: string; before?: (container: HTMLElement) => void } = {},
) {
  const { pathname, search, hash } = new URL(url, "http://v-game.invalid");
  const html = await buildHtml(page, pathname);
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  before?.(container);

  const complaints: string[] = [];
  const logged = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    complaints.push(args.map(String).join(" "));
  });
  const router = createMemoryRouter([{ path: "*", element: page }], {
    initialEntries: [{ pathname, search, hash, key }],
    hydrationData: { loaderData: {} },
  });
  await act(async () => {
    const root = hydrateRoot(
      container,
      <ThemeProvider catalog={catalog}>
        <RouterProvider router={router} />
      </ThemeProvider>,
      { onRecoverableError: (error) => complaints.push(String(error)) },
    );
    mounted.push({ root, container });
    await Promise.resolve();
  });
  logged.mockRestore();
  return { html, container, router, complaints };
}

/**
 * The page's header and the first `parts` elements of its content, to compare a page with the HTML
 * it takes over from: anything not the same would be seen moving. React's own marks between two
 * pieces of text, which only its HTML has, are left out.
 */
export function topOf(root: HTMLElement, parts: number): string[] {
  const content = [...(root.querySelector("main")?.children ?? [])];
  return [...root.querySelectorAll("header"), ...content.slice(0, parts)].map((element) => {
    const copy = element.cloneNode(true) as HTMLElement;
    const marks: Node[] = [];
    const walk = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
    while (walk.nextNode()) marks.push(walk.currentNode);
    for (const mark of marks) mark.parentNode?.removeChild(mark);
    return copy.outerHTML;
  });
}
