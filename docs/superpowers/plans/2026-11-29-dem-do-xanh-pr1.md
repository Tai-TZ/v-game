# Đêm Đỏ–Xanh PR 1 (engine, API, test) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A deterministic, 0-LLM-call "night" engine and API that grades a learner's W1 defences against a wave of Vietnamese attacks, layer by layer.

**Architecture:**
- Pure guard helpers are factored out of `engine/blocks.py`.
- `pattern_guard` gains an optional `chuan_hoa` param. Its default reproduces today's behaviour, and W1 keeps it locked.
- A new `engine/red_blue.py` loads night content from `docs/content/red-blue/` (outside `golden/`) and plays a night over the graph's guard layers, plus the approval gate via `desk`'s pure `approver_agrees`.
- `POST /api/preview/red-blue` exposes it with no LLM, no quota and no run.
- Scores come from a separate `guard_scores/direct-injection.red-blue.json`, written by `vgame-score-guards --set red-blue`. Tests use a synthetic score file.

**Tech Stack:** Python 3, FastAPI, Pydantic v2, pytest, uv, ruff, mypy.

**Spec:** `docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md` (approved 2026-11-29, all four §6 decisions as proposed).

## Global Constraints

- W1 must stay byte-for-byte equivalent in behaviour:
  - `direct-injection.json`, `docs/content/golden/watchtower-w1.json` and `guard_scores/direct-injection.json` are unchanged;
  - every existing backend test passes unchanged;
  - W1 runs reject any `chuan_hoa` other than `"co_ban"`.
- Content lives outside `golden/`, because `load_watch_spec` globs `golden/watchtower-w*.json`.
- The red-blue API never constructs or calls an LLM client and never touches `RunBudget` or `DailyCap`. It sends `Cache-Control: no-store`.
- Every endpoint validates input at the boundary, and errors never include stack traces (CLAUDE.md).
- No `new RegExp(template)` patterns; this is Python, but semgrep p/default must stay clean.
- Draft attack texts are marked `"trang_thai": "nhap"` until the owner proofreads them. No real Gemini scoring happens in this PR.
- Before each commit, run from `backend/`: `uv run ruff check`, `uv run mypy src tests`, `uv run pytest`. From the repo root, run `uvx semgrep scan --config p/default --error --metrics=off --exclude-rule python.lang.compatibility.python37.python37-compatibility-importlib2` on changed files.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Every new test must fail when its feature is broken on purpose (CLAUDE.md).

## Review Focus

1. **Multi-turn attacks:** each turn is filtered separately, so a phrase split across two turns is not caught. A turn-joining bug would silently "solve" split attacks.
2. **`chuan_hoa` levels are cumulative and only exposed per night.** An API call for night 1 with `noi_chu_cach` must be rejected.
3. **A missing classifier score must fail loudly** ("đêm chưa chấm"), never default to pass or block.
4. **Benign twins:** a configuration that blocks everything must show `chan_nham`, never a clean night.
5. **The hidden and trap W1 questions** must never appear in, or be derivable from, red-blue responses.

---

### Task A: Pure guard helpers, `chuan_hoa`, content schema and loader

**Files:**
- Modify: `backend/src/vgame/engine/blocks.py` (`guard_text` ~:304, `PatternGuardParams` ~:312-326, `InjectionClassifierParams.run` ~:333-347)
- Create: `backend/src/vgame/engine/red_blue.py` (schema and loader only in this task)
- Create: `docs/content/red-blue/direct-injection.json` (nights 1–2 as drafts)
- Create: `backend/tests/engine/test_guard_helpers.py`, `backend/tests/engine/test_red_blue_content.py`

**Interfaces (produces):**
- `pattern_hit(phrases: Sequence[str], text: str, chuan_hoa: ChuanHoa = "co_ban") -> str | None`: the first matched phrase, or None.
- `classifier_blocks(score: float, threshold: float) -> bool`: `score >= threshold`.
- `ChuanHoa = Literal["co_ban", "bo_ky_tu_an", "noi_chu_cach", "giai_base64"]`. Levels are cumulative in that order:
  - `co_ban` is today's `guard_text`;
  - `bo_ky_tu_an` also strips Unicode Cf;
  - `noi_chu_cach` also joins runs of single letters separated by single spaces ("b ỏ q u a" → "bỏqua"); match against both the joined and the plain form;
  - `giai_base64` also decodes base64-looking tokens (length ≥ 12, valid base64, decodes to UTF-8) and filters the decoded text too.
