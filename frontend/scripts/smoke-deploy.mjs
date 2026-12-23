// Post-deploy smoke test for the public site (Vercel) and its API (Render behind /api).
//
//   node frontend/scripts/smoke-deploy.mjs https://v-game-theta.vercel.app
//
// Checks pages and the SPA fallback, the security headers, that only the public theme packs
// are served, and that the API answers. The API may be asleep on a free plan, so /api/health
// is retried for up to six minutes. Exits 1 with a list of failures.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { waitForApi } from "./wait-for-api.mjs";

const base = new URL(process.argv[2] ?? process.env.BASE_URL ?? "");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicPacks = (process.env.VITE_THEME_PACKS ?? "town").split(",").map((id) => id.trim());
const failures = [];

const url = (pathname) => new URL(pathname, base).href;
const check = (ok, message) => {
  console.warn(`${ok ? "ok  " : "FAIL"} ${message}`);
  if (!ok) failures.push(message);
};

async function get(pathname, timeoutMs = 30_000) {
  try {
    return await fetch(url(pathname), {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    return { ok: false, status: 0, headers: new Headers(), text: async () => String(error) };
  }
}

const home = await get("/");
const homeHtml = await home.text();
check(home.status === 200 && homeHtml.includes("V-Game"), `GET / -> ${home.status}`);
const csp = home.headers.get("content-security-policy") ?? "";
check(csp.includes("default-src 'self'"), "Content-Security-Policy is set");
check(
  /connect-src [^;]*https:\/\/api\.open-meteo\.com/.test(csp),
  "CSP connect-src allows Open-Meteo (campus weather)",
);
check(home.headers.has("strict-transport-security"), "Strict-Transport-Security is set");
check(home.headers.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");

for (const pathname of ["/play", "/play/library"]) {
  const page = await get(pathname);
  check(page.status === 200, `GET ${pathname} -> ${page.status} (SPA fallback)`);
  if (pathname === "/play") {
    check(
      (await page.text()).includes("data-scene-loader"),
      "/play is prerendered with the loader",
    );
  }
}

// Every pack in the repo that is not public must answer 404, so a brand-licensed pack never
// ships by accident. Pack ids come from the repo, not from this script.
const index = JSON.parse(await readFile(path.join(root, "public", "themes", "index.json"), "utf8"));
for (const { id } of index.themes) {
  const manifest = await get(`/themes/${id}/manifest.json`);
  const expected = publicPacks.includes(id) ? 200 : 404;
  check(
    manifest.status === expected,
    `theme pack "${id}" -> ${manifest.status} (want ${expected})`,
  );
}

// Zones and levels open from these files while the API sleeps (app/lib/api.ts getContent). The
// app takes a 404 here as "no such zone", so a missing file must be a real 404.
const siteZones = await get("/content/zones.json");
let listed = [];
try {
  listed = JSON.parse(await siteZones.text()).zones ?? [];
} catch {
  // Not JSON: the check below says so.
}
check(listed.length > 0, `GET /content/zones.json -> ${siteZones.status}, ${listed.length} zones`);
const missing = await get("/content/zones/khong-co.json");
check(missing.status === 404, `an unknown zone file -> ${missing.status} (want 404)`);

const apiOrigin = process.env.API_ORIGIN;
async function wakeDirect() {
  if (!apiOrigin) return "API_ORIGIN not set, no direct call";
  try {
    const direct = await fetch(new URL("/api/health", apiOrigin), {
      signal: AbortSignal.timeout(75_000),
    });
    return `direct ${direct.status} (${direct.headers.get("x-render-routing") ?? "none"})`;
  } catch (error) {
    return `direct ${String(error)}`;
  }
}

const health = await waitForApi({
  // A waking instance holds the call for about a minute; a shorter timeout abandons the wake.
  probe: () => get("/api/health", 75_000),
  wake: wakeDirect,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  log: (line) => console.warn(line),
  // Up to 6 minutes: a cold free instance at 0.1 CPU can take several minutes to answer.
  deadlineMs: 6 * 60_000,
});
const healthBody = health.status === 200 ? await health.text() : "";
check(healthBody.includes('"status":"ok"'), `GET /api/health -> ${health.status} ${healthBody}`);

const zones = await get("/api/zones");
let zoneCount = 0;
if (zones.status === 200) zoneCount = (JSON.parse(await zones.text()).zones ?? []).length;
check(
  zones.status === 200 && zoneCount > 0,
  `GET /api/zones -> ${zones.status}, ${zoneCount} zones`,
);

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed for ${base.origin}`);
  process.exit(1);
}
console.warn(`\nAll checks passed for ${base.origin}`);
