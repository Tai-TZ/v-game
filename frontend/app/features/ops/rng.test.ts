import { describe, expect, it } from "vitest";

import { mulberry32, streamSeed } from "./rng";

describe("mulberry32", () => {
  it("repeats the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 50 }, () => a.next());
    expect(Array.from({ length: 50 }, () => b.next())).toEqual(xs);
  });

  it("gives another sequence for another seed", () => {
    expect(mulberry32(1).next()).not.toBe(mulberry32(2).next());
  });

  it("stays in [0, 1) and int stays within both ends", () => {
    const r = mulberry32(7);
    const seen = new Set<number>();
    for (let i = 0; i < 5_000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      const n = r.int(2, 4);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
      seen.add(n);
    }
    expect([...seen].sort()).toEqual([2, 3, 4]);
  });

  it("draws normals centred on 0 with unit spread", () => {
    const r = mulberry32(11);
    const xs = Array.from({ length: 20_000 }, () => r.normal());
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
    expect(xs.every(Number.isFinite)).toBe(true);
  });
});

describe("streamSeed", () => {
  it("splits one seed into distinct streams, the same every time", () => {
    expect(streamSeed(5, 1)).toBe(streamSeed(5, 1));
    expect(streamSeed(5, 1)).not.toBe(streamSeed(5, 2));
    expect(streamSeed(5, 1)).not.toBe(streamSeed(6, 1));
  });
});
