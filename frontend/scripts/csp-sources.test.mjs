import { describe, expect, it } from "vitest";

import { connectSources } from "./csp-sources.mjs";

describe("connect-src", () => {
  it("allows the site and Open-Meteo by default", () => {
    expect(connectSources({})).toBe("'self' https://api.open-meteo.com");
  });

  it("adds exactly the API origin the page may wake directly", () => {
    expect(connectSources({ VITE_API_WAKE_ORIGIN: "https://api.example" })).toBe(
      "'self' https://api.open-meteo.com https://api.example",
    );
  });

  it("lists an origin once when the API base and the wake origin are the same", () => {
    const origin = "https://api.example";
    expect(connectSources({ VITE_API_BASE_URL: `${origin}/`, VITE_API_WAKE_ORIGIN: origin })).toBe(
      "'self' https://api.open-meteo.com https://api.example",
    );
  });
});
