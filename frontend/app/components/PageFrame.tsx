import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigation, useRevalidator } from "react-router";

import { buttonClass } from "~/components/ui/button";
import { ChevronLeftIcon } from "~/components/ui/icons";
import { useProjector, useProjectorClass } from "~/features/projector/projector";
import { ProjectorFirstPaint } from "~/features/projector/ProjectorFirstPaint";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { ThemeToggle } from "~/features/theme/ThemeToggle";
import { OPENED_KEY } from "~/lib/scroll";
import { AUTHOR } from "~/lib/site";

const WIDTH = { "3xl": "max-w-3xl", "6xl": "max-w-6xl" } as const;

/** Focus the page's h1 without scrolling: ScrollRestoration owns the scroll position. */
function focusHeading() {
  const heading = document.querySelector<HTMLElement>("main h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** Plain page frame (art §9.1): back link and theme toggle on top, author line at the bottom. */
export function PageFrame({
  back,
  backLabel,
  width = "3xl",
  children,
}: {
  back: string;
  backLabel: string;
  width?: keyof typeof WIDTH;
  children: ReactNode;
}) {
  const box = `mx-auto ${WIDTH[width]} px-4 sm:px-6`;
  // A client-side route change leaves focus on <body> and announces nothing: move it to the new
  // page's h1. Keyed on the pathname, not the history entry: a hash link ("Xem câu #2") and
  // Back to it stay on the page, where the player's place matters. Not on the page this document
  // opened on, where reading starts at the top.
  const { key, pathname } = useLocation();
  const [opened] = useState(key === OPENED_KEY ? pathname : null);
  useEffect(() => {
    if (pathname !== opened) focusHeading();
  }, [pathname, opened]);

  // "Thử lại" on a failed load swaps the page under the focused button, which drops focus to
  // <body>; the location does not change, so the effect above does not run.
  const revalidation = useRevalidator().state;
  const was = useRef(revalidation);
  useEffect(() => {
    if (was.current === "loading" && document.activeElement === document.body) focusHeading();
    was.current = revalidation;
  }, [revalidation]);

  // The next page's data is loading (a sleeping API can take half a minute): say so. "Thử lại"
  // is a revalidation, which leaves the navigation idle.
  const loading = useNavigation().state === "loading" || revalidation === "loading";

  // Projector mode (lesson plan R1): the frame owns the class and the way out, so a zone page
  // and a level behave the same.
  const projector = useProjector();
  useProjectorClass(projector.on);

  return (
    <>
      <ProjectorFirstPaint />
      {/* Projector mode at 375 px (R10): at 175 % the way back, the way out and the theme button
          no longer fit one 16-unit row, which pushed the page 45 px sideways and the way back to
          one word a line. There the row wraps instead; elsewhere it is the same single row. */}
      <header className="h-16 border-b border-line bg-surface chieu:h-auto">
        <div
          className={`${box} flex h-full items-center justify-between gap-4 chieu:min-h-16 chieu:flex-wrap chieu:gap-y-2 chieu:py-2`}
        >
          <ProjectorLink to={back} prefetch="intent" className={buttonClass("inline")}>
            <ChevronLeftIcon />
            {backLabel}
          </ProjectorLink>
          <div className="flex items-center gap-2">
            {projector.on && (
              <button type="button" onClick={projector.exit} className={buttonClass("secondary")}>
                Thoát chế độ chiếu
              </button>
            )}
            {/* Icon only below `sm`: at 375 px the theme's name pushed "Về …" onto two lines. */}
            <ThemeToggle compact />
          </div>
        </div>
        <p role="status" className="sr-only">
          {loading ? "Đang tải trang…" : ""}
        </p>
        {loading && (
          // Fixed: the header scrolls away, and "Vào màn" can be far down a phone's page. With
          // reduced motion a still bar across the screen, not a strip stuck at a third.
          <div
            data-page-loading
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-50 h-1 animate-appear overflow-hidden"
          >
            <div className="h-full w-1/3 animate-poster-bar bg-brand motion-reduce:w-full motion-reduce:animate-none chieu:w-full chieu:animate-none" />
          </div>
        )}
      </header>
      <main aria-busy={loading || undefined} className={`${box} py-10`}>
        {children}
      </main>
      <footer className={`${box} pb-10`}>
        <p className="border-t border-line pt-5 text-xs text-fg-muted">V-Game · {AUTHOR}</p>
      </footer>
    </>
  );
}
