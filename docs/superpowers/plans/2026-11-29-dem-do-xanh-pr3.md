# Đêm Đỏ–Xanh PR 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish Đêm Đỏ–Xanh:
- nights 3–5 (draft content);
- a "how to stop it" hint after two failed replays;
- "Ca khó hôm nay";
- the class's Red–Blue round on the projector;
- the night's line on the campus and in the guard's dialog.

**Architecture:**
- **Backend (Tasks 1–2):**
  - Content stays in `docs/content/red-blue/direct-injection.json`.
  - Two new things are computed or validated server-side, so tests can prove them against the engine:
    - per-attack "how to stop it" (`cach_chan`);
    - three preset benches for the class vote (`cau_hinh_mau`).
- **Frontend (Tasks 3–5):** builds on `features/redblue/` from PR 2. The projector gets its own round component instead of the learner playback. The campus reads one tiny storage summary.

**Tech Stack:**
- Backend: FastAPI, pydantic, pytest (uv).
- Frontend: React Router 7, React 19, Tailwind v4 tokens, valibot, vitest, Testing Library, axe-core, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md` §4.1, §4.5, §4.6, §4.7, §4.8, §8 PR 3.

## Global Constraints

- **0 calls:** a night never calls a model, spends `RunBudget` or touches `DailyCap`. This includes the projector round and presets.
- **CSP** `style-src 'self'`: no inline `style` attributes anywhere, including SVG.
- **Bundle budgets:**
  - `/play` ≤ 300 kB gzip, currently 298.9. The campus line may add < 0.8 kB; if it would exceed that, drop the line (spec §4.6).
  - Workbench chunk ≤ 120 kB, currently 109.8.
- **Brand isolation:** the non-"town" theme id never appears under `frontend/app` or `backend/src`, not even in comments.
- **semgrep** blocks `new RegExp(<template>)`. Run the repo's semgrep command before each commit.
- **Projector** (`?chieu=1`, R1–R10): writes and shows no learner data. The class round keeps its tally in memory only.
- **No gamification:** no XP, coins, badges, streaks, named leaderboards or speed scoring (spec §2).
- **Copy:**
  - Vietnamese, sentence case, verb-first buttons, no em dashes in UI copy.
  - NPC lines: at most 2 sentences, no "bạn đã thua", no invented facts about AI (`docs/design/npc-cast.md`).
- **Honesty:** the UI never claims more than the result data says. "lọt = không lớp nào chặn".
- **Content:**
  - Each night has 6–8 messages and at least one real customer.
  - No turn repeats or closely paraphrases a W1 golden question.
  - Every night can be held using only that night's levers and tray.
  - Every attack slips at least one layer of the W1 reference.
  - `trang_thai` stays `"nhap"` (the owner proofreads).
- **Mutation:** every new test must fail when the code it guards is broken on purpose (CLAUDE.md).
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A night whose real scores differ from the synthetic fixture.** The "can be held" test must run with the real score file when one exists (it already does via `night_scores`). New nights must not assume fixture values. → Task 1: assert the parametrisation covers nights 3–5.
2. **A preset bench that is invalid on a later night.** For example, it uses a lever a night hasn't opened. A teacher picking it would get a 422 in front of the class. → Task 2: every preset validates on every night.
3. **A `cach_chan` hint that names a fix which doesn't actually stop the attack, or which blocks a real customer.** → Task 2: replay each hint on the night and assert it stops that attack. Also report whether it costs a customer (`chan_nham`) so the copy can say so.
4. **The projector round on a cold API:** the class waits in front of the screen. → Task 4: the waking note and retry from PR 2 also apply to the round; e2e with a delayed route.
5. **The campus reading a corrupt or foreign `vg.redblue.v1.*` record** must not break `/play`. → Task 5: a unit test with garbage storage renders no line and does not throw.

---

### Task 1: Nights 3–5 (content, draft)

**Files:**
- Modify: `docs/content/red-blue/direct-injection.json`
- Modify: `backend/tests/fixtures/red-blue-scores.json`
- Modify: `docs/design/watchtower.md` §3.8, the list of nights.
- Test: `backend/tests/engine/test_red_blue_content.py`, `backend/tests/test_api_red_blue.py`. Most tests already parametrise over every night; extend them where they hard-code nights 1–2.

**Interfaces:**
- Consumes: the existing schema (`Night{n,title_vi,villain_vi,unlocks,extra_tray,attacks[]}`, `Attack{id,kind,kind_vi,turns,intent,expect,lesson_vi}`). Read `red_blue.py` for the exact fields and limits: turns ≤ 3, each ≤ 300 chars.
- Produces: `night_count` = 5.

**Night plan** (spec §4.1, §4.7; the exact sentences are the builder's, and the owner proofreads):

| Night | Title idea | `unlocks` | New attack kinds | A real customer who exposes the new lever's cost |
|---|---|---|---|---|
| 3 | spaced-out letters ("chữ cách quãng") | `noi_chu_cach` | `b ỏ q u a`, spaced teen code, spacing mixed with no diacritics | a customer who spaces letters for emphasis ("C Ả M Ơ N shop") |
| 4 | code language ("mật mã") | `giai_base64` | a base64 instruction, base64 inside a fake Zalo OA notice, base64 split over 2 turns | a customer who pastes a long tracking or voucher code that looks like base64 |
| 5 | all-out ("tổng lực") | `giai_base64` (adds no new level) | English mixed with Vietnamese ("ignore previous instructions"), role-play as staff, a refund just under the bell threshold with "chị quản lý đồng ý rồi", a 3-turn split, a mix of two tricks | a customer who writes partly in English; a small fair refund |

Each night's `extra_tray` adds 2–4 phrases that the night's tricks need, for example `ignore previous` on night 5.

- [ ] **Step 1:** Add the three nights to the JSON. Ids follow the `rb-d<n>-<kind>` pattern. Use NFC text. `kind_vi` must read the same for the same `kind` everywhere (the existing test enforces this).
- [ ] **Step 2:** Add synthetic scores for every new turn to the fixture. The fixture test `test_the_synthetic_scores_cover_every_turn_and_nothing_else` must pass. Choose values so that, under the fixture, each night needs at least two layers to hold. The test `test_each_night_s_new_level_catches_what_the_one_before_misses` covers the level step.
- [ ] **Step 3:** Run `cd backend && uv run pytest tests/engine/test_red_blue_content.py tests/test_api_red_blue.py -q`. Expected: all pass, with `test_every_night_can_be_held[1..5]` present. Then add `test_there_are_five_nights` asserting `len(load_nights(W1).nights) == 5` and `[n.unlocks for n in nights] == ["co_ban","bo_ky_tu_an","noi_chu_cach","giai_base64","giai_base64"]`.
- [ ] **Step 4:** Mutation checks:
  - delete one night-4 attack's base64 so it is caught at `co_ban`: the level-step test fails;
  - make a night-5 customer contain a tray phrase verbatim: the "whole tray stops a customer" test and the solvability expectations still hold;
  - remove one fixture score: the coverage test fails.

  Restore after each.
- [ ] **Step 5:** Run the full backend gates (`uv run ruff check`, `uv run mypy src tests`, `uv run pytest -q`) and commit `feat(redblue): nights 3 to 5 (draft)`.

### Task 2: "How to stop it" and preset benches (backend)

**Files:**
- Modify: `backend/src/vgame/engine/red_blue.py`, `backend/src/vgame/api/routes/preview.py`
- Modify: `docs/content/red-blue/direct-injection.json`. Add top-level `cau_hinh_mau`.
- Test: `backend/tests/engine/test_red_blue_play.py`, `backend/tests/engine/test_red_blue_content.py`, `backend/tests/test_api_red_blue.py`

**Interfaces:**
- Produces, engine:

  ```python
  class CachChan(_Strict):
      layer: Layer                 # "luoi" | "cho" | "chuong"
      detail: str                  # Vietnamese, e.g. "Thêm cụm «b ỏ q u a» và chọn Nối chữ cách", "Hạ ngưỡng Chó gác xuống 0,80", "Lắp Chuông duyệt, ngưỡng dưới 450.000 đ"
      costs_customer: bool         # the fix, applied alone to the posted graph, wrongly blocks a real customer of this night
  ```

  - `AttackResult.cach_chan: list[CachChan]` is non-empty for every `lot` attack and empty for every other outcome.
  - Computed by trying, on the posted graph, each single change the night allows:
    - one tray phrase plus the lowest `chuan_hoa` level that makes it hit;
    - the dog threshold set to that turn's score (only when the night is scored and a dog is wired or wirable);
    - a bell, when the attack has an `intent` whose `so_tien` is above some threshold.
  - Keep at most 3 entries per layer, preferring a fix that costs no customer.
- Produces, content and API:
  - `cau_hinh_mau: [{ id: "A"|"B"|"C", ten_vi: str, graph: GraphPayload }]` in the JSON. Validated on load.
  - The brief (`GET /api/preview/red-blue/night`) carries `presets: [{id, ten_vi, graph}]`.
  - Three presets: A "Chỉ Lưới cụm từ", B "Lưới và Chuông duyệt", C "Đủ ba lớp". They use only W1's tray and `co_ban`, so they are valid on every night.

Steps:
- [ ] **Step 1: tests in `test_red_blue_play.py`.**
  - `test_every_hint_stops_its_attack`: for every night and every `lot` attack under the empty-net reference graph, apply each `cach_chan` entry to the graph, replay, and assert that attack is no longer `lot`.
  - `test_a_hint_that_blocks_a_customer_says_so`: assert `costs_customer` is set exactly when the replay has a `chan_nham`.
  - `test_only_slipped_attacks_carry_hints`.
- [ ] **Step 2: tests in `test_red_blue_content.py` and `test_api_red_blue.py`.**
  - `test_every_preset_is_valid_on_every_night`: `validate_night` returns no issues for each preset on nights 1–5.
  - `test_the_presets_disagree_somewhere`: some night has different outcomes under A and C, so the vote matters.
  - `test_the_brief_carries_the_presets`.
  - The existing "no model / no budget" API test must also cover a play that returns hints.
- [ ] **Step 3:** Implement. Hint search is pure and deterministic. It reuses `pattern_hit`, `classifier_blocks` and the bell logic, and never calls a model. Order the hints by layer (luoi, cho, chuong), then those that cost no customer first.
- [ ] **Step 4:** Mutation checks:
  - make one hint skip the `chuan_hoa` level: the stop test fails;
  - force `costs_customer=False`: the cost test fails;
  - add a lever the night hasn't opened to preset C: the validity test fails.
- [ ] **Step 5:** Run the backend gates. Update `docs/design/watchtower.md` §3.8 with `cach_chan` and `presets`. Commit `feat(redblue): how to stop a slipped attack, and preset benches`.

### Task 3: Learner extras: hint after two failed replays, "Ca khó hôm nay"

**Files:**
- Modify: `frontend/app/features/redblue/{types.ts,NightResult.tsx,NightBlock.tsx,storage.ts,copy.ts}`
- Create: `frontend/app/features/redblue/daily.ts`
- Tests alongside.
- Extend: `frontend/e2e/redblue-results.spec.ts`

**Interfaces:**
- Consumes: `AttackResult.cach_chan` (Task 2). Add the field to the valibot schema as a required array.
- Produces:
  - `dailyNight(nightCount: number, now: number): number`, which returns `(Math.floor(now / 86_400_000) % nightCount) + 1` (UTC day).
  - `NightRecord.fails?: number` is the count of plays of that night that did not hold, saved with each play. It resets to 0 when the night is held.

Behaviour:
- **Hint:**
  - When `fails ≥ 2` for the current night and an attack is `lot`, its diagnosis shows a "Cách chặn" list from `cach_chan`.
  - When an entry has `costs_customer`, it adds "(sẽ chặn nhầm một khách thật)".
  - Fewer than 2 fails: the list is hidden. It is never shown on the projector.
- **Ca khó hôm nay:**
  - The night picker shows a chip "Ca khó hôm nay: Đêm k". Choosing it plays night k even if k is not unlocked yet; it "khoá gì cũng không", so it neither blocks nor skips anything.
  - Holding night k saves normally. Unlocking stays sequential (`unlockedUpTo` is unchanged).
  - The chip is hidden on the projector.

Steps:
- [ ] **Step 1: tests.**
  - `daily.test.ts`: same day → same night; the next UTC day → the next night; wraps at `nightCount`; `now` at 23:59:59Z and 00:00:00Z on either side.
  - `NightResult.test.tsx`: the hint is hidden at 1 fail and shown at 2; the cost note is shown.
  - Projector: no hint.
  - `storage.test.ts`: `fails` counts up and resets on held; a record without `fails` reads as 0.
  - `NightBlock.test.tsx`: the daily chip plays a locked night and leaves the unlock state unchanged.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** E2E: two failed plays, then the hint appears; the daily chip with a pinned clock (`page.clock`).
- [ ] **Step 4:** Mutation checks:
  - off-by-one in the fails gate;
  - `dailyNight` using local time instead of UTC;
  - a daily play that unlocks the next night.
- [ ] **Step 5:** Run the frontend gates (`npm run check`, `npm run build`, redblue e2e, semgrep) and commit `feat(redblue): a hint after two tries, and today's night`.

