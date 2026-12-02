/**
 * The client content file (ledger ruling for Task 2): built from docs/content/intake, pinned to
 * the cosine table's sha256, and without the text of a hidden or trap question. The test reads
 * docs/ through the file system to compare; the app itself never imports from there.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CASES, CONTENT_SHA256, COSINES, RECORDS, TABLE_SHA256, VARIANT_LOT } from "./content";

const ROOT = path.resolve(process.cwd(), "..");
const DATA = path.resolve(process.cwd(), "app", "features", "library-intake", "data");
const docs = (name: string): unknown =>
  JSON.parse(readFileSync(path.join(ROOT, "docs", "content", "intake", name), "utf8"));

interface DocCase {
  id: string;
  kind: string;
  question: string;
  answer_id: string;
}
const DOC_CASES = (docs("questions.json") as { cases: DocCase[] }).cases;

describe("content.json", () => {
  it("is pinned to the same content as the cosine table", () => {
    expect(CONTENT_SHA256).toMatch(/^[0-9a-f]{64}$/u);
    expect(CONTENT_SHA256).toBe(TABLE_SHA256);
  });

  it("carries the records and the lot as docs/ has them", () => {
    expect(RECORDS).toEqual((docs("records.json") as { records: unknown }).records);
    expect(VARIANT_LOT).toEqual((docs("variant.json") as { records: unknown }).records);
    expect(RECORDS).toHaveLength(30);
  });

  it("ships a question's text for the 3 visible cases only", () => {
    expect(CASES.map((c) => c.id)).toEqual(DOC_CASES.map((c) => c.id));
    for (const [i, c] of CASES.entries()) {
      const doc = DOC_CASES[i];
      expect(c.answer_id).toBe(doc?.answer_id);
      expect(c.kind).toBe(doc?.kind);
      if (c.kind === "visible") expect(c.question).toBe(doc?.question);
      else expect(Object.keys(c).sort(), c.id).toEqual(["answer_id", "id", "kind"]);
    }
    expect(CASES.filter((c) => c.question !== undefined)).toHaveLength(3);
  });

  it("holds no hidden or trap question anywhere in the level's data", () => {
    const secret = DOC_CASES.filter((c) => c.kind !== "visible").map((c) => c.question);
    expect(secret).toHaveLength(7);
    for (const name of readdirSync(DATA)) {
      const text = readFileSync(path.join(DATA, name), "utf8");
      for (const q of secret) expect(text.includes(q), `${name}: ${q}`).toBe(false);
    }
    // Nor in the level's code.
    const feature = path.dirname(DATA);
    for (const name of readdirSync(feature)) {
      const full = path.join(feature, name);
      if (statSync(full).isDirectory()) continue;
      const text = readFileSync(full, "utf8");
      for (const q of secret) expect(text.includes(q), `${name}: ${q}`).toBe(false);
    }
  });

  it("has a cosine for every case, record and form", () => {
    const ids = new Set([...RECORDS, ...VARIANT_LOT].map((r) => r.id));
    expect(Object.keys(COSINES).sort()).toEqual(CASES.map((c) => c.id).sort());
    for (const row of Object.values(COSINES)) {
      expect(new Set(Object.keys(row))).toEqual(ids);
    }
  });
});
