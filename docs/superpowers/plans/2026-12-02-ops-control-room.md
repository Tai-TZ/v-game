# Trạm vận hành · Phòng điều khiển Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship `ops-control-room`, the second 0-call simulation level of zone `operations`. Learners compose alert rules over 14 days of seeded telemetry and are graded on catching three incidents fast, without false alarms.

**Architecture:**
- Pure code under `frontend/app/features/ops/control/`:
  - a seeded telemetry generator with injected incidents;
  - an alert-rule evaluator (windows, baseline, hold, episode merge);
  - a grader (catch, TTD, false alarms on 3 hidden seeds);
  - diagnosis lines.
- A lazy page reuses the rush-hour shell, ladder, storage, hints and grade panel, generalised only where needed. It has a rule builder, a daily table and d3 stacked time strips.
- Backend: a zones.json entry only.

**Tech Stack:**
- Frontend: React 19, React Router 7, Tailwind v4 tokens, d3-scale/d3-shape/d3-array, vitest, Testing Library, axe-core, Playwright.
- Backend: FastAPI and pytest for the zone entry.

**Spec:** `docs/superpowers/specs/2026-12-02-ops-control-room-design.md`. It is the scenario: model §4, stars and naive configs §5, UI §6, decisions §7, verification §8.

Prior art to read:
- `docs/superpowers/specs/2026-12-01-ops-rush-hour-design.md`
- the code in `frontend/app/features/ops/`

## Global Constraints
- **0 model calls.** Nothing in this level calls the API to play. It opens while Render sleeps, through `SIM_LEVELS` and the bundled zone stub.
- **Bundles:**
  - `/play` ≤ 300 kB gzip. It is about 262.8 kB now, and this PR may add ≤ 0.5 kB.
  - The workbench must not grow by more than 0.3 kB.
  - Ops lazy chunks ≤ 60 kB gzip each. Ops is about 32 kB now. `check-bundle.mjs` must cover any new ops chunk.
- **d3:** only `d3-scale`, `d3-shape` and `d3-array`. React renders every node. No `d3-selection` and no transitions.
- **CSP** `style-src 'self'`: no inline `style` attributes, SVG included.
- **Brand:** the non-"town" theme id must never appear in `frontend/app` or `backend/src`.
- **semgrep** blocks `new RegExp(<template>)`.
- **Projector** (`?chieu=1`): no learner storage read or written, no stars, no visit, hints hidden (R3).
- **No gamification beyond stars** (`recordStars`).
- **Copy:**
  - Vietnamese, sentence case, verb-first buttons, no em dashes.
  - NPC lines follow `docs/content/scenarios/npc-cast.md`: ≤ 2 sentences, never "bạn đã thua", no invented AI facts. Cô Thục says "cô", says "em", and talks in percentiles, not averages.
- **Honesty:**
  - The UI never claims more than the simulation shows.
  - Hidden seeds show totals only.
  - Incident bands are shown only after the first grade, and only for the sample seed.
- **Rush hour must not regress.** Generalising shared ops code must not change Giờ cao điểm's behaviour or tests.
- **Layout:**
  - 375 and 1280 have no horizontal scroll.
  - Native `<input type="range">` and `<select>`, each with a visible label.
  - axe-clean.
  - Reduced motion respected.
- **Mutation:** every new test must fail when its code is broken on purpose.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **The calibration gate is the product.**
   - REFERENCE must get 3★ on every hidden seed and on the variant.
   - CR-N1…N5 must each miss exactly its star, for its stated reason.
   - A cheap exploit must not reach 3★. Examples: one huge-window rule per metric, or thresholds at the exact incident level learned from the sample. → Task 2 runs a grid search over plausible configs and reports any 3★ config that violates a §2 lesson.
