import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { LoadingMaquette } from "./components/LoadingMaquette";
import { buttonClass } from "./components/ui/button";
import { themeBootstrapScript } from "./features/theme/bootstrap";
import { loadThemeCatalog } from "./features/theme/catalog.server";
import { ThemeProvider } from "./features/theme/context";
import { THEME_STYLESHEET_ID, themeAssetUrl, themeStylesheetUrl } from "./features/theme/paths";
import { scrollKey } from "./lib/scroll";
import { AUTHOR } from "./lib/site";

// Runs at build time only (pre-render and SPA shell); the result is embedded in the HTML.
export async function loader() {
  return {
    catalog: await loadThemeCatalog(
      import.meta.env.VITE_DEFAULT_THEME,
      import.meta.env.VITE_THEME_PACKS,
    ),
  };
}

/**
 * That data never changes while the app runs. Saying so keeps a prefetching link from asking for
 * "<page>.data" as well: it would hold nothing new, and an address the build wrote no page for has
 * no such file, so production answers with the whole fallback page.
 */
export const shouldRevalidate = () => false;

const isNotFound = (error: unknown) => isRouteErrorResponse(error) && error.status === 404;
const errorTitle = (error: unknown) =>
  isNotFound(error) ? "Không tìm thấy trang" : "Đã có lỗi xảy ra";

// `error` is what the ErrorBoundary below shows, if it shows: the tab then carries its heading.
export const meta: Route.MetaFunction = ({ error }) => [
  {
    title: error ? `${errorTitle(error)} · V-Game` : "V-Game · Học AI thực chiến bằng cách chơi",
  },
  {
    name: "description",
    content:
      "Trò chơi học AI trên trình duyệt: lắp agent và chạy thật trên câu hỏi của NPC, hoặc chỉnh một hệ thống mô phỏng, rồi tìm ra vì sao nó đúng hay sai.",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const catalog = data?.catalog;
  const themeId = catalog?.defaultId;
  const fontPreloads = themeId ? (catalog.manifests[themeId]?.fonts.preload ?? []) : [];

  return (
    // The bootstrap script may switch data-theme before hydration.
    <html lang="vi" data-theme={themeId} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="author" content={AUTHOR} />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {themeId && (
          <>
            {fontPreloads.map((font) => (
              <link
                key={font}
                rel="preload"
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
                href={themeAssetUrl(themeId, font)}
              />
            ))}
            <link
              id={THEME_STYLESHEET_ID}
              rel="stylesheet"
              href={themeStylesheetUrl(themeId)}
              suppressHydrationWarning
            />
            <script
              // Built from validated theme ids at build time; allowed by a CSP hash.
              // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml
              dangerouslySetInnerHTML={{
                __html: themeBootstrapScript(
                  catalog.themes.map((theme) => theme.id),
                  themeId,
                  catalog.manifests[themeId]?.place.timeZone ?? "Asia/Ho_Chi_Minh",
                ),
              }}
            />
          </>
        )}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={scrollKey} />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <ThemeProvider catalog={loaderData.catalog}>
      <Outlet />
    </ThemeProvider>
  );
}

export function HydrateFallback() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas">
      <div className="flex flex-col items-center gap-4">
        <LoadingMaquette />
        <p role="status" className="text-sm text-fg-muted">
          Đang tải V-Game…
        </p>
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isNotFound(error);
  const detail = notFound
    ? "Đường dẫn này không tồn tại hoặc đã được đổi."
    : "Trang không tải được. Tải lại trang hoặc quay về trang chủ.";

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-4 px-6">
      <h1 className="vg-page-title">{errorTitle(error)}</h1>
      <p className="text-fg-muted">{detail}</p>
      {import.meta.env.DEV && error instanceof Error && (
        <pre className="overflow-x-auto rounded-sm bg-subtle p-4 text-xs">{error.stack}</pre>
      )}
      <div className="mt-2 flex flex-wrap gap-3">
        {notFound && (
          <Link to="/play" prefetch="intent" className={buttonClass()}>
            Vào khuôn viên
          </Link>
        )}
        {/* A plain link: after a failed load the page needs a fresh copy of the app. */}
        <a href="/" className={buttonClass(notFound ? "secondary" : "primary")}>
          Về trang chủ
        </a>
      </div>
    </main>
  );
}
