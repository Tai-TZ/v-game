import { useEffect, useState } from "react";

import { buttonClass } from "~/components/ui/button";

/**
 * Plan v0.7 3.1, phones: below lg the aside comes after the whole bench, and Mở ca sat about
 * 3.000 px down. A link pinned to the foot of the screen takes the hand there and gets out of
 * the way once the aside is in view, and while the results or the night block are: pinned over
 * them it covers text (and "Mở đêm"), and the way to Mở ca is not what the reader is after. It moves focus to the button; it never
 * runs a shift itself, so the quota's own label and checks stay the only way in.
 *
 * `results`: the id of the run whose results are drawn, so the watch follows them in and out.
 */
export function JumpToOpen({ results }: { results: string | null }) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const found: (Element | null)[] = [
      document.getElementById("wb-aside"),
      results === null ? null : (document.getElementById("wb-results")?.closest("section") ?? null),
      document.querySelector("[data-night-host]"),
    ];
    const watched = found.filter((el) => el !== null);
    if (watched.length === 0 || typeof IntersectionObserver === "undefined") return;
    // The entries only name what changed, so what is in view is kept between callbacks.
    const seen = new Set<Element>();
    const watch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) seen.add(entry.target);
        else seen.delete(entry.target);
      }
      setInView(seen.size > 0);
    });
    for (const el of watched) watch.observe(el);
    return () => {
      watch.disconnect();
      setInView(false);
    };
  }, [results]);
  if (inView) return null;
  return (
    <a
      href="#wb-open-title"
      data-jump-open=""
      onClick={(event) => {
        const button = document.getElementById("wb-open-button");
        if (!button) return;
        event.preventDefault();
        button.scrollIntoView({ block: "center" });
        button.focus({ preventScroll: true });
      }}
      className={buttonClass("primary", "fixed right-4 bottom-4 z-20 lg:hidden")}
    >
      Tới Mở ca
    </a>
  );
}
