import { describe, expect, it } from "vitest";

import { headersFor, inlineScriptHashes, securityHeaders } from "./security-headers.mjs";

const CSP = "Content-Security-Policy";
/** The one worked example of the CSP specification (CSP3, "hash-source"). */
const HELLO = "alert('Hello, world.');";
const HELLO_HASH = "'sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng='";

const page = (...scripts) => scripts.map((body) => `<script>${body}</script>`).join("<p>x</p>");
const [one, two, three] = ["a()", "b()", "c()"].map((body) => inlineScriptHashes(page(body))[0]);

const security = securityHeaders({
  pages: { "/": page("a()", "b()"), "/play/library": page("a()", "c()") },
  fallback: page("a()"),
  env: {},
});
const scriptSrc = (pathname) => {
  const directives = headersFor(security, pathname)[CSP].split("; ");
  return directives.find((directive) => directive.startsWith("script-src"));
};

describe("the hashes of a page's inline scripts", () => {
  it("are the ones the browser computes", () => {
    expect(inlineScriptHashes(page(HELLO))).toEqual([HELLO_HASH]);
    expect(inlineScriptHashes(`<script type="module" async="">${HELLO}</script>`)).toEqual([
      HELLO_HASH,
    ]);
  });

  it("leave out files, empty elements and repeats", () => {
    const html = `<script src="/a.js"></script><script></script>${page(HELLO, HELLO)}`;
    expect(inlineScriptHashes(html)).toEqual([HELLO_HASH]);
  });
});

describe("the security headers", () => {
  it("let a page run its own inline scripts, and no other page's", () => {
    expect(scriptSrc("/")).toBe(`script-src 'self' ${one} ${two}`);
    expect(scriptSrc("/play/library")).toBe(`script-src 'self' ${one} ${three}`);
    expect(scriptSrc("/play/library/")).toBe(scriptSrc("/play/library"));
  });

  it("give every other path the list of the page it is answered with, the SPA shell", () => {
    for (const pathname of ["/play/khong-co", "/play/library/khong-co", "/assets/a.js"]) {
      expect(scriptSrc(pathname)).toBe(`script-src 'self' ${one}`);
    }
  });

  it("are as strict as ever apart from that list", () => {
    for (const pathname of ["/", "/play/library", "/play/khong-co"]) {
      const { [CSP]: csp, ...rest } = headersFor(security, pathname);
      expect(csp).not.toContain("unsafe");
      expect(csp.split("; ").filter((directive) => !directive.startsWith("script-src"))).toEqual([
        "default-src 'self'",
        "style-src 'self'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' https://api.open-meteo.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "upgrade-insecure-requests",
      ]);
      expect(rest).toEqual({
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
        "Cross-Origin-Opener-Policy": "same-origin",
      });
    }
  });
});
