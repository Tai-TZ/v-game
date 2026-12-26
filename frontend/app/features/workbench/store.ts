/**
 * One value in this browser's storage, as JSON. Storage can be blocked, full or cleared, and can
 * hold anything; the page works without it. So nothing here throws, and every reader checks what
 * it gets against a schema of its own.
 */

/** Null when nothing is kept, or storage is blocked; undefined when what is kept is not JSON. */
export function readJson(key: string): unknown {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return raw === null ? null : undefined;
  }
}

/** Keeps `value`; null forgets the key. True when the store took it. */
export function writeJson(key: string, value: unknown): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
