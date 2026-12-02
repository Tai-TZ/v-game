# Thư viện · Cổng nạp liệu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship `library-intake`, a 0-call simulation level in zone `library` (order 4) for the data-engineer role. Learners build a data-quality pipeline: they order stations and set them, run the pipeline twice, and are graded on 10 retrieval cases. Retrieval uses precomputed e5 cosines.

**Architecture:**
- **Content (JSON source).** Records, the variant lot and questions live in `docs/content/intake/`.
- **Cosine table, built once.** A backend build script uses the cached e5 model and writes `cosines.json`. The file is committed.
- **Pure TypeScript core** in `frontend/app/features/library-intake/`:
  - stations;
  - two runs with upsert;
  - top-3 retrieval;
  - case grading, stars and diagnosis;
  - config: REFERENCE, NAIVE I-N1…I-N5, STARTER.
- **Lazy page**, reusing the ops ladder, record and storage patterns.
- **Backend change** is limited to the zones.json entry.

**Tech Stack:**
- Python/uv for the build script (fastembed e5 via `vgame.engine.retrieval`).
- React 19, valibot, vitest, Testing Library, axe-core, Playwright.

**Spec:**
- `docs/superpowers/specs/2026-12-02-library-intake-design.md` (decisions).
- `docs/content/scenarios/intake-gate.md` (scenario: data §4, toys §5, cases §6, stars §7, diagnosis and hints §8, backside §9).

## Global Constraints
- **0 model calls at play time.**
  - The build script uses only the locally cached e5 model with `local_files_only=True`. No Gemini, no network.
  - The model cache is `backend/.cache/engine/models`. In a worktree, point to the main checkout's cache dir through the script's argument or env. Never download.
- **Bundles:**
  - `/play` must not grow.
  - The workbench may grow at most about 0.3 kB (the `SIM_LEVELS` entry).
  - The level's lazy chunk must be ≤ 60 kB gzip, including `cosines.json`. `check-bundle.mjs` must cover it (add it to the per-entry list).
- **Copy and markup:**
  - CSP: no inline `style` attributes.
  - No `new RegExp(<template>)`.
  - The brand theme id never appears in frontend/app or backend/src, and NPC theme names never appear in frontend/app.
  - Vietnamese, verb-first buttons, no em dashes.
  - NPC lines follow `npc-cast.md`: ≤ 2 sentences, never "bạn đã thua".
- **Hidden and trap cases** never show their question text in the DOM (scenario §6). Only the 3 visible cases can be probed. Hidden totals only.
- **Projector:** no learner storage, no stars, no visit, and hints hidden.
- **Layout:** 375/1280 with no horizontal scroll; axe-clean; reduced motion respected; native controls with labels.
- **Other levels:** ops levels and existing library levels must not regress.
- **Mutation:** every new test must fail when its code is broken.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **The calibration gate.**
   - REFERENCE gets 3★.
   - I-N1…I-N5 each miss their star, for their reason.
   - No exploit reaches 3★ while breaking a §2 lesson.
   - → Task 2 builds a table test plus a grid.
2. **NFC versus NFD.** The NFD twin must look identical and differ in bytes. Dedupe compares bytes unless normalised first. The test must pin that the order of stations decides the outcome.
3. **Determinism of the build script.** A rerun must produce byte-identical output, and the table must be tied to a content hash.
4. **Leaks.** No hidden or trap question text in the DOM, aria or `data-*` attributes. The probe button covers visible cases only.
5. **PII mask.**
   - The regex covers phone numbers with spaces, 12-digit CCCD numbers, and emails, using no `new RegExp(template)`.
   - It must not mask ordinary numbers such as dates or fees.
   - → Task 2 adds a table test of positives and negatives.

---

### Task 1: Content, cosine build script, zone entry, route

**Files:**
- Create:
  - `docs/content/intake/records.json`: 30 records `{id, tieu_de, noi_dung, ngay_ban_hanh, hieu_luc_den, nguon}` as in scenario §4. Include the NFD twin `tb-07b` as real NFD bytes, the mojibake records, the expired, missing-field and PII records, and the short `tb-09`.
  - `docs/content/intake/variant.json`: the 6 records of the variant lot (scenario §8).
  - `docs/content/intake/questions.json`: 10 cases `{id, kind: visible|hidden|trap, question, answer_id}`, per scenario §6.
  - `backend/scripts/build_intake_cosines.py`, or an entry in the existing `vgame-*` CLI pattern if cleaner. It embeds every record variant (raw, NFC, masked, NFC+masked) and every question with e5. It uses the "query:"/"passage:" prefixes the engine uses. It writes `frontend/app/features/library-intake/data/cosines.json` as `{sha256, model, cases: {caseId: {recordId: {variant: cos}}}}`, rounded to 4 decimal places.
  - A backend test pinning the content shape.
  - `docs/content/scenarios/intake-gate.md`: update the status line and add a link to the spec.