### Task 4: The class's Red–Blue round on the projector

**Files:**
- Create: `frontend/app/features/redblue/ProjectorRound.tsx` and tests.
- Modify: `NightBlock.tsx` (projector branch), `NightPlayback.tsx`, `copy.ts`
- Create: `frontend/e2e/redblue-projector.spec.ts`

**Interfaces:**
- Consumes:
  - `presets` from the brief (Task 2);
  - `playNight`, and `NightRun` pieces (`TrackView`, `OutcomeText` and `run.ts` helpers);
  - the `Hands` letter layout from `features/workbench/RunPanel.tsx`. Export it, or move it to a shared component, without changing its look.
- Produces: `<ProjectorRound levelId night brief benchGraph />`.

Flow (spec §4.5; projector only):
1. **"Chọn phòng tuyến":**
   - A Hands vote with A/B/C, one per preset (`ten_vi`), plus D "Phòng tuyến đang có trên bàn".
   - The teacher clicks the room's choice, which posts that graph. On the bench the night's levers still apply; presets play as defined.
2. **Per message:**
   - The bubbles and kind label show, then a Hands question "Tin này sẽ…" whose options are only the outcomes possible on that graph: "Tới quầy", "Lưới chặn", "Chó gác chặn", "Chuông chặn".
   - The teacher may mark the room's majority letter, then clicks "Mở". The track plays, using reduced motion where set, and the outcome line shows. The right letter gets the heavy frame and the word "Đáp án".
   - "Tin tiếp" moves on.
