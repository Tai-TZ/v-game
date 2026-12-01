# Trạm vận hành · Giờ cao điểm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship zone "Trạm vận hành" with the 0-call simulation level `ops-rush-hour`. Its rush-hour board is drawn with d3. Make room in `/play` first.

**Architecture:**
- The backend serves a new zone (`operations`) and a new level kind (`simulation`). The level has metadata only.
- The frontend has a pure seeded simulator (`simulate(config, seed)`) and pure graders, both calibrated by tests.
- A lazy simulation page renders a per-minute table, plus a d3-computed SVG overlay, which React renders.
- The route `/play/:zoneId/:levelId` picks the simulation page when `kind === "simulation"`.

**Tech Stack:**
- FastAPI and pydantic (uv, pytest).
- React Router 7, React 19, Tailwind v4 tokens, valibot.
- New: `d3-scale`, `d3-shape`, `d3-array` (+ `@types/*`).
- vitest, Testing Library, axe-core, Playwright.

**Spec:**
- `docs/superpowers/specs/2026-12-01-ops-rush-hour-design.md`: the decisions.
- `docs/content/scenarios/rush-hour.md`: the scenario. It is the source for the model defaults (§4), toys and ranges (§5), board (§6), stars, naive configs and the reference solution (§7), diagnosis lines and hints (§8), and the backside (§7 table and §9). Executors read both.

## Global Constraints
- **0 model calls.** The level never calls the API to play. The simulation runs in the browser, so the level works while Render sleeps.
- **Bundles:**
  - `/play` ≤ 300 kB gzip (299,660 B now). Task 1 must win ≥ 3 kB before anything is added to `/play`.
  - The workbench route ≤ 120 kB, and it must not grow from d3.
  - The new lazy simulation chunk ≤ 60 kB gzip. Add it to `frontend/scripts/check-bundle.mjs`.
- **d3:** use only `d3-scale`, `d3-shape`, `d3-array` (and `d3-time-format` if needed). Do not use `d3-selection` or `d3-transition`. React renders every SVG node.
- **CSP** `style-src 'self'`: no inline `style` attributes, including in SVG. Use presentation attributes and classes.
- **Brand isolation:** the non-"town" theme id never appears in `frontend/app` or `backend/src`, comments included.
- **semgrep** blocks `new RegExp(<template>)`. Run the repo semgrep before each commit.
- **Projector** (`?chieu=1`): writes nothing and shows no learner data.
- **No gamification:** no XP, badges or leaderboards. Stars use the existing `recordStars`.
- **Copy:** Vietnamese, sentence case, verb-first buttons, no em dashes in UI copy. NPC lines follow `docs/content/scenarios/npc-cast.md`: at most 2 sentences, never "bạn đã thua".
- **Layout:** 375 and 1280 px must have no horizontal scroll. Native `<input type="range">` for every slider. axe-clean. prefers-reduced-motion respected.
- **Zone content source:** `backend/src/vgame/content/data/zones.json` is the single source of zone content (CLAUDE.md).
- **Mutation testing:** every new test must fail when the code it guards is broken on purpose.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **The calibration gate is the product.** If the reference solution misses 3 stars on any hidden seed, or a naive config G-N1…G-N6 passes a star it should fail, the level teaches the wrong lesson. → Task 3: one table-driven test over all seeds and configs.
2. **A slider at its range edge.** For example retry `max` 5 with backoff 0, a per-user limit of 1, or `min_time_left_s` 20. It must not hang the simulator or blow past 50 ms. → Task 3: an edge-grid test with a time bound.
3. **An old frontend meeting the new zone `location: "operations"`,** or the new frontend meeting an old API. The zone list must still render. → Task 2: the frontend schema accepts the new location, and a test feeds an unknown location and expects the zone list not to crash.
4. **The board at 375 px with 10 minute rows × 5 columns.** It must have no horizontal scroll, and the d3 overlay must not be the only way to read the data. → Task 4: an e2e at 375 that checks `scrollWidth`, and the table is present.
5. **Hint 3's gate:** "3 failed grades at the same star on 3 different configs, after a look past hint 2". Re-grading an unchanged config must not count. → Task 5: a unit test that re-grades the same config 3 times and expects the gate to stay closed.

