import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Backside } from "./Backside";
import { BACKSIDE_VI, STATION_VI } from "./copy";
import { hasPii } from "./stations";

afterEach(cleanup);

/** The repository root, from this file: frontend/app/features/library-intake/ is four down. */
const ROOT = path.resolve(import.meta.dirname, "../../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const ENGINE = "backend/src/vgame/engine";
/** Thư viện's real ingest: load and normalise the corpus, chunk it, build and check the index. */
const INGEST = ["corpus.py", "chunking.py", "index.py"].map((f) => read(`${ENGINE}/${f}`));
const [CORPUS_PY = "", CHUNKING_PY = "", INDEX_PY = ""] = INGEST;
const API_ENGINE = read("backend/src/vgame/api/engine.py");
const PYPROJECT = read("backend/pyproject.toml");

/** The corpus files the loader keeps: those whose front matter has a doc_id. */
const corpus = () =>
  readdirSync(path.join(ROOT, "docs/content/corpus"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => read(`docs/content/corpus/${f}`))
    .filter((text) => /^---\n[\s\S]*?^doc_id:/mu.test(text));

/** The quoted names in pyproject's `dependencies = [ … ]`: what the server installs. */
const serverDeps = (): string[] => {
  const block = /^dependencies = \[([\s\S]*?)^\]/mu.exec(PYPROJECT)?.[1] ?? "";
  return [...block.matchAll(/"([A-Za-z0-9_.-]+)/gu)].map((m) => (m[1] ?? "").toLowerCase());
};

describe("Lật mặt sau", () => {
  it("lays out scenario §9, then V-Game, in that order", () => {
    const { container } = render(<Backside id="side" />);
    expect([...container.querySelectorAll("h2, h3")].map((h) => h.textContent)).toEqual([
      "Mặt sau: ngoài đời thật",
      "Trông như bịa thường là lỗi dữ liệu",
      "Sáu chiều chất lượng dữ liệu",
      "Chạy lại phải an toàn",
      "Hai cách viết dấu",
      "Che trước khi embed",
      "Thư viện thật của V-Game nạp dữ liệu thế nào",
    ]);
    const text = container.textContent;
    expect(text).toContain("dòng dõi dữ liệu");
    // Five stations, five dimensions; Accuracy has none.
    const quality = BACKSIDE_VI.quality[0];
    for (const kind of [
      "normalize",
      "validity",
      "required_fields",
      "drop_expired",
      "dedupe",
    ] as const) {
      expect(quality).toContain(STATION_VI[kind].name);
    }
    for (const dim of ["Consistency", "Validity", "Completeness", "Timeliness", "Uniqueness"]) {
      expect(quality).toContain(dim);
    }
    expect(BACKSIDE_VI.quality[1]).toContain("Accuracy");
    expect(text).toContain("Upsert theo một khóa ổn định");
    expect(text).toContain("trước khi băm, trước khi so khớp và trước khi embed");
    expect(text).toContain("che trước khi embed");
    expect(text).not.toContain("\u2014");
  });

  it("says how Thư viện really takes data in, each line as the code has it", () => {
    const { container } = render(<Backside id="side" />);
    const lines = [...container.querySelectorAll("[data-intake-vgame] li")].map(
      (li) => li.textContent,
    );
    expect(lines).toEqual([...BACKSIDE_VI.vgame]);
    const [once, nfc, dedupe, expiry, pii, upsert, stale] = lines;

    // Built once at build time, by vgame-build-index, from the two fixed regulations, committed
    // with the code; the server reads it and loads no model.
    expect(once).toBe(
      "Thư viện thật dựng chỉ mục một lần lúc build, bằng lệnh vgame-build-index, từ hai văn bản quy chế cố định, rồi commit chỉ mục cùng mã. Máy chủ chỉ đọc chỉ mục đã dựng sẵn, không embed gì lúc chạy.",
    );
    expect(PYPROJECT).toMatch(/^vgame-build-index = "vgame\.engine\.index:main"$/mu);
    expect(INDEX_PY).toContain("committed with the code");
    expect(corpus()).toHaveLength(2);
    expect(API_ENGINE).toContain("Loads no ML model");
    expect(serverDeps()).toContain("fastapi"); // the parser reads the list at all
    expect(serverDeps().filter((d) => /fastembed|onnx|torch|sentence/u.test(d))).toEqual([]);

    // NFC on load, and on the question before its vector is looked up.
    expect(nfc).toContain("chuẩn hóa NFC ngay khi nạp");
    expect(CORPUS_PY).toMatch(
      /def parse_document\([\s\S]*?raw = unicodedata\.normalize\("NFC", raw/u,
    );
    expect(INDEX_PY).toMatch(
      /def question_key\(question: str\) -> str:\s*return hashlib\.sha256\(unicodedata\.normalize\("NFC", question\)/u,
    );
    expect(INDEX_PY).toMatch(/def query_vector\([\s\S]*?question_key\(question\)/u);

    // No content dedupe: only a duplicate doc_id stops the build; equal texts embed once.
    expect(dedupe).toContain("chỉ dừng với lỗi khi hai tệp cùng doc_id");
    expect(CORPUS_PY).toContain('raise ValueError(f"duplicate doc_id');
    expect(INDEX_PY).toContain("unique = list(dict.fromkeys(");
    for (const file of INGEST) expect(file).not.toMatch(/dedup/iu);

    // No expiry by date: in_force from the front matter, filtered only by an off-by-default knob.
    expect(expiry).toContain("mặc định tắt");
    expect(CORPUS_PY).toMatch(/in_force=meta\.get\("in_force", ""\)\.lower\(\) == "true"/u);
    expect(read(`${ENGINE}/blocks.py`)).toContain(
      'only_in_force: bool = Field(False, title="Chỉ văn bản còn hiệu lực")',
    );
    for (const file of INGEST) expect(file).not.toMatch(/hieu_luc_den|ngay_ban_hanh/u);
    for (const file of [CORPUS_PY, CHUNKING_PY]) expect(file).not.toMatch(/\bdate(time)?\b/u);

    // No PII step, and a corpus with no phone, CCCD or email in it (the level's own mask says).
    expect(pii).toContain("đường dựng chỉ mục không che gì");
    for (const file of INGEST) expect(file).not.toMatch(/\bpii\b|mask|redact/iu);
    const texts = corpus();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(hasPii(text.normalize("NFC"))).toBe(false);

    // No upsert: every build rewrites the whole set of files; vectors are reused by text.
    expect(upsert).toContain("mỗi lần dựng ghi lại cả bộ tệp chỉ mục");
    expect(INDEX_PY).toContain(
      "vectors and scores already on disk are reused: only new texts and pairs are computed",
    );
    expect(INDEX_PY).toMatch(/if missing := \[t for t in unique if t not in known\]/u);
    expect(INDEX_PY).toMatch(/def save\([\s\S]*?manifest_path\.unlink\(missing_ok=True\)/u);
    expect(INDEX_PY).toMatch(/def save\([\s\S]*?_write_json\(index_dir \/ f"\{key\}\.json"/u);
    for (const file of INGEST) expect(file).not.toMatch(/upsert/iu);

    // A changed corpus: the server sees another hash, says the index is stale, builds nothing.
    expect(stale).toContain("báo chỉ mục đã cũ; nó không tự dựng lại");
    expect(INDEX_PY).toMatch(
      /if self\.manifest\.get\("corpus_sha256"\) != _corpus_sha256\(documents\):\s*raise IndexStaleError/u,
    );
    expect(API_ENGINE).toMatch(/except IndexStaleError as exc:[\s\S]*?logger\.warning\(/u);
    expect(API_ENGINE).not.toMatch(/IndexStore\.build|index import main|\.save\(/u);
  });
});