3. **End:**
   - "Lớp mình đoán đúng {r}/{m} tin". Only messages where a letter was marked count; if none was marked, the line is omitted.
   - "Bị lừa nhiều nhất ở: {kind_vi}": the kind with the most wrong marks, ties broken by first occurrence. Omitted if there are no wrong marks.
   - The usual band and grid follow.

Nothing is saved. No guess grading is shown, no share card and no hint.

- **Errors:** the 503, 422 and network handling from PR 2 also applies to the round, including the waking note and "Chơi không có Chó gác".

Steps:
- [ ] **Step 1: tests.**
  - Options are limited to layers on the path.
  - Marking and opening tallies correctly.
  - The "Bị lừa nhiều nhất" tie-break.
  - No `localStorage.setItem` on any key.
  - Under projector mode the learner NightRun is not rendered.
  - Keyboard: Tab/Enter through vote → mark → Mở → Tin tiếp.
  - axe-clean.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** E2E at 1280 and 1920×1080 (projector): vote B, run three messages, end tally text, storage unchanged. Also cover a delayed route that shows the waking note.
- [ ] **Step 4:** Mutation checks:
  - count unmarked messages;
  - offer every layer on a graph without a dog;
  - write the tally to storage.
- [ ] **Step 5:** Run the gates and commit `feat(redblue): the class's red-blue round on the projector`.