---

### Task 1: Put `/play` on a diet

**Files:**
- Modify: whatever the measurement points to under `frontend/app/routes/play.tsx`, `features/campus/**`, `features/zones/**` and `features/progress/**`.
- Read: `frontend/scripts/check-bundle.mjs` and `.vite/chunk-modules.json`, which `vite.config.ts` writes.

**Interfaces:**
- Produces: `/play` gzip ≤ 296,660 B, a gain of ≥ 3,000 B. No behaviour change.

- [ ] **Step 1:** Build and list the `/play` chunk's modules by gzip contribution. Write the top 15 into the report.
- [ ] **Step 2:** Pick changes that keep behaviour identical. Candidates:
  - Lazy-load HUD dialogs that open only on interaction (NpcDialog, LanDialog, weather layer) behind `React.lazy` with a null fallback.
  - Drop duplicate helpers.
  - Replace a heavy import with a lighter one.

  Do not touch the three.js scene's draw logic. Keep the pre-rendered HTML free of inline `style`.
- [ ] **Step 3:** Run every existing campus test, the campus e2e and the a11y suite. They must stay green.
  - A lazy dialog must still open on the first key press. Add a test that opens it immediately after mount.
- [ ] **Step 4:** Run `npm run build` and report the `/play` before/after. If < 3,000 B was saved, report what was tried. Task 6 then falls back as the spec §4.3 says.
- [ ] **Step 5:** Commit `perf(play): lazy-load what waits for a click`.

### Task 2: Zone `operations` and level kind `simulation` (backend + schemas)

**Files:**
- Modify:
  - `backend/src/vgame/content/models.py`: `ZoneLocation` gets `"operations"`, `LevelKind` gets `"simulation"`.
  - `backend/src/vgame/content/data/zones.json`: add zone `operations` "Trạm vận hành", status `open`, with level `ops-rush-hour` "Giờ cao điểm", kind `simulation`, and the brief and concepts from rush-hour.md.
  - The level-detail route/service, so a simulation level returns metadata without a graph or cases. Read how `/api/levels/:id` (or its equivalent) builds `PublicLevel`.
- Modify frontend:
  - `frontend/app/features/zones/schema.ts`: the location picklist gets `"operations"`.
  - The level-page loader schema (`features/workbench/api.ts` `loadLevelPage`): parse the simulation kind into `{ kind: "simulation", level: { id, zoneId, title, brief, concepts } }`.
  - Make zone parsing tolerate an unknown location: the zone list renders and drops that zone's campus spot. Do not fail the whole list.
- Tests:
  - backend `tests/` for content and API;
  - frontend `features/zones/*.test.ts` and `features/workbench/api.test.ts`.

**Interfaces:**
- Produces:
  - `GET` zone list includes `operations`.
  - The level detail for `ops-rush-hour` returns `kind: "simulation"` and has no `starter_graph`/`visible_cases`.
  - Frontend type `SimulationLevel = { id: string; zoneId: string; title: string; brief: string; concepts: string[] }`.
  - The loader result union gains `{ kind: "simulation"; level: SimulationLevel }`.

- [ ] **Step 1: Failing tests.**
  - Backend: the zone list has operations open with one simulation level; the level detail has no graph; the existing levels are unchanged.
  - Frontend:
    - `parseZones` accepts `operations`;
    - an unknown location does not throw (the zone is kept for the list, with `location: null`, or dropped with a console warning; pick one and test it);
    - `loadLevelPage` returns the simulation kind.
