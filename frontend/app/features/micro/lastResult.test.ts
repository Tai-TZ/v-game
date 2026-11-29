import { afterEach, describe, expect, it, vi } from "vitest";

import { microKey, readMicro, saveMicro } from "./lastResult";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("a micro lesson's last checked result", () => {
  it("keeps score, total and time under a versioned key per lesson", () => {
    expect(microKey("ba-loai-du-lieu")).toBe("vg.micro.v1.ba-loai-du-lieu");
    saveMicro("ba-loai-du-lieu", 8, 9, 1234);
    expect(JSON.parse(window.localStorage.getItem("vg.micro.v1.ba-loai-du-lieu") ?? "")).toEqual({
      score: 8,
      total: 9,
      at: 1234,
    });
    expect(readMicro("ba-loai-du-lieu")).toEqual({ score: 8, total: 9, at: 1234 });
    // One lesson's result is not another's.
    expect(readMicro("tu-tay-tron-rrf")).toBeNull();
  });

  it("keeps only the last one", () => {
    saveMicro("tu-tay-tron-rrf", 2, 4, 1);
    saveMicro("tu-tay-tron-rrf", 4, 4, 2);
    expect(readMicro("tu-tay-tron-rrf")).toEqual({ score: 4, total: 4, at: 2 });
  });

  it.each([
    ["not JSON", "{"],
    ["not an object", "[8,9]"],
    ["a missing field", '{"score":8,"total":9}'],
    ["a score over the total", '{"score":10,"total":9,"at":1}'],
    ["a negative score", '{"score":-1,"total":9,"at":1}'],
    ["a fraction", '{"score":1.5,"total":9,"at":1}'],
    ["a string score", '{"score":"8","total":9,"at":1}'],
    ["an empty lesson", '{"score":0,"total":0,"at":1}'],
  ])("reads %s as no result", (_name, raw) => {
    window.localStorage.setItem(microKey("ba-loai-du-lieu"), raw);
    expect(readMicro("ba-loai-du-lieu")).toBeNull();
  });

  it("survives a store that throws, on both sides", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(readMicro("ba-loai-du-lieu")).toBeNull();
    expect(() => saveMicro("ba-loai-du-lieu", 8, 9)).not.toThrow();
  });
});
