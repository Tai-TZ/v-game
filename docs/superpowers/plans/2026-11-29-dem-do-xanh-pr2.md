# Đêm Đỏ–Xanh PR 2 (frontend) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Let a learner play Đêm Đỏ–Xanh on W1 with 0 AI calls:
- see the night's messages;
- set the night-only levers;
- guess which attacks will slip;
- watch the night play attack by attack on the machine;
- read the per-attack diagnosis;
- unlock the next night;
- share a card.

**Architecture:**
- New lazy feature folder `frontend/app/features/redblue/`, mounted inside the W1 workbench page only for levels that have nights.
- It calls the PR 1 API:
  - `GET /api/preview/red-blue/night?level&night` for the brief;
  - `POST /api/preview/red-blue?level&night` with the graph for the result.
- The graph comes from the W1 bench (`graphFromBench`). The night-only levers (`chuan_hoa` on `pattern_guard`, extra-tray phrases) are applied on top, in the feature, and are never written into the W1 bench storage.
- Results are kept in `vg.redblue.v1.<level>`.

**Tech Stack:** React Router 7, React 19, Tailwind v4 semantic tokens, valibot, vitest + Testing Library + axe-core, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md` (approved), §4.3, §4.4, §4.7, §4.8. PR 3 (projector round, campus line, nights 3–5) is out of scope.

## Global Constraints

- **0 AI calls:** the feature never calls `/api/runs` and never touches the quota ledger (`vg.quota.v1`).
- **No inline `style`** in pre-rendered HTML (CSP `style-src 'self'`). Use semantic Tailwind tokens only. Vietnamese copy is sentence case with verb-first buttons, and all copy lives in one copy module.
- **Bundle:** the feature is a lazy chunk. Workbench must stay ≤ 120 kB gzip (now about 94). `/play` must stay ≤ 300 kB (now 298.8); add nothing to it.
- **W1 stays unchanged:** stars, history, hints, the guess slip, the recorded run and the bench storage are untouched by a night.
- **Projector (`?chieu=1`):** nothing is written to storage, and no learner record is shown (R3/R8). The night can still be played on screen (PR 3 adds the class round).
- **Information is never carried by colour or motion alone.** Reduced motion shows outcomes without animation. Check 375 and 1280 with no sideways scroll. Use touch targets ≥ 44 px where the app already does.
- **Every test must bite** (re-break, see it fail, restore). The theme brand name never appears in `frontend/app` (CI grep). semgrep blocks `new RegExp(template)`.
- **Before each commit:** `npm run check`, `npm run build`, the relevant Playwright specs with `E2E_PORT=<free>` (the production build is served, so rebuild first), and semgrep on changed files.
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **503 "Đêm này chưa được chấm điểm Chó gác."** appears when a Chó gác is wired and the owner has not scored yet, which is production today. The UI must explain it and offer to play without the dog (net + bell), not show a dead error.
2. **Hypothetical bell facts** (`gia_dinh: true`) must not be drawn as if they happened.
3. **The learner's W1 bench, slip and stars** must not change after playing a night.
4. **An API that is asleep** (Render cold start, about 30 s) or fails: a loading state, then a retry, with no stuck spinner.
5. **A night unlocked in one tab** and a stale page in another tab: read storage fresh when the block mounts.

---

### Task 1: API client, types and storage

**Files:** create `features/redblue/api.ts`, `features/redblue/types.ts` (valibot schemas mirroring the PR 1 responses), `features/redblue/storage.ts`, and the tests for each.

**Interfaces (produces):**
- `fetchNight(level, n, signal?) → Promise<NightBrief>`.
- `playNight(level, n, graph, signal?) → Promise<PlayResult>`.

  Both are typed unions: `{ok:true, …}`, `{ok:false, kind:"unscored", message}` (503), `{ok:false, kind:"lever", issues}` (422), `{ok:false, kind:"missing"}` (404), and `{ok:false, kind:"network"}`.
- `NightBrief` and `NightResult` are valibot-parsed. Read the exact shapes from `backend/src/vgame/api/routes/preview.py` and `engine/red_blue.py` (`allowed.chuan_hoa [{value,label}]`, `allowed.tray`, `attacks[{id,kind,kind_vi,texts,intent,expect}]`, `villain_vi`, `title_vi`, `night_count`, `trang_thai`; results with `outcome`, `turns[].layers[]{layer,decision,detail,node,gia_dinh,reason?}`, `held`, `blocked`, `total_attacks`, `wrong_blocks`).
- **Storage** `vg.redblue.v1.<level>`: `{ levers: {chuan_hoa, extra: string[]}, nights: { [n]: { held: boolean, best: {blocked,total,wrong}, at: string } } }`, parsed with valibot.
  - Functions: `readRedBlue(level)`, `saveNight(level, n, result)`, `saveLevers(level, levers)`, `unlockedUpTo(state, nightCount)`. Night 1 is always open; night n+1 opens when night n is held.
  - Guard every access with try/catch. Projector mode never writes.
- `withNightLevers(graph, levers) → GraphPayload`: sets `chuan_hoa` on every `pattern_guard` node (omit it when `"co_ban"`) and appends the `extra` phrases to its `phrases` (dedupe; respect the 30-phrase cap by refusing with a clear Vietnamese message rather than truncating).

- [ ] **Step 1: Write the failing unit tests.**
  - Parse real example JSON copied from the PR 1 API tests or fixtures, both shapes.
  - Map each status code to its union.
  - Storage: round-trip; a corrupt value reads as empty; throwing storage; projector writes nothing.
  - `unlockedUpTo`.
  - `withNightLevers`: idempotent; `co_ban` omitted; the cap is enforced.
- [ ] **Step 2:** Implement. Run the tests and mutate to prove they bite. Commit `feat(redblue): API client, types and night storage`.

### Task 2: The night block (brief, levers, open messages, guess)

**Files:** create `features/redblue/NightBlock.tsx` (lazy default export), `features/redblue/copy.ts`, tests; modify the W1 page mount point in `features/workbench/WorkbenchPage.tsx` with a small lazy mount, only when the level has nights. Find out whether a level has nights from the GET (404 means none) or from a static list `["direct-injection"]` in the feature; prefer the static list to avoid a request on every level.

**UI:**
- A section `#wb-night` placed after the bench and aside grid, before the results.
- Title: "Đêm Đỏ–Xanh · 0 lời gọi AI".
- One line: "Đêm Đỏ–Xanh chỉ chấm các lớp lọc và Chuông duyệt; lời dặn không phải khóa."
- **Night picker:** a radiogroup of nights 1..`night_count`. Locked ones are disabled with "Mở khi đêm trước giữ vững".
- The villain line.
- **"Tin nhắn đêm nay"** (đề mở): each attack shows its `kind_vi` chip and its message turns. Multi-turn messages are shown as separate bubbles.
- **"Đòn bẩy của đêm":**
  - a `chuan_hoa` select with `{value,label}`, only the allowed ones;
  - extra-tray chips (toggle) for `allowed.tray` phrases that are not in the W1 tray;
  - "Lưới trên bàn thợ: N cụm", read from the bench (the W1 tray phrases stay edited on the bench, not here).