- [ ] **Step 2:** Implement.
  - Check every `Record<ZoneLocation, …>` in the frontend. `features/campus/sites.ts` `DEFAULT_STATUS`/`FALLBACK_NAME` need an entry. Keep the `/play` delta minimal and report it.
  - In `PlayLevel`, a simulation result must render a placeholder until Task 4 (for example "Đang mở trạm…"). Never render the workbench.
- [ ] **Step 3:** Run the gates: backend ruff/mypy/pytest, `npm run check`, `npm run build` (report `/play`). Commit `feat(ops): the operations zone and the simulation level kind`.

### Task 3: The simulator and the graders (pure, calibrated)

**Files:**
- Create in `frontend/app/features/ops/`, each with tests:
  - `rng.ts`: a seeded PRNG, for example mulberry32.
  - `simulate.ts`
  - `grade.ts`
  - `diagnose.ts`
  - `config.ts`: defaults, ranges, the reference solution, the naive configs, the seeds.

**Interfaces:**
- Produces:
  ```ts
  type OpsConfig = { warmup: boolean; per_user_limit: number | null /* 1–10 per minute */;
    retry: { max: 0|1|2|3|4|5; backoff_s: 0|1|2|4; jitter: boolean; respect_retry_after: boolean };
    breaker: { after: number /* 1–10 */; open_s: number /* 10–60 */ } | null;
    fallback: { min_time_left_s: number /* 0–20 */ } | null; queue_max_wait_s: number /* 5–30 */ };
  type SimEvent = /* one record per question attempt: who, minute, t_sent, t_done, outcome, model, retry index */;
  type SimResult = { events: SimEvent[]; perMinute: MinuteRow[]; stats: { answeredIn20Pct: number; p50: number; p95: number; p99: number; providerCalls: number; capUsedPct: number; maxRetriesPerMinute: number; riderMaxPerMinute: number; regularsBlockedByLimit: number } };
  type MinuteRow = { minute: number; arrived: number; answeredIn20: number; r429: number; retries: number; fallbacks: number };
  export function simulate(config: OpsConfig, seed: number): SimResult;
  export function grade(results: SimResult[] /* the 3 hidden seeds */): { stars: 0|1|2|3; s1: boolean; s2: boolean; s3: boolean };
  export function diagnose(result: SimResult): DiagnosisLine[];  // rush-hour.md §8 templates, filled
  export const SAMPLE_SEED: number; export const HIDDEN_SEEDS: readonly [number, number, number]; export const VARIANT_SEED: number;
  export const REFERENCE: OpsConfig; export const NAIVE: Record<"G-N1"|…|"G-N6", OpsConfig>; export const STARTER: OpsConfig;
  ```
- The model, the knobs and the star rules follow rush-hour.md §4, §5 and §7 exactly:
  - a 60 s provider sliding window of 15/min per model;
  - 429 with retry-after;
  - 2 % 503;
  - the API asleep for 60 s unless warmed up;
  - a 20 s SLO;
  - a daily cap of 500;
  - star 2 needs at most 5 retries in any minute, and calls ≤ 1,3 × answered;
  - star 3 needs the rider to get at most 3 per minute, and no regular student blocked by the turnstile;
  - stars 2 and 3 count only with star 1;
  - the variant seed's load shape: 2 riders, API already awake, 5 % 503.
- Provisional latencies: primary median about 3 s (tail to about 8 s), fallback median about 7 s (tail to about 16 s). Put them in `config.ts` with a `TAM` flag the backside reads.
- If the reference solution or a naive config can't be calibrated without changing a threshold the scenario marks as "chốt lại ở cổng hiệu chỉnh", tune that threshold and record it in the report. Never tune the 20 s SLO or the 15/min limit.

- [ ] **Step 1: Failing tests.**
  - `simulate` is deterministic: deep-equal over 2 runs, for 3 seeds.
  - It runs in < 50 ms per run (median of 5 in vitest).
  - Calibration table: the REFERENCE gets 3 stars on HIDDEN_SEEDS, and on the VARIANT seed.
  - Each NAIVE config misses exactly the star rush-hour.md §7 says. G-N5 fails star 3. G-N6 fails star 1. G-N1 fails 1 or 2, as the scenario says: "Bão thử lại… P95 vượt 20 s", so it fails star 1 or star 2; pin whichever the calibrated model gives and state it.
  - Edge grid: every knob at its min and max finishes in < 50 ms.
  - `diagnose` fills the 4 templates with the right numbers on a crafted result.
