import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getContent } from "./api";

const Schema = v.object({ name: v.string() });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Answers per URL; every URL asked is recorded, in order. */
function stub(answers: Record<string, () => Response | Promise<Response>>) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      urls.push(url);
      const answer = answers[url];
      return answer
        ? Promise.resolve(answer())
        : Promise.reject(new TypeError(`unexpected ${url}`));
    }),
  );
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe("getContent", () => {
  it("reads the site's own file and leaves the API asleep", async () => {
    const urls = stub({ "/content/zones/library.json": () => json({ name: "Thư viện" }) });
    expect(await getContent("/zones/library", Schema)).toEqual({ name: "Thư viện" });
    expect(urls).toEqual(["/content/zones/library.json"]);
  });

  it("believes the site's 404: a zone this build does not have never waits for the API", async () => {
    const urls = stub({ "/content/zones/khong-co.json": () => json({}, 404) });
    await expect(getContent("/zones/khong-co", Schema)).rejects.toMatchObject({ status: 404 });
    expect(urls).toEqual(["/content/zones/khong-co.json"]);
  });

  it.each([
    ["a host that answers the page's HTML", () => new Response("<!doctype html>")],
    ["a server error", () => json({}, 500)],
    ["a file off contract", () => json({ ten: "Thư viện" })],
    ["a failed request", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("asks the API after %s", async (_case, answer) => {
    const urls = stub({
      "/content/blocks.json": answer,
      "/api/blocks": () => json({ name: "từ API" }),
    });
    expect(await getContent("/blocks", Schema)).toEqual({ name: "từ API" });
    expect(urls).toEqual(["/content/blocks.json", "/api/blocks"]);
  });

  it("reports the API's failure when both fail", async () => {
    stub({ "/content/blocks.json": () => json({}, 500), "/api/blocks": () => json({}, 503) });
    await expect(getContent("/blocks", Schema)).rejects.toMatchObject({ status: 503 });
  });

  it("stops at an abort", async () => {
    const urls = stub({
      "/content/blocks.json": () => Promise.reject(new DOMException("bỏ", "AbortError")),
    });
    await expect(getContent("/blocks", Schema)).rejects.toMatchObject({ name: "AbortError" });
    expect(urls).toEqual(["/content/blocks.json"]);
  });
});
