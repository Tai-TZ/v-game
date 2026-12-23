import { useEffect, useEffectEvent, useState } from "react";

import { API_BASE, ApiError } from "./api";

/*
 * The API sleeps on Render's free plan. Render can refuse, with a 429, to wake it for calls that
 * reach it through a shared address, and Vercel's /api proxy is one; the API itself answers 429
 * only on POST /api/runs, always with its own `detail`. So a 429 on a read means "asleep", and
 * the browser then calls the API's own origin once, from the visitor's address.
 */

/** Why the first call of a while is slow: one sentence, shared by every screen that waits. */
export const SERVER_SLEEPS_VI =
  "Máy chủ ngủ sau 15 phút không ai dùng và cần khoảng một phút để dậy.";

/** Waits between tries, about two minutes in all. Trying sooner can keep the refusal going. */
export const WAKE_DELAYS_MS = [15_000, 30_000, 30_000, 45_000] as const;

export const isAsleep = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 429;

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

/** Wakes the API ahead of need. Never rejects. */
export async function wakeApi(): Promise<void> {
  try {
    const response = await fetch(`${API_BASE}/api/health`);
    if (response.status === 429) pingDirect();
  } catch {
    // Offline or the API is down: whatever needs it next says so.
  }
}

/** `load`, tried again while the API sleeps. Any other failure rejects at once. */
export async function untilAwake<T>(load: () => Promise<T>): Promise<T> {
  for (const ms of WAKE_DELAYS_MS) {
    try {
      return await load();
    } catch (error) {
      if (!isAsleep(error)) throw error;
    }
    pingDirect();
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  return load();
}

/**
 * For a page whose loader met a sleeping API: wakes it and calls `onRetry` after each wait. The
 * next wait starts only when the retry brought new `data`, so two never overlap. Returns whether
 * the page is still waiting; false once the schedule has run out.
 */
export function useWakeRetry(data: { asleep?: boolean }, onRetry: () => void): boolean {
  const [tries, setTries] = useState(0);
  const [retried, setRetried] = useState<object | null>(null);
  const asleep = data.asleep === true;
  const fire = useEffectEvent(() => {
    setTries(tries + 1);
    setRetried(data);
    onRetry();
  });
  const start = useEffectEvent(() => {
    const ms = WAKE_DELAYS_MS[tries];
    if (ms === undefined) return undefined;
    pingDirect();
    return setTimeout(fire, ms);
  });
  useEffect(() => {
    if (!asleep) return undefined;
    const timer = start();
    return () => clearTimeout(timer);
  }, [data, asleep]);
  return asleep && (tries < WAKE_DELAYS_MS.length || retried === data);
}
