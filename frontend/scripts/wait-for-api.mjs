// Waits for the API behind the site's /api proxy. The free instance sleeps, and its host can
// refuse to wake it for proxied calls (429, x-render-routing: hibernate-rate-limited), so each
// failed probe also calls the API's own origin, and the waits grow: asking again too soon can
// keep the refusal alive.
const WAITS_MS = [20_000, 30_000, 45_000, 60_000];

export async function waitForApi({ probe, wake, sleep, now, log, deadlineMs }) {
  const deadline = now() + deadlineMs;
  for (let attempt = 0; ; attempt += 1) {
    const response = await probe();
    if (response.status === 200) return response;
    const routing = response.headers.get("x-render-routing") ?? "none";
    const direct = await wake();
    log(`wait GET /api/health -> ${response.status} (x-render-routing: ${routing}); ${direct}`);
    const wait = WAITS_MS[Math.min(attempt, WAITS_MS.length - 1)];
    if (now() + wait > deadline) return response;
    await sleep(wait);
  }
}
