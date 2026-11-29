import { describe, expect, it } from "vitest";

import { namesOf, splitTerms, termForConcept, type Part } from "./match";
import { termById } from "./terms";

const marked = (parts: readonly Part[]) =>
  parts.flatMap((part) => (typeof part === "string" ? [] : [part.id]));
const plain = (parts: readonly Part[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.text)).join("");

describe("namesOf", () => {
  it("answers to the tail in brackets and to what stands before it", () => {
    const term = termById("top-k");
    expect(term).toBeDefined();
    expect(namesOf(term ?? { id: "", term: "", aka: [], short: "", example: "" })).toEqual(
      expect.arrayContaining(["top_k (Móc kéo)", "top_k", "Móc kéo", "top-k"]),
    );
  });
});

describe("splitTerms", () => {
  it("marks a term at its first mention only, whatever the case", () => {
    const [parts = []] = splitTerms(["Token là gì? Mỗi TOKEN tốn tiền."], ["token"]);
    expect(marked(parts)).toEqual(["token"]);
    expect(parts[0]).toEqual({ id: "token", text: "Token" });
    expect(plain(parts)).toBe("Token là gì? Mỗi TOKEN tốn tiền.");
  });

  it("marks across the texts of one section once, in the first text that has it", () => {
    const parts = splitTerms(["Không có gì.", "Có token ở đây.", "Lại token."], ["token"]);
    expect(parts.map(marked)).toEqual([[], ["token"], []]);
  });

  it("needs the whole word: a name inside another word is left alone", () => {
    expect(marked(splitTerms(["tokenizer và tokens"], ["token"])[0] ?? [])).toEqual([]);
    expect(marked(splitTerms(["(token)"], ["token"])[0] ?? [])).toEqual(["token"]);
  });

  it("matches other names and keeps the text as written, marks and all", () => {
    const text = "Kết hợp tìm theo từ khóa với tìm theo nghĩa, rồi xếp hạng lại.";
    const [parts = []] = splitTerms([text], ["vom-sao", "tu-ngan-keo", "kinh-lup"]);
    expect(marked(parts)).toEqual(["tu-ngan-keo", "vom-sao", "kinh-lup"]);
    expect(plain(parts)).toBe(text);
  });

  it("does not nest one marked word in another", () => {
    // "chunk" sits inside "kích thước chunk" (Lược dao's): the longer name takes the place, and
    // the shorter term, asked for too, finds no other free mention.
    const [parts = []] = splitTerms(["Chỉnh kích thước chunk."], ["luoc-dao", "chunk"]);
    expect(marked(parts)).toEqual(["luoc-dao"]);
    expect(plain(parts)).toBe("Chỉnh kích thước chunk.");
  });

  it("prefers the term's own name to a plainer one, wherever it stands", () => {
    const text = "Người dùng chèn lệnh vào, tức là prompt injection.";
    const [parts = []] = splitTerms([text], ["prompt-injection"]);
    expect(parts.find((part) => typeof part !== "string")).toEqual({
      id: "prompt-injection",
      text: "prompt injection",
    });
    // With no own name in the text, a plainer one is marked.
    const [plainer = []] = splitTerms(["Người dùng chèn lệnh vào."], ["prompt-injection"]);
    expect(marked(plainer)).toEqual(["prompt-injection"]);
  });

  it("leaves an id the glossary lacks, and the text whole", () => {
    expect(splitTerms(["Có token."], ["khong-co-id"])[0]).toEqual(["Có token."]);
  });
});

describe("termForConcept", () => {
  it("finds the term a topic chip is about, by its longest name", () => {
    const of = (concept: string) => termForConcept(concept)?.id;
    expect(of("Chia chunk")).toBe("chunk");
    expect(of("Kích thước chunk")).toBe("luoc-dao");
    expect(of("Top-k")).toBe("top-k");
    expect(of("Truy xuất tài liệu (RAG)")).toBe("rag");
    expect(of("Tìm theo từ khóa")).toBe("tu-ngan-keo");
    expect(of("Lọc PII đầu ra")).toBe("pii");
    expect(of("Red-team")).toBe("red-team");
    expect(of("Injection trực tiếp")).toBe("prompt-injection");
  });

  it("leaves a chip the glossary has no word for", () => {
    expect(termForConcept("Bộ nhớ ngắn hạn")).toBeUndefined();
  });
});