2. **The baseline in the first 7 days.** The `so_voi_nen` rule has no full history yet. It must neither fire wildly nor be blind. Incident A starts on day 3, so this matters. → Task 2 tests a pinned day-2/day-3 case.
3. **Rule edits at the edges.** Zero rules, four rules, the same metric twice, a 1-day window at the start of the series. None may crash or produce NaN in the stats. → Task 2 runs an edge grid; Task 3 has UI tests for add and remove.
4. **The page at 375 px.** It has 14 daily rows and 5 strips. There must be no horizontal page scroll, and the table must carry every number the chart shows. → Task 3 e2e checks `scrollWidth`.
5. **Shared ops code.** Generalising the ladder, storage, hints or grade panel must not change rush-hour's copy, gate or storage key. → Task 3/4: all existing rush-hour tests stay green unchanged, apart from imports.

---

### Task 1: Content, zone entry, route and scenario doc

**Files:**
- Modify:
  - `backend/src/vgame/content/data/zones.json`: add level `ops-control-room`, order 2, "Phòng điều khiển", kind `simulation`, with brief and concepts from spec §2.
  - The backend tests that pin the operations zone shape.
  - `frontend/app/features/ops/levels.ts`: `SIM_LEVELS` entry. Its test pins it to zones.json.
  - `frontend/app/features/ops/zone.ts`: the bundled zone stub, which now lists two levels.
  - The level route: `ops-control-room` opens a lazy `ControlRoomPage`. Until Task 3, a placeholder like rush-hour's.
- Create: `docs/content/scenarios/control-room.md`, the scenario in the house style of `rush-hour.md`, distilled from spec §1–§6, with a status line and a link to the spec.

**Interfaces:**
- Produces: the route branch `levelId === "ops-control-room"` → `React.lazy(() => import("~/features/ops/control/ControlRoomPage"))`.

Steps:
- [ ] **Step 1:** write the failing tests.
  - Backend: operations has 2 simulation levels in order.
  - Frontend:
    - SIM_LEVELS equals zones.json;
    - the stub lists both levels;
    - the route renders the control placeholder for `ops-control-room` and rush-hour's page for `ops-rush-hour`.
- [ ] **Step 2:** implement.
- [ ] **Step 3:** run backend ruff/mypy/pytest, `npm run check` and `npm run build`. Report `/play`, workbench and ops sizes.
- [ ] **Step 4:** commit `feat(ops): the control room level, its route and scenario`.

### Task 2: Telemetry, rules and grade (pure, calibrated)

