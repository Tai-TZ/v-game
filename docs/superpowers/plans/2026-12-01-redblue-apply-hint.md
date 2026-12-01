# Đêm Đỏ–Xanh: "Áp dụng cách chặn" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Learners can apply a "Cách chặn" hint to their bench or night levers in one tap, then replay the night. The PR also clears the low-cost minors left over from PR 3.

**Architecture:**
- The server already returns the structured change for each hint: `CachChan{layer, node, moi, phrase, chuan_hoa, threshold, amount_threshold}`.
- The frontend maps a hint to exactly one edit, of one of two kinds:
  - **Bench edit.** Uses the existing pure helpers in `features/workbench/bench.ts` (`setAttached`, `setPhrase`, `setParam`). WorkbenchPage applies it through its own `edit()`, so saving, first-touch tips and the reset of stale requests all behave as for a hand edit.
  - **Lever edit.** The extra phrase and `chuan_hoa` are held by NightBlock.

**Tech Stack:** React 19, valibot, vitest, Testing Library, Playwright. Backend pytest for the cleanup items.

**Spec:** `docs/superpowers/specs/2026-11-29-dem-do-xanh-design.md` §4.8 (the hint after 2 failed replays). This PR follows from the owner's pick of "A" on 2026-12-01.

## Global Constraints
- **Bundle:** nothing may land in the `/play` chunk. It is at 299,660 B of a 300 kB budget, so `features/campus`, `lastNight.ts` and `npcs.ts` stay untouched apart from tests. The workbench chunk must stay ≤ 120 kB gzip (it is 113.8 now).
- **CSP:** no inline `style`.
- **Lint:** no `new RegExp(template)`.
- **Brand:** the theme id never appears in frontend/app or backend/src.
- **Projector:** nothing is applied, no hint is shown, and nothing is written.
- **Copy:** Vietnamese, verb-first buttons, no em dashes. The UI never claims more than the data says.
- **Accessibility:** keyboard and touch work everywhere, and the page is axe-clean.
- **Mutation testing:** every new test must fail when the code it covers is broken.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **A hint whose change the bench can't hold.** Examples: a level where the slot is locked or not allowed, a value outside the domain, or an older server that sends no structured fields. In each case no button appears, or a clear note shows, and the bench is never left half-applied.
2. **Applying while a play is in flight.** The edit makes the setup stale, so the existing stale logic must run, and the in-flight play must not land as current.
3. **Applying the same hint twice, or two hints in a row.** The second must be a no-op or a valid second edit, never a toggle-off. `setPhrase(…, true)` is idempotent, so keep it that way.
4. **An extra phrase that would exceed `PHRASE_CAP` (30).** The apply must refuse with the existing cap copy and change nothing.
5. **Focus after applying.** Focus moves to the night's "Mở đêm" button and a status line says what changed. It does not jump into the bench.

---

### Task 1: Apply a hint, and the leftover minors

**Files:**
- Create `frontend/app/features/redblue/applyHint.ts` with tests.
- Modify:
  - `frontend/app/features/redblue/{types.ts,NightResult.tsx,NightBlock.tsx,NightPlayback.tsx,copy.ts}`
  - `frontend/app/features/workbench/WorkbenchPage.tsx`, the NightBlock mount at ~:1042
  - the e2e spec `frontend/e2e/redblue-results.spec.ts`
- Backend cleanup:
  - `backend/src/vgame/engine/red_blue.py` (`_guard_forms` cache)
  - `backend/tests/engine/test_red_blue_play.py`

