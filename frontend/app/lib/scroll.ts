import type { Location } from "react-router";

/**
 * ScrollRestoration key. The first page of a visit (direct link, new tab) and a native hash
 * entry under it ("Xem câu #2") both have the key "default", so Back would restore the hash's
 * position over the page's: key those by pathname and hash instead.
 *
 * Not in the HTML the build writes: the script React Router puts there would look up that one
 * place on every visit, where with "default" it looks up the entry the browser is on.
 */
export const scrollKey = ({ key, pathname, hash }: Pick<Location, "key" | "pathname" | "hash">) =>
  key === "default" && typeof window !== "undefined" ? pathname + hash : key;

/**
 * The key of the history entry this document opened on: "default" for one without a key. A page
 * the build rendered has one before any module runs, from React Router's script in its HTML, so
 * "default" alone does not tell the first page of a visit.
 */
export const OPENED_KEY =
  typeof window === "undefined"
    ? "default"
    : ((window.history.state as { key?: string } | null)?.key ?? "default");

/** Where React Router keeps how far down each entry was left (`ScrollRestoration`). */
const POSITIONS = "react-router-scroll-positions";

/** How far down the last document at `location` was left; null if this browser kept nothing. */
export function keptPosition(location: Pick<Location, "key" | "pathname" | "hash">): number | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(POSITIONS) ?? "{}") as Record<string, unknown>;
    const y = kept[scrollKey(location)];
    return typeof y === "number" ? y : null;
  } catch {
    return null; // no storage here, or something React Router did not write
  }
}

/** The id a `#hash` asks for; "" for none, and for a hash that is not valid percent-encoding. */
export function hashId(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return "";
  }
}