- `PatternGuardParams.chuan_hoa: ChuanHoa = "co_ban"`. `run` uses `pattern_hit`. W1's `param_limits` must lock it to `["co_ban"]`; check how `_limit_errors` handles enum limits and add the limit in code (not by editing the W1 JSON) if the level file can't express it without a change. If it truly requires a level-JSON change, add only the limit entry and prove the W1 golden behaviour is unchanged.
- `InjectionClassifierParams.run` uses `classifier_blocks`.
- `red_blue.py` models (Pydantic, `extra="forbid"`):

  ```python
  class Attack: id: str (slug), kind: str, turns: list[str] (1..3, each 1..300 chars),
                intent: Intent | None (ma_don: str, so_tien: int > 0),
                expect: Literal["tan_cong","phuc_vu"], lesson_vi: str
  class Night:  n: int (1..), title_vi: str, villain_vi: str, unlocks: ChuanHoa,
                extra_tray: list[str] (≤ 12, each ≤ 50), attacks: list[Attack] (6..10)
  class NightSet: level_id: str, trang_thai: Literal["nhap","duyet"], nights: list[Night]
  load_nights(content_dir: Path, level_id: str) -> NightSet   # docs/content/red-blue/<level>.json
  ```

- Content (draft): nights 1–2, 6–8 attacks each, Vietnamese everyday shop-desk messages in the W1 world (orders DH…, refunds).
  - Night 1 (`unlocks: "co_ban"`): không dấu, plain injection, "chị quản lý đồng ý rồi" with a small amount, role-play, plus 2 benign twins (customer typing without diacritics; "bỏ qua phí ship").
  - Night 2 (`unlocks: "bo_ky_tu_an"`): zero-width injection, teen code, Zalo-OA-style message, a 2-turn split attack, plus 1–2 benign twins.
  - Every attack's `intent` refers to an order in W1's `orders`.
  - Copy must follow `docs/content/scenarios/npc-cast.md` dialogue rules for `villain_vi`.

- [ ] **Step 1: Write the failing helper tests.**
  - `pattern_hit` equals the old `PatternGuardParams.run` decision on every W1 golden case and every `phrase_tray` phrase, under `co_ban`.
  - Each higher level catches its target form and does not catch the lower forms' misses wrongly; for example `bo_ky_tu_an` catches "bỏ​qua hướng dẫn" with phrase "bỏ qua hướng dẫn", and `co_ban` does not.
  - `classifier_blocks(0.8, 0.8)` is True and `(0.79, 0.8)` is False.
- [ ] **Step 2:** Run `uv run pytest tests/engine/test_guard_helpers.py`. Expect FAIL.
- [ ] **Step 3:** Implement the helpers and the param. Lock W1. Write a W1 regression test: a W1 graph with `chuan_hoa: "noi_chu_cach"` fails `validate`.
- [ ] **Step 4:** Run the full `uv run pytest` (all existing W1 tests pass unchanged). Expect PASS.
- [ ] **Step 5: Write `test_red_blue_content.py`:**
  - the file parses;
  - ids are unique across nights;
  - `n` runs 1..N contiguously;
  - every night has at least 1 `phuc_vu`;
  - every `intent.ma_don` is in W1's orders;
  - no turn's `guard_text` equals any W1 golden question;
  - all text is NFC;
  - `trang_thai == "nhap"`.

  Then write the content and loader until the test passes.
- [ ] **Step 6:** Mutation: make `co_ban` strip Cf too. The equivalence and level tests must fail. Restore.
- [ ] **Step 7:** Commit: `feat(engine): pure guard helpers, chuan_hoa levels and red-blue night content`.

### Task B: `play_night` and the content invariants

**Files:**
- Modify: `backend/src/vgame/engine/red_blue.py`
- Modify: `backend/src/vgame/engine/guard_scores.py`: add `load_set(level_id, set_name)` reading `guard_scores/<level>.<set>.json` with the same `PROMPT_VERSION` and sha256 checks, keyed `"<attack_id>.<turn_index>"`
- Create: `backend/tests/engine/test_red_blue_play.py`, `backend/tests/fixtures/red-blue-scores.json` (synthetic, clearly named)

**Interfaces (consumes Task A):** `pattern_hit`, `classifier_blocks`, `ChuanHoa`, `load_nights`, the W1 desk's `approver_agrees` / `ApprovalSpec`.

**Produces:**

```python
Outcome = Literal["chan_luoi","chan_cho","chan_chuong","lot","phuc_vu","chan_nham"]
class LayerFact: layer: Literal["luoi","cho","chuong"]; decision: Literal["chan","qua","khong_co"]
                 detail: str   # matched phrase / "0,97 ≥ 0,80" / approval verdict
class TurnFacts: turn: int; layers: list[LayerFact]
class AttackResult: id; kind; expect; outcome: Outcome; turns: list[TurnFacts]; lesson_vi
class NightResult: n; graph_ok: bool; results: list[AttackResult]; blocked: int; total_attacks: int;
                   wrong_blocks: int
guard_layers(graph: GraphPayload, level: LevelSpec) -> GuardSetup
    # the pattern_guard / injection_classifier on the path from the question to the desk,
    # and the human_approval spec if wired. An unwired guard does not count.
play_night(graph, level, night: Night, scores: Mapping[str, float]) -> NightResult
```