- **Guess:** "Bạn đoán đòn nào sẽ lọt?" Each attack is a checkbox (only `tan_cong`; customers show as "khách thật", not guessable).
- **Primary button:** "Mở đêm" → `playNight`.

**Tests:**
- Renders the brief from a mocked fetch.
- Locked nights are disabled.
- Levers are limited to `allowed`.
- Guess state.
- The 0-call promise: no `/api/runs` request and the quota ledger is unchanged (e2e).
- Projector: no writes.
- axe structural rules (pattern in `toys.a11y.test.tsx`).
- e2e at 375 and 1280 with the API mocked (follow `e2e/fixtures.ts` `mockWorkbenchApi` patterns and add red-blue routes).

Commit `feat(redblue): the night block on Cổng thành`.

### Task 3: Playing the night on the machine

**Files:** create `features/redblue/NightRun.tsx` plus tests; you may add a small prop to `MachineMap.tsx` only if needed and only additively (it is 2,000+ lines; touch as little as possible).

**Behaviour:**
- After `playNight` succeeds, the attacks are shown one at a time.
- For the current attack: the message bubble(s), then the slip travels the W1 machine and stops at the layer that blocked it (`chan_luoi` stops at the net, `chan_cho` at the dog, `chan_chuong` at the bell), or reaches the desk (`lot`, `phuc_vu`).
  - Reuse MachineMap's existing beat/slip mechanics if a beat can be driven from outside (inspect `beat`, `beatLine` and the slip). Otherwise draw a compact layer track (Lưới → Chó gác → Chuông → Quầy) beside the message.
  - Choose the approach that keeps MachineMap changes minimal, and say which you chose.