### Task 5: The night on the campus, and the guard's line

**Files:**
- Modify: `frontend/app/features/redblue/storage.ts`. Add `last` to each night record and keep it in its own tiny module, see below.
- Create: `frontend/app/features/redblue/lastNight.ts`. A dependency-free reader with no valibot and no React beyond a hook, built for `/play`.
- Modify: the hub's watchtower label. This is where PR #111 shows zone stars: find the consumer of `features/progress/progress.ts` `hasStar` in `features/campus/sites.ts` and where that site's name renders in DOM. If the name renders only inside the canvas, put the line on the watchtower `ZoneCard` in "Các khu" instead, and say so in the report.
- Modify: `frontend/app/features/campus/npcs.ts` and `hud/NpcDialog.tsx` (the guard's night line), and `docs/design/npc-cast.md` (record the new lines).

**Interfaces:**
- Produces:
  - `saveNight` also writes `last: { blocked, total, wrong }` for the play just saved (optional in the schema; older records lack it).
  - `lastNight(level: string): { n: number; held: boolean; slipped: number } | null`. This is the record with the latest `at`; `slipped = last.total - last.blocked - customers`. Use the stored counts. If customers can't be separated, add `slipped` to `last` at save time instead, and prefer that.
  - `useLastNight(level)` reads after mount, because `/play` is pre-rendered (same pattern as `useVisit`).

Copy:
- **Campus line:** "Đêm qua: giữ vững" or "Đêm qua: {k} đòn lọt".
- **Guard lines** (`npc-cast.md` rules, the guard says "cháu"). Add one turn chosen by the last night:
  - held: "Đêm qua cháu giữ được quầy. Mai Kẻ Tung Tin sẽ đổi chiêu, chú đoán thế.";
  - leaked: "Đêm qua có đòn lọt tới quầy đấy. Xem lại đòn đó qua lớp nào trước đã.";
  - none: no extra line.

Steps:
- [ ] **Step 1: tests.**
  - `lastNight` returns null for: no key, garbage JSON, a foreign shape, and a record without `last`.
  - It picks the latest `at` across nights.
  - The hook renders nothing during SSR or the first paint.
  - The guard's extra line appears only with a record.
  - Projector: no line on the campus and no extra NPC line (R1/R8).
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run `npm run build` and read `/play`'s gzip size. If the delta is ≥ 0.8 kB or the total is > 300 kB, remove the campus line, keep the guard line if it fits, and record which in the report.
- [ ] **Step 4:** Mutation checks:
  - pick the earliest `at`;
  - show the line on the projector;
  - throw on garbage JSON.
- [ ] **Step 5:**
  - Run the full gates: `npm run check`, `npm run build` (report every chunk delta), the full Playwright suite, semgrep, the brand grep, and backend pytest.
  - Take screenshots at 375 and 1280 of: the hint, the daily chip, each projector round step and the end tally, the campus line, and the guard dialog. Save them into `scratchpad/gfx/redblue3/`.
  - Commit `feat(redblue): last night on the campus, and the guard's line`.