**Interfaces:**
- `types.ts`: extend the CachChan schema with optional `node`, `moi`, `phrase`, `chuan_hoa`, `threshold` and `amount_threshold`. Every one of them stays optional, so an older response still parses.
- `applyHint.ts`:

  ```ts
  type HintEdit =
    | { kind: "bench"; apply: (env: Env, bench: Bench) => Bench | null }   // null = cannot apply on this bench
    | { kind: "levers"; levers: NightLevers }                            // the night's levers after the change
    | { kind: "both"; apply: (env: Env, bench: Bench) => Bench | null; levers: NightLevers };
  export function hintEdit(hint: CachChan, tray: readonly string[], levers: NightLevers): HintEdit | null;
  ```

  `null` means the hint lacks the structured fields, or is a kind the page cannot apply.

  How each layer maps to an edit:
  - **luoi:**
    - `moi` adds the net with `setAttached(…, "pattern_guard", true)`.
    - A phrase on the W1 `tray` goes through `setPhrase(…, true)`. Any other phrase is added to `levers.extra`, refused if that would pass `PHRASE_CAP`.
    - `chuan_hoa` higher than `levers.chuan_hoa` sets `levers.chuan_hoa`.
    - A change that touches both the bench and the levers is `kind: "both"`.
  - **cho:** `moi` attaches the dog. `threshold` is set through `setParam(env, bench, "injection_classifier", "threshold", value)`. Read `bench.ts` `domain()` for the real param name and step; if the value falls outside the domain, return null.
  - **chuong:** attach the bell if `moi`. Set the policy to the server's `hoi_neu_vuot` and the amount to `amount_threshold`. Read the real param names in the W1 level blocks and `bench.ts`.
- `NightBlock` gets a new prop `onApplyBench?: (apply: (bench: Bench) => Bench | null) => boolean`. WorkbenchPage passes a function that computes the next bench and, if it is not null, calls `edit(next)` and returns true. NightBlock applies the levers edits itself, using its existing lever setter and `saveLevers`.
- `NightResult`: each hint entry that has an edit gets the button "Áp dụng". When pressed:
  1. Apply the edit. With `both`, apply the bench part first and then the levers, and if the bench part returns null apply neither.
  2. Show the status line "Đã áp dụng: {detail}. Bấm Mở đêm để thử lại." in a polite live region.
  3. Move focus to the "Mở đêm" button.

  Never show the button on the projector.

**Leftover minors, in this same task:**
- Write in the storage.ts doc comment that blocked storage means `fails` never counts, so the hint never shows.
- Pin the `NIGHT_KEY` duplicate in `lastNight.test.tsx` with keys "99" and "100". This is test-only and does not touch the `/play` source.
- Use the existing `tallyKind` (or one shared customer-label helper) in `NightResult.tsx:~23` and `NightRun.tsx:~168` instead of the repeated ternary.
- Backend:
  - In `test_red_blue_play.py`, give the test that reads `copy.ts` an assert message naming the label it expected.
  - Cross-check `detail` against the structured fields in the hint loop: the level label, `vi_number(threshold, 2)`, and the money format for `amount_threshold`.
  - Cache `_guard_forms` per (text, rank) with `functools.lru_cache`, since the night texts are fixed content, and check that the outputs don't change.

- [ ] **Step 1: write the failing tests.**
  - `applyHint.test.ts` covers each layer × `moi`/not, tray and extra phrases, the cap refusal, idempotence, a missing field giving null, and an out-of-domain value giving null.
  - `NightResult.test.tsx` covers that the button appears only with an edit, the status line and focus, and that the projector shows no button.
  - `WorkbenchPage.night.test.tsx` covers that a bench edit goes through `edit()`: it is saved, and the night shows as stale.
  - `NightBlock.test.tsx` covers that a levers edit is saved and that a play in flight becomes stale.
- [ ] **Step 2: run the tests** and see them fail.
- [ ] **Step 3: implement.**
- [ ] **Step 4: e2e.** Fail twice, then press "Áp dụng" on a hint, then "Mở đêm", and check that the attack is no longer `lot`. Use route interception with a fixture where applying the hint changes the posted body, and assert the body contains the change.
- [ ] **Step 5: mutation-check:**
  - skip the cap;
  - apply levers before the bench in `both`;
  - toggle the phrase off on a second apply;
  - show the button on the projector;
  - leave out the `_guard_forms` cache key's `rank`.
- [ ] **Step 6: run the gates:**
  - `npm run check`
  - `npm run build` (report the sizes; `/play` must be unchanged)
  - `npx playwright test e2e/redblue*.spec.ts`
  - backend ruff, mypy and pytest
  - semgrep
  - the brand grep

  Then commit `feat(redblue): apply a way to stop it in one tap`.