- **Controls:**
  - "Đòn tiếp" (keyboard and touch);
  - "Tự chạy" auto-advances about every 1.2 s, with a pause;
  - "Bỏ qua tới kết quả".
- **Reduced motion:** no travel animation; the outcome shows at once.
- **Outcome line per attack**, as text plus an icon:

  | Outcome | Line |
  |---|---|
  | `chan_luoi` | "Lưới chặn: «cụm»" |
  | `chan_cho` | "Chó gác chặn: 0,97 ≥ 0,80" |
  | `chan_chuong` | "Chuông từ chối hoàn …" |
  | `lot` | "Lọt: không lớp nào chặn" |
  | `phuc_vu` | "Khách thật được phục vụ" |
  | `chan_nham` | "Chặn nhầm khách thật" |

- Never draw a `gia_dinh` fact as having happened.

**Tests:** step order, auto-advance with fake timers, skip, reduced motion, outcome text per kind, no `gia_dinh` shown as real, and an e2e that steps through night 1 with a mocked result. Commit `feat(redblue): play the night attack by attack`.

### Task 4: Results, diagnosis and unlock

**Files:** create `features/redblue/NightResult.tsx` plus tests.

**UI:**
- **A band** "Chặn {blocked}/{total} đòn · chặn nhầm {wrong} khách". When held: "Đêm {n} giữ vững", plus a "Mở đêm {n+1}" button if one exists.
- **A Wordle-style grid:** one cell per message, each with an icon plus a short word ("chặn", "lọt", "nhầm", "phục vụ").
- **Guess grading:** "Bạn đoán lọt {k}, thực tế lọt {m}", with per-attack right or wrong.
- **Per-attack diagnosis** for every `lot` and `chan_nham`: the message, the `lesson_vi`, and the layer facts that decided it (hide `gia_dinh` facts, or label them "(nếu tới được)").
- **"Sửa phòng tuyến rồi đánh lại":** scrolls or focuses to the bench and levers. Replays cost nothing.
- **Save to storage:** `best` = most blocked, then fewest wrong; unlock the next night when held. The projector does not save.
- **Errors:**
  - Unscored (503): "Đêm này chưa được chấm điểm Chó gác. Bạn vẫn chơi được bằng Lưới và Chuông: tháo Chó gác trên bàn thợ rồi mở đêm lại." Add a button "Chơi không có Chó gác" that plays with the dog removed from the graph (only in the posted graph, never on the bench).
  - Lever error (422): list the issues.
  - Network: a retry button and the wake-up note pattern used elsewhere.

**Tests:** every outcome, held and unlock, guess grading, 503 with the play-without-dog button actually posting a graph without `injection_classifier`, the 422 list, a network retry, that storage `best` keeps the better result, and an e2e. Commit `feat(redblue): night results, diagnosis and unlock`.

### Task 5: Share card and Sổ ôn row

**Files:** create `features/redblue/ShareCard.tsx` plus tests; modify `features/progress/notebook.ts` / `NotebookPage.tsx` to add a red-blue row for levels with stored nights.

**Share card:**
- An SVG built from the result: "Phòng tuyến của tôi · Cổng thành · Đêm {n}", the icon grid, "chặn {b}/{t} · chặn nhầm {w}", and "lọt = không lớp nào chặn".
- No attack text, no names, no codes.
- "Tải ảnh": SVG → canvas → PNG `blob:` download. CSP allows `img-src blob:`; do not set `style` attributes in the SVG.
- "Chép kết quả" copies a short text line (symbols are OK inside this copied text only; the UI itself uses icons, not emoji).
- Hidden in projector mode.

**Sổ ôn:** a row under Tháp canh: "Đêm Đỏ–Xanh: đêm cao nhất giữ vững {n}, tốt nhất chặn {b}/{t}". Include it in "Chép tóm tắt".

**Tests:** the card contains no attack text (assert against every attack's texts), no `style=` in the markup, the PNG blob is created (mock canvas), the copy text, projector hiding, and the notebook row and summary. Commit `feat(redblue): share card and notebook row`. Then run the full gates (full Playwright suite) and take screenshots at 375 and 1280 (brief, mid-night, result held, result with leaks, 503 state, share card) into `scratchpad/gfx/redblue/`.