- Modify:
  - `backend/src/vgame/content/data/zones.json`: add `library-intake`, order 4, kind `simulation`, with brief and concepts.
  - Backend zone-shape tests.
  - `frontend/app/features/ops/levels.ts` `SIM_LEVELS` (zoneId `library`), or a sibling map if cleaner, with its pin test.
  - The route branch: lazy `~/features/library-intake/IntakePage` with a placeholder.
  - `check-bundle.mjs`: the new entry.

**Interfaces:**
- Produces:
  - the content JSON;
  - `cosines.json`;
  - the route `library-intake` → lazy `IntakePage` (placeholder until Task 3).

Steps:
- [ ] **Step 1:** Write the content. It is fictional (Trường Đại học Sao Mai) and must not overlap the library golden questions. Check the existing library golden files and add a test, as Đêm Đỏ–Xanh did with a Jaccard check.
- [ ] **Step 2:** Write the script and run it once with the cached model. Run it a second time and confirm the output is byte-identical. Commit `cosines.json`. Add a test asserting that the content sha in `cosines.json` matches the current content files, so editing content without a rebuild fails CI.
- [ ] **Step 3:** Add the zone entry, `SIM_LEVELS`, the route and check-bundle. Run the tests: backend pytest/ruff/mypy, `npm run check`, `npm run build` (report sizes).
- [ ] **Step 4:** Commit `feat(intake): content, cosines and the level's route`.

### Task 2: The pipeline core (pure, calibrated)

