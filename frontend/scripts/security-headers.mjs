// The security headers of the static build. They are the same on every response except the CSP,
// whose script-src names the inline scripts of the page it comes with, by hash: React Router
// writes a few into each page (its data, scroll restoration), the root adds the theme bootstrap,
// and a static host cannot inject a nonce. One list per page, so none allows another's scripts.
import { createHash } from "node:crypto";

import { connectSources } from "./csp-sources.mjs";

const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

/** The CSP source of each inline script in `html`. */
export function inlineScriptHashes(html) {
  const bodies = [...html.matchAll(INLINE_SCRIPT)].map((match) => match[1]).filter(Boolean);
  const hash = (body) => createHash("sha256").update(body, "utf8").digest("base64");
  return [...new Set(bodies.map((body) => `'sha256-${hash(body)}'`))];
}

/**
 * What build/security-headers.json holds: the headers every response carries, and the CSP of each
 * page the build wrote (`pages`: path -> HTML) and of the SPA shell, which answers the rest.
 */
export function securityHeaders({ pages, fallback, env }) {
  const policy = (html) =>
    [
      "default-src 'self'",
      ["script-src 'self'", ...inlineScriptHashes(html)].join(" "),
      "style-src 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      `connect-src ${connectSources(env)}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; ");
  return {
    headers: {
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "Cross-Origin-Opener-Policy": "same-origin",
    },
    csp: {
      fallback: policy(fallback),
      pages: Object.fromEntries(
        Object.entries(pages).map(([pathname, html]) => [pathname, policy(html)]),
      ),
    },
  };
}

/** The headers of the response at `pathname`, for a server that is not the deployed one. */
export function headersFor({ headers, csp }, pathname) {
  const page = pathname === "/" ? pathname : pathname.replace(/\/$/, "");
  return { ...headers, "Content-Security-Policy": csp.pages[page] ?? csp.fallback };
}
