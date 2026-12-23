import { API_BASE } from "./api";

/*
 * The API sleeps on Render's free plan. Pages do not wait for it (getContent reads the site's own
 * files); a run does. So the API is woken as soon as someone looks around, and the minute it
 * takes passes while they read the brief and build.
 */

/** Why the first call of a while is slow: one sentence, shared by every screen that waits. */
export const SERVER_SLEEPS_VI =
  "Máy chủ ngủ sau 15 phút không ai dùng và cần khoảng một phút để dậy.";

/** One call is enough while the API stays up (it sleeps after 15 idle minutes), and calls close
 * together seem to prolong its host's refusal to wake it (docs/deploy.md). */
export const WAKE_EVERY_MS = 5 * 60_000;

let wokenAt: number | null = null;

/** Calls the API's own origin. The answer is unreadable from here (CORP), and not needed. */
export function pingDirect(): void {
  const origin = import.meta.env.VITE_API_WAKE_ORIGIN;
  if (!origin) return;
  void fetch(`${origin}/api/health`, {
    mode: "no-cors",
    credentials: "omit",
    cache: "no-store",
  }).catch(() => undefined);
}

/**
 * Wakes the API ahead of need, at most once per `WAKE_EVERY_MS`. Never rejects. Render can refuse,
 * with a 429, to wake it for calls that come through Vercel's /api proxy; the browser then calls
 * the API's own origin once, from the visitor's address.
 */
export async function wakeApi(): Promise<void> {
  const now = Date.now();
  if (wokenAt !== null && now - wokenAt < WAKE_EVERY_MS) return;
  wokenAt = now;
  try {
    const response = await fetch(`${API_BASE}/api/health`);
    if (response.status === 429) pingDirect();
  } catch {
    // Offline or the API is down: whatever needs it next says so.
  }
}