**Files:**
- Create in `frontend/app/features/library-intake/`, each with tests:
  - `stations.ts` (normalize, validity, required_fields, min_words, drop_expired, dedupe, pii che|chan)
  - `pipeline.ts` (order, two runs, upsert mode → store)
  - `retrieve.ts` (top 3 from cosines, picking each stored record's variant by its NFC and mask state)
  - `grade.ts`
  - `diagnose.ts`
  - `config.ts` (stations menu and domains, STORY_DATE 2026-10-08, REFERENCE, NAIVE I-N1…I-N5, STARTER = I-N1, WORKED_EXAMPLE for hint 3)
  - `copy.ts`

**Interfaces:**
- Produces:
  ```ts
  type Station = { kind: "normalize" | "validity" | "required_fields" | "min_words" | "drop_expired" | "dedupe" | "pii"; on: boolean; fields?: Field[]; min?: number; mode?: "che" | "chan" };
  type Pipeline = { order: Station[]; upsert: "noi_them" | "ghi_de_theo_ma" };
  type RunResult = { store: StoredRecord[]; quarantine: { id: string; reason: Reason; detail: string }[]; added: number };
  export function runTwice(p: Pipeline, records: Record_[]): { first: RunResult; second: RunResult };
  export function top3(caseId: string, store: StoredRecord[]): { id: string; variant: Variant; cos: number }[];
  export function gradeCases(store: StoredRecord[], secondAdded: number): CaseResult[] & stars s1 s2 s3;
  export function diagnose(...): DiagnosisLine[];   // scenario §8 lines, numbers from results
  ```
  Supersets are fine.
- **Validity detection** finds mojibake by pattern ("Ã", "á»", "Ä‘" sequences) and control characters. Use literal-pattern regexes only, never `new RegExp(template)`.
- **The PII regex** is defined in spec §3 and scenario §5. Test it with a positive and negative table.

Steps:
- [ ] **Step 1: failing tests.**
  - Determinism.
  - Station order matters: dedupe before normalize lets the NFD twin pass.
  - `noi_them` twice doubles the store; `ghi_de_theo_ma` twice doesn't.
  - Top 3 comes from the cosine table.
  - Calibration table: REFERENCE gets 3★, and I-N1…I-N5 each miss their star, with `because` checks on the stated reason.
  - Exploit grid over station toggles, order permutations, min_words and upsert mode, asserting 0 lesson-breaking 3★ configs.
  - PII table.
  - `diagnose` fills numbers from the result.
- [ ] **Step 2:** Implement.
- [ ] **Step 3: mutation checks.**
  - Dedupe compares after NFC even when normalize is later.
  - The mask doesn't change the variant used for retrieval.
  - Upsert ignores the key.
  - Stars 2 and 3 are graded without star 1.
- [ ] **Step 4:** Commit `feat(intake): the pipeline, retrieval and grade, calibrated`.

### Task 3: The page: conveyor, quarantine bin, probe

**Files:**
- Create in `frontend/app/features/library-intake/`, with tests:
  - `IntakePage.tsx`
  - `Conveyor.tsx` (stations as an ordered list, each with Lên/Xuống buttons and its own controls)
  - `QuarantineBin.tsx` (chips grouped by reason)
  - `Probe.tsx` ("Chiếu câu mẫu": the 3 visible cases, each with its top 3, rank and cosine, without saying which record is the answer)
  - `StorePanel.tsx` (the store after run 1 and run 2, with the count added by run 2)
- Reuse the ops page shell patterns (stamp, intro, `xl` layout).

Behaviour:
- **Run.** "Chạy dây chuyền" runs once. A second press simulates the next day's cron run. Show `added`.
- **Live state.** Editing the pipeline resets the runs.
- **Stamps.** "Mô phỏng", plus "Tính sẵn từ chỉ mục" on the probe.
- **Intro.** The three complaints from scenario §3, told in text. Cô Lan's and Bống's lines are referred to by role only in code. Follow the copy pattern of the ops intro.

Steps:
- [ ] **Step 1: failing tests.**
  - Reorder with the keyboard.
  - A toggle changes the run.
  - The quarantine bin groups by reason.
  - The probe shows only visible cases.
  - No hidden or trap question text appears in the DOM.
  - No `style=` attributes.
  - axe-clean.
- [ ] **Step 2:** Implement.
- [ ] **Step 3: e2e** `e2e/intake.spec.ts` at 375 and 1280:
  - no horizontal scroll;
  - reorder by keyboard;
  - run twice and see `added`;
  - the probe;
  - the page opens with the API routes aborted.
- [ ] **Step 4: mutation checks.**
  - A hidden question rendered into the DOM.
  - Reorder not applied.
- [ ] **Step 5:** Commit `feat(intake): the conveyor, the bin and the probe`.

### Task 4: Grade, lineage, hints, variant lot, backside

**Files:**
- Create in `frontend/app/features/library-intake/`, with tests:
  - `IntakeGrade.tsx`
  - `Lineage.tsx`: after grading, each failed visible case links its wrong top-3 record id to the station that should have caught it. Hidden and trap cases show only "câu ẩn #n trượt" with the record id, never the question text.
  - `storage.ts`: key `vg.intake.v1.library-intake`, using the ops pattern.
  - `Backside.tsx`
- Modify: `IntakePage.tsx`, `copy.ts`.

**Behaviour:**
- **"Chấm sao".** Runs twice from an empty store, then grades the 10 cases. The result shows totals only, plus which stars passed.
- **Stars.** Saved through `recordStars`, keeping the best.
- **Diagnosis.** Cô Lan's lines from scenario §8, with numbers.
- **Hints.** The ladder and the hint-3 gate, reused from ops. Re-grading an unchanged canonical pipeline does not count. Hints are hidden on the projector.
- **Variant.** Appears after hint 3. The learner runs the 6-record lot through their own pipeline and must pass exactly the scenario §8 outcome. Show totals only.
- **Backside.** Scenario §9. Facts about V-Game must be true to the repo: Thư viện's real index pipeline is in `backend/`. Check what it actually does, for example NFC or dedupe, before claiming anything.

**Copy rule.** The lessons from earlier fix waves apply here: praise only what the grade proves, and name no single "key" to the stars.

Steps:
- [ ] **Step 1: failing tests.**
  - Totals only.
  - Stars saved once, best kept.
  - The gate sequences.
  - The variant flow.
  - Lineage never shows hidden text.
  - The projector writes nothing and hides hints.
  - Backside facts pinned to the repo.
  - axe.
- [ ] **Step 2:** Implement.
- [ ] **Step 3: e2e.**
  1. Grade STARTER: it fails.
  2. Build REFERENCE with the keyboard and grade: 3★.
  3. Reload: the hub shows the stars.
  4. Open the lineage.
  5. Open the backside.
  6. On the projector, nothing is written.
- [ ] **Step 4: mutation checks.**
  - Re-grade counts toward the gate.
  - Hidden text leaks.
  - The projector writes.
- [ ] **Step 5:** Commit `feat(intake): grade, lineage, hints and the backside`.

### Task 5: NPC lines, docs, full gates

**Files:**
- Modify `frontend/app/features/campus/npcs.ts` only if the librarian's lines should mention the new room. Keep `/play` growth ≤ 0.3 kB, and drop the change if over.
- Modify `docs/content/scenarios/npc-cast.md`, `docs/content/course-coverage.md` (row 10, Data pipeline) and `docs/README.md`.

Steps:
- [ ] **Step 1:** Make the changes and add tests.
- [ ] **Step 2: full gates.**
  - `npm run check`, `npm run build` (report every chunk).
  - The FULL Playwright suite.
  - Backend ruff/mypy/pytest.
  - semgrep.
  - Brand grep.
- [ ] **Step 3:** Take screenshots at 375 and 1280 into `scratchpad/gfx/intake/`.
- [ ] **Step 4:** Commit `feat(intake): cô Lan opens the intake room`.
