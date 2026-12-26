import { afterEach, describe, expect, it, vi } from "vitest";

import { readJson, writeJson } from "./store";

const KEY = "vg.test.v1";

const refuse = () => {
  throw new DOMException("blocked", "SecurityError");
};

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("one value in the browser's storage", () => {
  it("comes back as it went in, a string of digits as a string", () => {
    expect(writeJson(KEY, { runs: [1] })).toBe(true);
    expect(readJson(KEY)).toEqual({ runs: [1] });
    writeJson(KEY, "12345678");
    expect(readJson(KEY)).toBe("12345678");
  });

  it("tells nothing kept (null) from something unreadable (undefined)", () => {
    expect(readJson(KEY)).toBeNull();
    window.localStorage.setItem(KEY, "{broken");
    expect(readJson(KEY)).toBeUndefined();
  });

  it("forgets the key for null", () => {
    writeJson(KEY, "kept");
    expect(writeJson(KEY, null)).toBe(true);
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("never throws: a blocked store reads as nothing kept, and says it kept nothing", () => {
    writeJson(KEY, "kept");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse);
    expect(readJson(KEY)).toBeNull();
    expect(writeJson(KEY, "new")).toBe(false);
    expect(writeJson(KEY, null)).toBe(false);
  });
});