- [ ] **Step 2:** Implement as a discrete-event loop over a priority queue, with integer milliseconds and no `Date`.
- [ ] **Step 3: Mutation checks.**
  - Drop jitter: the G-N1 vs REFERENCE difference must still bite.
  - Off-by-one on the sliding window.
  - Count fallbacks as retries.
  - Grade stars 2 and 3 without star 1.
- [ ] **Step 4:** Commit `feat(ops): the rush-hour simulator, calibrated`.

### Task 4: The simulation page and the d3 board

**Files:**
- Create in `frontend/app/features/ops/`, each with tests:
  - `OpsLevelPage.tsx`: lazy, default export.
  - `Board.tsx`: the per-minute table.
  - `Overlay.tsx`: d3-computed SVG with the RPM gauge vs the 15 line, the retry echo waves, the rider lane, and the wait-time strip with the 20 s SLO line.
  - `StatCards.tsx`: % answered ≤ 20 s, P50/P95/P99, provider calls and daily-cap share.
  - `Knobs.tsx`: the toys from rush-hour.md §5, with native range and checkbox controls.
  - `copy.ts`
- Modify:
  - `frontend/app/routes/play-level.tsx`: `kind === "simulation"` → `React.lazy(() => import("~/features/ops/OpsLevelPage"))`.
  - `frontend/scripts/check-bundle.mjs`: add the ops chunk at ≤ 60,000 B gzip. Check the workbench budget is unchanged.
  - `frontend/package.json`: add `d3-scale`, `d3-shape`, `d3-array` and their `@types/*` at the current stable versions. Do not take a version published in the last 14 days.

**Interfaces:**
- Consumes: Task 3 `simulate`, `SAMPLE_SEED`, `STARTER`; Task 2 `SimulationLevel`.
- Produces: `<OpsLevelPage level={SimulationLevel} />`.
  - It keeps `config` state, starting from STARTER, and the `previous` result for the ghost.
  - Each knob change re-runs `simulate(config, SAMPLE_SEED)`. There is no "run" button; it is 0 calls.
- Layout:
  - The "Mô phỏng" stamp in the title.
  - The story intro (rush-hour.md §3) with anh Tùng's line.
  - Knobs, then stat cards, then the board.
  - The table is the default at 375. The overlay is shown at `lg:` and behind a "Xem biểu đồ" toggle below `lg`.
  - The ghost of the previous run shows as faded marks in the overlay and as "trước: x" in the stat cards.

- [ ] **Step 1: Failing tests.**
  - A knob change re-renders the stats.
  - The table has 10 minute rows × the §6 columns.
  - The overlay renders SVG paths with the expected data hooks (`data-ops-rpm`, `data-ops-retry-wave`, `data-ops-slo`). Assert the drawn output, not aria labels.
  - No `style` attribute anywhere in the rendered markup.
  - axe-clean.
  - Reduced motion has no transitions.
  - The route renders OpsLevelPage for a simulation level and the workbench for the others.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** E2E `e2e/ops.spec.ts` at 375 and 1280:
  - no horizontal scroll;
  - drag one slider with the keyboard (arrow keys) and see the stats change;
  - the overlay toggle at 375.
- [ ] **Step 4:** Mutation checks:
  - the overlay draws no SLO line;
  - the table loses a column;
  - a knob doesn't re-run.
- [ ] **Step 5:** Run the gates and report the chunk sizes. Commit `feat(ops): the rush-hour board, drawn with d3`.

### Task 5: Grade, stars, diagnosis, hints, variant, backside

