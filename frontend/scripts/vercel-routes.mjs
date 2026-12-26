// The route table of the Vercel Build Output config, apart from the script that writes it so
// it can be tested: a deploy header is code, and a wrong one is invisible until production.

/** A year, for hashed filenames that can never mean anything else. */
const IMMUTABLE = "public, max-age=31536000, immutable";
/**
 * A day, for files whose names are stable but whose contents change only when someone reruns a
 * generator: theme packs, the baked campus model data (the bake scripts under tools/) and the recorded
 * static runs (`vgame-export-recorded-runs`). Served with Vercel's default max-age=0 they cost
 * a revalidation round trip on every visit — 204 kB of model data before the scene can build.
 */
const DAY = "public, max-age=86400";

const CSP = "Content-Security-Policy";

/** The pattern of a page's path, with or without the slash at its end. */
function patternOf(page) {
  if (!/^[a-z0-9/-]+$/.test(page)) throw new Error(`Not a path to put in a pattern: ${page}`);
  return page === "/" ? page : `${page}/?`;
}

/** `security` is build/security-headers.json (scripts/security-headers.mjs). */
export function buildRoutes({ apiOrigin, security: { headers, csp } }) {
  const pages = Object.keys(csp.pages);
  return [
    {
      src: "^/assets/(.*)$",
      headers: { "Cache-Control": IMMUTABLE },
      continue: true,
    },
    {
      src: "^/(themes|models|runs)/(.*)$",
      headers: { "Cache-Control": DAY },
      continue: true,
    },
    {
      src: "^/(.*)$",
      headers: { ...headers, "Strict-Transport-Security": "max-age=63072000; includeSubDomains" },
      continue: true,
    },
    // Each page's own CSP, and the SPA shell's for every other path. No path matches two of these
    // rules: which one would win is not documented. The negative lookahead is one Vercel's own
    // Next.js builder writes into this table too (packages/next/src/server-build.ts).
    ...pages.map((page) => ({
      src: `^${patternOf(page)}$`,
      headers: { [CSP]: csp.pages[page] },
      continue: true,
    })),
    {
      src: `^(?!(?:${pages.map(patternOf).join("|")})$)/.*$`,
      headers: { [CSP]: csp.fallback },
      continue: true,
    },
    { src: "^/api/(.*)$", dest: `${apiOrigin}/api/$1` },
    { handle: "filesystem" },
    // The pages the build wrote, whatever Vercel does with directory indexes.
    ...pages.map((page) => ({
      src: `^${patternOf(page)}$`,
      dest: page === "/" ? "/index.html" : `${page}/index.html`,
    })),
    { src: "^/(assets|themes|models|runs|content)/(.*)$", status: 404 },
    { src: "^/(.*)$", dest: "/__spa-fallback.html" },
  ];
}