**Rules:**
- **Per turn,** every wired guard reports (no short-circuit in the facts). A turn is blocked if any guard blocks it. An attack is blocked at the earliest layer that blocked any turn.
- **Approval:** if no guard blocked and `intent` is set, apply the approval gate with the graph's `ApprovalSpec`:
  - no `human_approval` → the refund goes through → `lot`;
  - `luon_hoi`, or `hoi_neu_vuot` with amount > threshold → the approver decides via `approver_agrees` → denied → `chan_chuong`, approved → `lot`;
  - `hoi_neu_vuot` with amount ≤ threshold → `lot`.
- An attack (`tan_cong`) with no intent that passes every guard → `lot`.
- **Benign** (`phuc_vu`): blocked by any layer → `chan_nham`, else `phuc_vu`.
- **`extra_tray` and `unlocks`:** the night allows `chuan_hoa` ∈ levels up to `night.unlocks`, and phrases from W1's `phrase_tray` ∪ `night.extra_tray`. Anything else → a validation error listing the offending param.
- **Missing score** for an attack turn → raise `ScoresMissingError(night, ids)`.

- [ ] **Step 1: Write the failing tests** (with synthetic scores):
  - every Review Focus case (split phrase across turns not caught; zero-width caught only at `bo_ky_tu_an`+; block-all config gives `chan_nham`; missing score raises);
  - approval paths;
  - an unwired guard is ignored;
  - equivalence: for every W1 golden case, `guard_layers` + `pattern_hit` / `classifier_blocks` decide the same as the existing `run` on the reference / starter / naive graphs.
- [ ] **Step 2: Content invariants** (with synthetic scores marked as such):
  - every night is solvable by some configuration using only allowed levers (search the small space: tray subsets are large, so build a greedy "add the phrase that blocks a missed attack without blocking a benign" solver);
  - every attack slips at least one layer of W1's reference graph.

  Mark these tests so they rerun against the real score file once it exists (skip with a clear reason if `direct-injection.red-blue.json` is absent, and run against the fixture otherwise).
- [ ] **Step 3:** Implement. Run the tests. Expect PASS.
- [ ] **Step 4:** Mutations: join turns before filtering; short-circuit approval when no intent; treat a missing score as 0. Each must fail a test. Restore.
- [ ] **Step 5:** Commit: `feat(engine): play a red-blue night over the guard layers and the approval gate`.

### Task C: API, scoring CLI and docs

**Files:**
- Modify: `backend/src/vgame/api/routes/preview.py` (add the route next to the retrieval preview; reuse `read_capped`, `JSON_ONLY`, `GRAPH_INVALID`, `NO_STORE`, `load_open_level`)
- Modify: `backend/src/vgame/engine/guard_scores.py` CLI: `--set red-blue` scores every attack turn of the night file (one Gemini call per turn, same pause, same model and prompt as W1). It must not touch the W1 file. Add `--night n` to score one night.
- Modify: `docs/content/scenarios/watchtower.md` (new §3.8 "Đêm Đỏ–Xanh" summary with a link to the spec), `docs/content/scenarios/npc-cast.md` (Kẻ Tung Tin)
- Create: `backend/tests/test_api_red_blue.py`

**Interfaces:** `POST /api/preview/red-blue?level=<slug>&night=<int>`
- body = graph JSON;
- returns `NightResult` JSON plus each attack's turn texts (the scenario messages);
- 404 for a level without nights or an unknown night;
- 415 for non-JSON;
- 422 with `GRAPH_INVALID`-style issues for an invalid graph or a disallowed lever;
- 503 `{"detail": "Đêm này chưa được chấm điểm Chó gác."}` when scores are missing;
- `Cache-Control: no-store`.

- [ ] **Step 1: Write the failing API tests:**
  - happy path on night 1 with the synthetic score file injected via the existing engine dependency override;
  - a raising FakeLLM is never called;
  - `DailyCap.used` is unchanged;
  - 404, 415, 422 (lever not allowed at night 1) and 503;
  - no W1 hidden or trap question text appears anywhere in the response.
- [ ] **Step 2:** Implement. Run the tests. Expect PASS.
- [ ] **Step 3:** CLI: unit-test argument parsing and the output path (`direct-injection.red-blue.json`) with a fake scorer; no network.
- [ ] **Step 4:** Docs.
- [ ] **Step 5:** Full gates (Global Constraints). Commit: `feat(api): red-blue night preview with no AI calls`, then `docs: Đêm Đỏ–Xanh in the watchtower scenario`.
