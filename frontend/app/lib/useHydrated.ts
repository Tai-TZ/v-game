import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * False in the HTML the build writes and while React takes that HTML over; true right after, and
 * from the first render of every page the browser draws itself.
 *
 * What only this browser knows waits for it: its storage, and the query and the hash of the URL.
 * The build had none of them, and React does not repair an attribute that differs from the HTML.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