**Files:**
- Create in `frontend/app/features/ops/control/`, each with tests:
  - `telemetry.ts`
  - `rules.ts`
  - `grade.ts`
  - `diagnose.ts`
  - `config.ts` (defaults, menus and slider domains, REFERENCE, NAIVE CR-N1…N5, STARTER, seeds, the variant's 4th incident)
  - `copy.ts`

**Interfaces:**
- Produces:
  ```ts
  type Metric = "luot_hoi" | "p95_ms" | "tu_choi" | "loi_5xx" | "so_chuoi";
  type Rule = { metric: Metric; kind: "nguong" | "so_voi_nen"; threshold: number; window: 5 | 60 | 360 | 1440 /* minutes */; hold: 0 | 15 | 60 };
  type Incident = { id: "A" | "B" | "C" | "D"; start: number; end: number /* bucket index */ };
  type Series = { buckets: number /* 4032 */; values: Record<Metric, Float64Array>; incidents: Incident[] };
  export function telemetry(seed: number, shape?: "variant"): Series;
  type Episode = { start: number; end: number; rule: number };
  export function evaluate(series: Series, rules: Rule[]): { firing: Uint8Array[] /* per rule */; episodes: Episode[] };
  export function scoreNight(series: Series, episodes: Episode[]): { caught: Record<string, boolean>; ttdMinutes: Record<string, number | null>; falseAlarms: number; nightFalse: number };
  export function grade(nights: ReturnType<typeof scoreNight>[]): { stars: 0|1|2|3; s1: boolean; s2: boolean; s3: boolean; meanTtd: number | null; maxFalse: number };
  export function diagnose(series: Series, rules: Rule[], night: ReturnType<typeof scoreNight>): DiagnosisLine[];
  ```
  Supersets are fine. Use integer bucket indices, no `Date` and no `Math.random`, and reuse `features/ops/rng.ts`.

The semantics come from spec §4 and §5 exactly:
- **Rates are weighted by requests.** `tu_choi` and `loi_5xx` are rates weighted by `luot_hoi` in a window.
- **Baseline.** It is the median of the same 5-minute slot over the previous 7 days. In days 1–7, use the days available, and nothing on day 1: a `so_voi_nen` rule is silent there. Document this.
- **Episodes.** Firing points with gaps under 1 h merge into one episode.
- **Grace.** A false alarm gets 2 h of grace after an incident ends.
- **Thresholds marked "chốt ở cổng hiệu chỉnh"** may be tuned; record every tune in the report.

Steps:
- [ ] **Step 1: failing tests.**
  - Determinism.
  - Speed: telemetry plus evaluating 4 rules takes < 30 ms, median of 5.
  - Calibration table: REFERENCE gets 3★ on the hidden seeds and on the variant. Each NAIVE misses exactly the star spec §5 names. Each `because` check asserts the stated reason, for example CR-N2's episodes all coincide with 5xx blips.
  - An exploit grid over plausible learner configs: report the count and the examples of any 3★ config that ignores `tu_choi` or uses only 1-day windows. The test asserts there are none.
  - Edge grid: 0–4 rules, duplicates, and every window and hold at the series start. No NaN, no throw.
  - Baseline days 1–3 behaviour pinned.
  - `diagnose` fills the §6 lines with numbers from the result.
- [ ] **Step 2:** implement.
- [ ] **Step 3: mutation checks.**
  - Drop the grace.
  - Merge episodes with gap 0.
  - Make the baseline include the current day.
  - Grade stars 2 and 3 without star 1.
  - Make the rates unweighted.
- [ ] **Step 4:** commit `feat(ops): the control room's telemetry and alert grader, calibrated`.

### Task 3: The control room page: rule builder, daily table, d3 strips

**Files:**
- Create in `frontend/app/features/ops/control/`, each with tests:
  - `ControlRoomPage.tsx`
  - `RuleBuilder.tsx`
  - `DayTable.tsx`
  - `Strips.tsx`
  - `strips.ts` (pure d3 computations)
- Modify, only if needed: the shared ops shell components, generalised without changing rush-hour.
- Modify: `frontend/scripts/check-bundle.mjs`, if the control room ships as its own chunk.

**Interfaces:**
- Consumes Task 2.
- Produces `<ControlRoomPage level={SimulationLevel} />`.
  - State: `rules` (STARTER), the sample series (memoised once), and the evaluation (re-run on each rule change).
  - The page leaves a slot for Task 4.

**Layout (spec §6):**
1. Stamp, then intro with cô Thục's line.
2. Rule builder: up to 4 cards. Each card has a metric `<select>`, a kind, a threshold range with value text, a window `<select>` and a hold `<select>`. Buttons "Thêm luật" and "Bỏ luật".
3. Summary: "{n} đợt báo động trên đêm mẫu" with times.
4. Daily table: the default view at 375, with the columns from spec §6.
5. d3 strips: one per metric, with
   - rule threshold lines (data hook `data-cr-threshold`);
   - baseline×k lines (`data-cr-baseline`);
   - an alert episode lane (`data-cr-episode`);
   - incident bands `data-cr-incident`, which are not rendered before the first grade. Task 4 flips that.
   - Aggregate to hourly points for drawing.
   - Show the strips at `xl`; below `xl`, behind a "Xem biểu đồ" toggle with one HTML legend, as rush-hour does after its fix wave.

Steps:
- [ ] **Step 1: failing tests.**
  - Add, remove and edit a rule re-evaluates.
  - The 4-rule cap.
  - The table has 14 rows.
  - The strips draw thresholds and episodes on the right strip, asserted through the data hooks.
  - No incident band before grading.
  - No `style` attribute.
  - axe-clean.
  - Rush-hour page tests still pass unchanged.
- [ ] **Step 2:** implement.
- [ ] **Step 3:** e2e `e2e/control-room.spec.ts` at 375 and 1280:
  - no horizontal scroll;
  - add a rule with the keyboard and see the summary change;
  - the strips toggle at 375;
  - the page opens with the API routes aborted.
- [ ] **Step 4: mutation checks.**
  - The incident band shows before the grade.
  - A threshold line is drawn on the wrong strip.
  - The cap is not enforced.
- [ ] **Step 5:** gates and sizes. Commit `feat(ops): the control room's rule builder and strips`.

### Task 4: Grade, hints, variant, diagnosis, backside, storage

**Files:**
- Create in `frontend/app/features/ops/control/`, each with tests:
  - `ControlGrade.tsx` (or a generalised `GradePanel`)
  - `controlNights.ts`
  - `storage.ts`, using the same pattern as rush-hour under key `vg.ops.v1.ops-control-room`
  - `Backside.tsx`
- Modify: `ControlRoomPage.tsx`, `copy.ts`

**Behaviour:** this mirrors rush-hour's Task 5. Read `features/ops/{nights.ts,ladder.ts,storage.ts,Hints.tsx,GradePanel.tsx,Backside.tsx}` and reuse them.
- **"Chấm trên 3 đêm ẩn":**
  - totals only;
  - stars as icons + words;
  - `recordStars`, best kept;
  - a sample-vs-hidden line when the sample passes a star that the hidden nights fail;
  - cô Thục's diagnosis of the sample night;
  - incident bands for the sample appear after the first grade.
- **Hints:** spec §6, with the ladder and the hint-3 gate from overview rule 5. Re-grading an unchanged canonical rule set doesn't count. Hints are hidden on the projector.
- **Variant:** after hint 3. It is a seed with the 4th incident D (a real 5xx rise for 3 h). Totals only.
- **Backside** (spec §6):
  - multi-window burn-rate alerts;
  - alert on symptoms;
  - label cardinality and PII;
  - V-Game's real monitoring state, read from `docs/design/engine-v0.2.md` and `docs/deploy.md`. Never invent it; if V-Game has no alerting, say so plainly.
- **Praise and lines are read off facts.** Rush-hour's fix waves found overclaims in exactly this kind of copy, so state only what the grade proves.

Steps:
- [ ] **Step 1: failing tests.**
  - Totals only.
  - Stars recorded once and best kept.
  - The projector writes nothing and hides hints.
  - Gate sequences: same set re-graded; 3 different sets.
  - The variant flow.
  - Bands after the first grade, sample only.
  - The backside's V-Game section matches the docs. Pin the key sentence to a doc fact in the report.
  - axe.
- [ ] **Step 2:** implement.
- [ ] **Step 3:** e2e. Grade STARTER and see it fail; build REFERENCE with the keyboard; get 3★; reload, and the hub shows stars; open the backside; the projector writes nothing.
- [ ] **Step 4: mutation checks.**
  - Re-grade counts.
  - A hidden-seed number leaks.
  - Hints are visible on the projector.
  - Bands show before the grade.
- [ ] **Step 5:** gates. Commit `feat(ops): grade the control room, with hints and the backside`.

### Task 5: Cô Thục, docs and full gates

**Files:**
- Modify:
  - `frontend/app/features/campus/npcs.ts`: cô Thục's lines point to both rooms. Rewrite the three parked lines about alerts and PII for this level, following npc-cast rules.
  - `docs/content/scenarios/npc-cast.md`
  - `docs/content/scenarios/rush-hour.md` §10: link to control-room.md, status built.
  - `docs/README.md` or the zones overview, if it lists levels.
- Tests: the npcs unit tests and the e2e flow hub → Trạm vận hành → Phòng điều khiển.

Steps:
- [ ] **Step 1:** failing tests for the new lines (rules, voice per turn) and the zone page listing two levels.
- [ ] **Step 2:** implement. Keep `/play` at most +0.5 kB.
- [ ] **Step 3: full gates.**
  - `npm run check`, `npm run build` (report every chunk).
  - The FULL Playwright suite.
  - Backend ruff/mypy/pytest.
  - semgrep.
  - Brand grep.
- [ ] **Step 4:** screenshots at 375 and 1280 into `scratchpad/gfx/control/`: intro and builder, strips, table, grade fail, grade 3★, bands after grade, hints, backside, zone page with two levels, cô Thục.
- [ ] **Step 5:** commit `feat(ops): cô Thục opens the control room`.