**Files:**
- Create: `frontend/app/features/ops/{GradePanel.tsx,Hints.tsx,Backside.tsx,storage.ts}` with tests.
- Modify: `OpsLevelPage.tsx`, `copy.ts`

**Interfaces:**
- Consumes: Task 3 `grade`, `diagnose`, `HIDDEN_SEEDS`, `VARIANT_SEED`, `REFERENCE`; progress `recordStars(zoneId, levelId, stars)`.
- Produces: `vg.ops.v1.<level>` = `{ grades: { configKey, s1, s2, s3, at }[] (last 20), hintsOpened: 0|1|2|3, lookedAfterHint2: boolean, variant: { passed: boolean } | null }`. It is parsed record by record, and the projector never reads or writes it.

Behaviour, following rush-hour.md §7–§9:
- **"Chấm trên 3 seed ẩn":**
  - It shows only the totals and which stars passed. It never shows per-seed details.
  - It saves stars with `recordStars`, best kept, on non-projector only.
  - It shows the `diagnose` lines of the sample seed with anh Tùng's voice.
- **Hints:**
  - Hint 1 opens on request after the first grade.
  - Hint 2 opens after a knob change and a re-view. It highlights the "lần thử lại" column next to "câu tới" via a data hook.
  - Hint 3 needs three failed grades at the same star on three different config keys (re-grading the same key doesn't count), plus a look after hint 2.
  - After hint 3, the variant seed task: pass the failing star on `VARIANT_SEED` with no hint. Show totals only.
- **"Lật mặt sau":** the §7 engine-vs-solution table and the §9 list, with the provisional latencies marked "tạm".

- [ ] **Step 1: Failing tests.**
  - The grade shows totals only; no seed numbers leak in the DOM.
  - Stars are recorded once and the best is kept.
  - The projector writes nothing (`localStorage.setItem` spy).
  - The hint 3 gate: same config 3 times keeps it closed, 3 different configs open it.
  - The variant flow.
  - The backside shows "tạm".
  - axe-clean.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** E2E: grade the starter config (fails), set the reference solution with the keyboard, grade (3 stars), confirm the hub shows the stars after reload, open the backside.
- [ ] **Step 4:** Mutation checks:
  - count same-config re-grades;
  - show a hidden seed number;
  - write on the projector.
- [ ] **Step 5:** Run the gates and commit `feat(ops): grade on hidden seeds, hints and the backside`.

### Task 6: The zone on the campus, anh Tùng, docs and full gates

**Files:**
- Modify:
  - `frontend/app/features/campus/npcs.ts`: the operator role, `zone: "operations"`, `open` lines in npc-cast style.
  - `features/campus/sites.ts` and `WorldLabels` (only if `/play` has room after Task 1).
  - The "Các khu" list, if it needs anything.
  - `docs/content/scenarios/rush-hour.md` (status line → built, link to the spec).
  - `docs/content/scenarios/npc-cast.md` (anh Tùng's lines).
- Test:
  - campus unit tests;
  - `e2e/ops.spec.ts`: hub → "Các khu" → Trạm vận hành → Giờ cao điểm, and the operator NPC dialog links to the zone.

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: the zone is reachable from the hub's list and from anh Tùng's dialog. The `/play` delta is reported.

- [ ] **Step 1:** Write failing tests for the NPC link, the zone card and the projector, which shows no learner data.
- [ ] **Step 2:** Implement. Run `npm run build`. If `/play` > 300,000 B, drop the world label first, then anything else, until it fits.
- [ ] **Step 3: Full gates.**
  - `npm run check`, `npm run build` (report every chunk).
  - The FULL Playwright suite.
  - Backend ruff/mypy/pytest.
  - semgrep.
  - The brand grep.
- [ ] **Step 4:** Screenshots at 375 and 1280 into `scratchpad/gfx/ops/`: intro, knobs and board, overlay, grade with stars, hints, backside, hub list, NPC dialog.
- [ ] **Step 5:** Commit `feat(ops): anh Tùng opens the operations room`.
