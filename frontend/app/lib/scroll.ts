import type { Location } from "react-router";

/**
 * ScrollRestoration key. The first page of a visit (direct link, new tab) and a native hash
 * entry under it ("Xem câu #2") both have the key "default", so Back would restore the hash's
 * position over the page's: key those by pathname and hash instead.
 */
export const scrollKey = ({ key, pathname, hash }: Pick<Location, "key" | "pathname" | "hash">) =>
  key === "default" ? pathname + hash : key;

/**
 * The key of the history entry this document opened on: "default" for one without a key. A page
 * the build rendered has one before any module runs, from React Router's script in its HTML, so
 * "default" alone does not tell the first page of a visit.
 */
export const OPENED_KEY =
  typeof window === "undefined"
    ? "default"
    : ((window.history.state as { key?: string } | null)?.key ?? "default");
