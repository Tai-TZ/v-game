import { useEffect, useState } from "react";

/** The case a link or the address points at: "#cau-9" is 9, anything else none. */
const caseIn = (hash: string | null | undefined): number | null => {
  const match = /^#cau-(\d+)$/.exec(hash ?? "");
  return match ? Number(match[1]) : null;
};

/**
 * Plan v0.7 3.2: every case is a closed tile until pressed, or until something points at it --
 * "Xem câu #9" in the trace book, the diagnosis or the guess slip, or the address itself.
 */
export function useOpenCases() {
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => {
    const n = caseIn(typeof window === "undefined" ? null : window.location.hash);
    return new Set(n === null ? [] : [n]);
  });
  /** Only ever opens: a link to a case, or find-in-page reaching a closed case's text. */
  const reveal = (n: number) => setOpened((now) => (now.has(n) ? now : new Set(now).add(n)));
  const toggle = (n: number) =>
    setOpened((now) => {
      const next = new Set(now);
      if (!next.delete(n)) next.add(n);
      return next;
    });
  useEffect(() => {
    const show = (hash: string | null | undefined) => {
      const n = caseIn(hash);
      if (n !== null) reveal(n);
    };
    // The capture phase, so no link's own handler or parent can keep the click from us; and the
    // same link pressed twice still opens, which no hashchange would say. The default is left
    // alone: the browser still scrolls to the case, open by then.
    const onClick = ({ target }: MouseEvent) =>
      show(
        target instanceof Element ? target.closest("a[href^='#cau-']")?.getAttribute("href") : null,
      );
    // Back and Forward through the case links, or an address typed in.
    const onHash = () => show(window.location.hash);
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", onHash);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  return { opened, reveal, toggle };
}
