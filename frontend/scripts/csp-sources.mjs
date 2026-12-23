/** The CSP's connect-src: the site, the campus weather, and the API where it has its own origin. */
export function connectSources(env) {
  // The browser fetches Open-Meteo itself (useSkyClock), and calls VITE_API_WAKE_ORIGIN when the
  // host refuses to wake the API through the /api proxy (app/lib/wake.ts).
  const sources = new Set(["'self'", "https://api.open-meteo.com"]);
  for (const url of [env.VITE_API_BASE_URL, env.VITE_API_WAKE_ORIGIN]) {
    if (url) sources.add(new URL(url).origin);
  }
  return [...sources].join(" ");
}
