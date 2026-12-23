# Phố nắng + Bản đồ tuyến Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give V-Game a warm Phố nắng look, with a tactile shape language and a display font, and redraw the workbench machine map in transit-map language.

**Architecture:**
- **PR 1** changes the theme packs, the semantic token layer, the shared button and chip helpers, a handful of priority screens, the town campus manifest and the hydrate fallback.
- **PR 2** changes only `MachineMap.tsx`.
- No new runtime dependency, draw call or shader.

**Tech Stack:** React 19, React Router 7, Tailwind v4 (`@theme` tokens), Vitest + jsdom + axe-core, Playwright, three.js via R3F (palette from manifest only).

**Spec:** `docs/superpowers/specs/2026-12-22-pho-nang-ui-design.md`

## Global Constraints

- **CSP is `style-src 'self'`.**
  - No `style` attribute in any rendered markup. SVG uses presentation attributes or classes.
  - Animation uses classes or the Web Animations API (`element.animate`).
- **Semantic tokens only** from `app/app.css`. A new colour becomes a named token, declared in **every** theme pack (`town`, `vinuni`) and in the `:root` fallback block.
- **Never:** purple-blue gradients, glassmorphism, emoji icons, `box-shadow`, gradient sky, idle loops, bloom or post-processing, drei, new animation libraries.
- **Bundle budgets** (`npm run build`, then `node scripts/check-bundle.mjs`):
  - `/play` ≤ 300 kB gzip;
  - workbench ≤ 120 kB (now about 117.8 kB);
  - each ops/simulation entry ≤ 60 kB.
- **Campus:** < 80 draw calls, `frameloop="demand"`. Colour changes go through `public/themes/town/manifest.json` only.
- **Fonts** are self-hosted woff2 in `public/themes/<id>/fonts/`, with the OFL text alongside. Ship only the latin, latin-ext and vietnamese subsets, one weight (800).
- **Contrast:** WCAG AA, text 4.5:1 and UI component edges 3:1.
- **Motion:** `prefers-reduced-motion` means no press sink and no token slide. `forced-colors` must stay legible.
- **Projector mode** `?chieu=1` keeps its behaviour (R1–R10).
- **Viewports:** check 375 px and 1280 px, with no horizontal page scroll. Axe must be clean.
- **Copy:** Vietnamese, sentence case, verb-first buttons, no em dash.
- **Brand names** (the campus theme id) never appear in `frontend/app` or `backend/src`. Tests read `public/themes/town` by path, never by the brand theme.
- **Before every push**, run these from `frontend/`:
  - `npm run check`;
  - `npm run build && node scripts/check-bundle.mjs`;
  - `semgrep scan --config p/default --error --metrics=off --exclude-rule python.lang.compatibility.python37.python37-compatibility-importlib2` from the repo root.

## Review Focus

1. **Vietnamese stacked diacritics in the display font.** "Ể, Ỗ, Ặ, Thư viện, Cổng thành" at `text-display-lg` must not clip or touch the line above. Task 2 sets the leading and asserts that `--text-display-lg--line-height` is ≥ 1.12.
2. **Muted text on the new cream surfaces** (`fg-muted` on `canvas`, `subtle` and `surface`). This is the most likely AA failure. Task 1's contrast test covers every pair.
3. **Theme pack parity.** A token declared in `town` but missing in `vinuni` silently falls back to nothing. Task 1's parity test pins it.
4. **The press sink causing layout shift**, or not respecting reduced motion. Task 3 asserts the class list carries `motion-reduce:active:translate-y-0` and changes no border width on `:active`.
5. **The transit token after a beat on a level with no tool branch,** and on a level where a column holds two searches. Task 7 tests both.

---

## PR 1: Phố nắng (branch `feat/ui-pho-nang`)

### Task 1: Tokens, Phố nắng values, contrast and parity tests

**Files:**
- Modify: `frontend/public/themes/town/theme.css` (the `:root[data-theme="town"]` block)
- Modify: `frontend/public/themes/vinuni/theme.css` (add the new tokens only)
- Modify: `frontend/app/app.css` (`@theme inline` mapping and the `:root` fallback block)
- Create: `frontend/app/features/theme/tokens.test.ts`

**Interfaces:**
- Produces three CSS custom properties with their Tailwind tokens:
  - `--vg-highlight` → `--color-highlight` (classes `bg-highlight`, `fill-highlight`);
  - `--vg-edge` → `--color-edge` (`border-edge`, `stroke-edge`);
  - `--vg-font-display` → `--font-display` (`font-display`).

  Task 1 declares `--vg-font-display` with a fallback stack. Task 2 adds the face.

- [ ] **Step 1: Write `tokens.test.ts`.**

  It parses each theme.css with a small regex over `--vg-[a-z-]+:\s*([^;]+);`. Build the regex from a literal, never from `new RegExp(template)` (semgrep).

  Tests:
  - `parity`: the set of `--vg-*` names in town equals the set in vinuni.
  - `contrast town` and `contrast vinuni`: for each pair below, `ratio(a, b) >= min`. Use the WCAG relative-luminance formula on hex values; resolve `var()` and `rgb(... / a)` by skipping non-hex values.

  | Foreground | Backgrounds | Minimum |
  |---|---|---|
  | text | canvas, surface, subtle | 4.5 |
  | text-muted | canvas, surface, subtle | 4.5 |
  | on-brand | brand, brand-strong | 4.5 |
  | brand | canvas, surface | 4.5 |
  | accent | canvas, surface | 4.5 |
  | text | highlight | 4.5 |
  | edge | canvas, surface | 3 |
  | border-strong | canvas, surface | 3 |
  | success, warning, danger | canvas, their own `-tint` | 4.5 |

- [ ] **Step 2: Run it and see it fail.**

  Run `npx vitest run app/features/theme/tokens.test.ts`. Expected: FAIL. `parity` passes today, but the contrast cases fail on the missing `highlight` and `edge`.

- [ ] **Step 3: Set the town values from the spec table.**

  | Token | Value |
  |---|---|
  | canvas | `#f6eedc` |
  | surface | `#fffaf0` |
  | subtle | `#efe4cc` |
  | text | `#2a2522` |
  | text-muted | `#5c4f45` |
  | border | `#e2d5b8` |
  | border-strong | `#8c7b66` |
  | ink | `#2a2522` |
  | ink-soft | `#3d3430` |
  | brand | `#1f6f6b` |
  | brand-strong | `#134845` |
  | brand-tint | `#d6ebe7` |
  | accent | `#b5482f` |
  | accent-tint | `#f8e1d6` |
  | highlight | `#e8b84a` |
  | edge | `#2a2522` |
  | scene-sky | `#cfe6e2` |
  | focus | `rgb(31 111 107 / 0.35)` |
  | on-ink-muted | a cream tint that passes 4.5:1 on `#2a2522` |

  - Leave success, warning and danger, but darken any value that fails on the new tints or canvas.
  - Nudge a hex only as far as needed to pass, and keep the hue.
  - Add these to vinuni: `--vg-highlight: #f2c14e`, and change it if it fails; `--vg-edge: #0b2a4d`; `--vg-font-display` equal to its `--vg-font`.
  - Add `--vg-highlight`, `--vg-edge` and `--vg-font-display` to the `:root` fallback block and the `@theme inline` mapping in `app.css`.

- [ ] **Step 4: Run it and see it pass.**

  Run the same command; expected PASS. Prove it bites: set town `--vg-text-muted` to `#9a8f85`, re-run and see FAIL, then revert.

- [ ] **Step 5: Commit.** Message: `feat(theme): Phố nắng tokens for town, highlight/edge/display tokens, contrast + parity tests`

### Task 2: Display font

**Files:**
- Create: `frontend/public/themes/town/fonts/bricolage-grotesque-{latin,latin-ext,vietnamese}-800-normal.woff2`
- Create: `frontend/public/themes/town/fonts/OFL-bricolage.txt`
- Modify: `frontend/public/themes/town/theme.css` (three `@font-face`, `--vg-font-display`)
- Modify: `frontend/public/themes/town/manifest.json` (`fonts.preload`: add the latin and vietnamese 800 files)
- Modify: `frontend/app/app.css` (display leading if needed)
- Modify, to put `font-display` on the h1/h2:
  - `frontend/app/features/landing/Hero.tsx`
  - `frontend/app/features/landing/SectionHeading.tsx`
  - `frontend/app/features/landing/CallToAction.tsx`
  - `frontend/app/features/zones/ZonePage.tsx` (zone h1 only, lines 41 and 100)
  - `frontend/app/features/workbench/Brief.tsx`
  - `frontend/app/features/ops/OpsLevelPage.tsx`
  - `frontend/app/features/ops/control/ControlRoomPage.tsx`
  - `frontend/app/features/library-intake/IntakePage.tsx`
- Test: extend `frontend/app/features/theme/tokens.test.ts`

**Interfaces:**
- Consumes: `--vg-font-display` and `font-display` from Task 1.

- [ ] **Step 1: Write the font tests.**

  Add test `display font`:
  - The town theme.css declares `font-family: "Bricolage Grotesque"` in three `@font-face` blocks, with weight 800 and `font-display: swap`.
  - One block's `unicode-range` contains `U+1EA0-1EF9`.
  - Every `url("fonts/…")` in town theme.css names a file that exists on disk (`fs.existsSync`).
  - `--vg-font-display` in town starts with `"Bricolage Grotesque"`.

  Add test `display leading`: in `app.css`, `--text-display-lg--line-height` ≥ 1.12 and `--text-display--line-height` ≥ 1.18.

- [ ] **Step 2: Run it and see it fail.** Run `npx vitest run app/features/theme/tokens.test.ts`; expected FAIL on `display font`.

- [ ] **Step 3: Get the files.**
  1. Run `npm pack @fontsource/bricolage-grotesque@5.3.2` into a scratch directory outside the repo.
  2. Extract it, and copy the three `*-800-normal.woff2` files plus `LICENSE` (as `OFL-bricolage.txt`) into `public/themes/town/fonts/`.
  3. Do not add a dependency to `package.json`.

  Then:
  - Write the three `@font-face` blocks, with unicode ranges copied from the Be Vietnam Pro blocks in the same file.
  - Set `--vg-font-display: "Bricolage Grotesque", var(--vg-font);`.
  - Add `font-display` to the listed headings, keeping their other classes. Where a heading has `tracking-tight`, keep it.

- [ ] **Step 4: Run it and see it pass.** Run the test, then `npm run check`. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `feat(theme): Bricolage Grotesque 800 as the town display face on page and level titles`

### Task 3: Shape language: buttons, chips, cards, HUD labels

**Files:**
- Modify: `frontend/app/components/ui/button.ts`
- Modify: `frontend/app/components/ui/chip.ts`
- Modify: `frontend/app/components/ui/button.test.ts`
- Modify: `frontend/app/app.css` (`@utility vg-card`)
- Modify: `frontend/app/features/campus/scene/WorldLabels.tsx` (the `LABEL` and `BADGE` constants)
- Modify, to apply `vg-card` (outer box only):
  - `frontend/app/features/zones/ZoneCard.tsx`
  - `frontend/app/features/landing/ZonesSection.tsx`
  - `frontend/app/features/landing/LearningLoop.tsx`
  - `frontend/app/features/workbench/Results.tsx`

**Interfaces:**
- Produces `vg-card`: `border: 2px solid var(--color-edge); border-bottom-width: 4px; border-radius: var(--radius-md); background: var(--color-surface);`.
- `buttonClass(variant, extra)` keeps its signature.

- [ ] **Step 1: Write the class tests in `button.test.ts`.**
  - `primary` contains `border-2`, `border-b-4`, `border-brand-strong`, `bg-brand` and `rounded-md`.
  - `secondary` contains `border-2`, `border-b-4`, `border-edge` and `bg-surface`.
  - Both contain `active:translate-y-0.5` and `motion-reduce:active:translate-y-0`.
  - No variant contains `active:border` or `shadow` (no layout shift, no shadows).
  - `quiet` and `inline` contain no `border-b-4`.
  - `CHIP` contains `border-2` and `border-edge`.

- [ ] **Step 2: Run it and see it fail.** Run `npx vitest run app/components/ui/button.test.ts`; expected FAIL.

- [ ] **Step 3: Implement.**
  - In `base`: replace `rounded-sm` with `rounded-md`, add `transition-[color,background-color,border-color,translate] duration-150 active:translate-y-0.5 motion-reduce:active:translate-y-0`, and keep `min-h-11`.
  - `on-ink`: `border-2 border-on-ink/60 border-b-4`.
  - `CHIP`: `border-2 border-edge`, `rounded-md`, checked state `border-brand-strong`.
  - Add `@utility vg-card` in `app.css`.
  - World labels: `LABEL` and `BADGE` gain `border-2 border-edge bg-surface` and `rounded-md`, keeping their sizes and other classes.
  - Apply `vg-card` to the listed outer boxes, replacing their current `border border-line rounded-*` classes.
  - Disabled buttons keep `disabled:opacity-50` and also get `disabled:active:translate-y-0`.

- [ ] **Step 4: Run tests.**
  - `npm run check`. Expected: PASS. Update any snapshot or class assertion that pinned the old classes, and name each updated test in the commit body.
  - Prove it bites: remove `motion-reduce:active:translate-y-0`, re-run and see FAIL, then revert.

- [ ] **Step 5: Commit.** Message: `feat(ui): chunky edge buttons, chips, cards and HUD labels`

### Task 4: Town campus palette

**Files:**
- Modify: `frontend/public/themes/town/manifest.json` (`campus` colours only; keys and structure unchanged)
- Create: `frontend/app/features/campus/scene/townPalette.test.ts`

- [ ] **Step 1: Write `townPalette.test.ts`.**

  It reads `public/themes/town/manifest.json` by path and computes relative luminance `L`:
  - `L(path) / L(ground) >= 1.35`, so paths read against grass.
  - For each building in `buildings` plus `landmark`: `L(wall) / L(roof) >= 1.8`, so roofs read as roofs.
  - `L(foliage) < L(ground)`.
  - Every colour value matches `^#[0-9a-f]{6}$`.

- [ ] **Step 2: Run it and see it fail.** Run `npx vitest run app/features/campus/scene/townPalette.test.ts`. Expected: FAIL, since today the path and ground values are too close.

- [ ] **Step 3: Set the palette.**

  | Key | Value |
  |---|---|
  | ground | `#9cbf6e` |
  | path | `#f1e4c6` |
  | plaza | `#f4ead2` |
  | water | `#6fb8bd` |
  | foliage | `#4f8a3c` |
  | trunk | `#7a5a3a` |
  | player | `#1f6f6b` |
  | npc | `#b5482f` |
  | landmark | wall `#f3d98c`, trim `#d9a23a`, roof `#1f6f6b`, accent `#b5482f` |
  | library | wall `#f4dc95`, trim `#d6b25a`, roof `#b5482f` |
  | watchtower | wall `#efe6d2`, trim `#cdbb98`, roof `#1f6f6b` |
  | market | wall `#f2c66b`, trim `#d39a3c`, roof `#8a3220` |

  - Leave `lights`, `npcs` and `place` untouched.
  - If a value fails the test, adjust lightness only.

- [ ] **Step 4: Run tests and render.**
  - `npm run check`. Expected: PASS. `cast.test.ts` hardcodes its own looks, so it should be unaffected; if a scene test fails on a pinned hex, update it and name it in the commit body.
  - Then `npm run dev`, open `/play` at 1280 and 375, and screenshot day (and night, via the theme's day/night toggle "Cố định ban ngày" off at night hours).

- [ ] **Step 5: Commit.** Message: `feat(campus): Phố nắng palette for the town maquette`

### Task 5: Hydrate fallback with a static maquette

**Files:**
- Modify: `frontend/app/root.tsx` (`HydrateFallback`)
- Create: `frontend/app/components/LoadingMaquette.tsx`
- Create: `frontend/app/components/LoadingMaquette.test.tsx`

**Interfaces:**
- Produces `export function LoadingMaquette(): ReactElement`. It is an `aria-hidden="true"` SVG, `data-loading-maquette=""`, viewBox `0 0 240 180`.

- [ ] **Step 1: Write `LoadingMaquette.test.tsx`.**
  - Renders `HydrateFallback`.
  - The text "Đang tải V-Game…" is present inside an element with `role="status"`.
  - `[data-loading-maquette]` exists and has `aria-hidden="true"`.
  - No element in the output has a `style` attribute (`container.querySelectorAll("[style]").length === 0`).
  - The SVG contains at least 3 `polygon` elements whose class includes `fill-highlight`, `fill-accent` or `fill-brand`.

- [ ] **Step 2: Run it and see it fail.** Run `npx vitest run app/components/LoadingMaquette.test.tsx`; expected FAIL.

- [ ] **Step 3: Draw the maquette.**
  - The SVG is an isometric base diamond (`fill-subtle`, sides `fill-line-strong`) with two hip-roof houses: walls `fill-highlight`, roofs `fill-accent`, windows `fill-brand`.
  - Use classes only, no `fill` hex.
  - `HydrateFallback` becomes `grid min-h-dvh place-items-center bg-canvas`, holding a column with `LoadingMaquette` (w-40 h-auto) above `<p role="status" className="text-sm text-fg-muted">Đang tải V-Game…</p>`.
  - The maquette carries `motion-safe:animate-hover`, the existing loading-only loop.

- [ ] **Step 4: Run tests.** `npm run check && npm run build`. Then grep the prerendered HTML in `build/client` for `style=` and expect no new hits.

- [ ] **Step 5: Commit.** Message: `feat(ui): drawn maquette on the hydrate fallback`

### Task 9: Sunny hero art for town (added 2026-12-22 after the controller's visual check)

The landing hero of `town` is `public/themes/town/images/hero.svg` (1.7 kB): a dark night skyline in the old teal palette. This is the first thing a visitor sees, and it reads gloomy.

**Files:**
- Modify: `frontend/public/themes/town/images/hero.svg`
- Test: extend `frontend/app/features/theme/tokens.test.ts` (or a sibling `hero.test.ts` in the same folder)

- [ ] **Step 1: Write the test `town hero`.** It reads the SVG file and asserts:
  - it is ≤ 12 000 bytes;
  - it has no `<linearGradient`, `<radialGradient`, `<filter`, `<image`, `<script` or `style=`;
  - its viewBox is `0 0 1600 900`;
  - every `fill="#…"` value is in the allowed set: the town UI tokens from `public/themes/town/theme.css` plus the `campus` colours from `public/themes/town/manifest.json`, read at test time.
- [ ] **Step 2: Run it and see it fail.** It fails on the palette set, because the old teal fills are not in it.
- [ ] **Step 3: Redraw the SVG.** The scene is a sunny Phố nắng street maquette:
  - flat sky `scene-sky`;
  - a row of 5 to 7 shophouses with mustard and cream walls (`highlight`, campus `wall` values), tile-red and teal roofs, teal shutters (`brand`) and an `accent` awning or two;
  - a clock tower, kept as the landmark;
  - grass and path strips, and a couple of round trees.

  Keep the heavy detail in the right 60 % (x > 640), since the scrim darkens the left side on desktop and the bottom on mobile. The SVG stays flat, with no gradients or filters. Keep `role="presentation"`.
- [ ] **Step 4: Run tests and check the result.** Run `npm run check`, then view the image itself and attach a PNG render of the SVG to the report (render it with any local tool into the scratchpad).
- [ ] **Step 5: Commit.** `feat(theme): sunny Phố nắng hero art for town`

### Task 10: A readable town night (added 2026-12-22 after the controller's visual check)

At night, the town campus goes so dark that the Phố nắng walls read as olive and the scene looks gloomy. Production players often visit in the evening.

**Files:**
- Modify: `frontend/public/themes/town/manifest.json` (`campus.lights.night` only)
- Modify: `frontend/public/themes/town/theme.css` (`--vg-scene-night` and `--vg-scene-cloud-night` only, if needed)
- Test: extend `frontend/app/features/campus/scene/townPalette.test.ts`

**Interfaces:**
- Consumes the existing `palette(campus, preset)` in `app/features/campus/scene/palette.ts`. Read it for the baked top-face colour of a building wall.

- [ ] **Step 1: Write the test `town night stays readable`.** Using the module's own bake (the function `scene.test.ts` uses for "the top face brightest by day and darkest at night"), assert two things:
  - the baked library and market wall luminance at `night` is ≥ 0.38 × the same at `day`;
  - the order day > dusk > night still holds.
- [ ] **Step 2: Run it and see it fail.**
- [ ] **Step 3: Raise `lights.night`.** Change `hemisphere`, `ground` and `sun`/`sunIntensity` (a moonlit blue hour, cool but not murky) until the test passes. Keep `darkness` behaviour and window glow: the existing scene tests (night windows lit, dusk glow) must stay green. If `--vg-scene-night` (`#1f2b38`) looks too far from the lifted scene, move it one step lighter in the same hue.
- [ ] **Step 4: Run tests.** `npm run check`, then `npm run build && node scripts/check-bundle.mjs`.
- [ ] **Step 5: Commit.** `feat(campus): a readable blue-hour night for town`

### Task 6: Art bible §15, full gates, PR 1

**Files:**
- Modify: `docs/design/art-direction.md` (append §15)

- [ ] **Step 1: Write §15 "Phố nắng (2026-12-22)".**

  Write it in Vietnamese, with no em dash. Cover:
  - the town palette table (UI tokens and campus keys, as shipped);
  - the display font and where it applies;
  - shape language (edge, bottom 4 px, press sink, answering a press per §7, off under reduced motion);
  - `vg-card`;
  - the transit-map vocabulary for the machine map (line colours by payload, stations, the "chuyến" token that moves only when a beat is pressed);
  - a closing line: "Không mở lệnh cấm nào: trời phẳng, không idle, không hậu kỳ."

- [ ] **Step 2: Run all gates.**
  - `npm run check`;
  - `npm run build && node scripts/check-bundle.mjs` (all budgets PASS; record the numbers);
  - semgrep;
  - `npm run test:e2e -- --grep a11y` if the suite is tagged, else the full e2e.

- [ ] **Step 3: Check the viewports.** In the browser, check `/`, `/play`, one zone page and one level page at 375 and 1280. Look for horizontal scroll, diacritics clipping, and labels overflowing. Screenshot each.

- [ ] **Step 4: Commit, push and open the PR.**
  - Commit message: `docs(art): §15 Phố nắng`.
  - Open PR "Phố nắng: bảng màu, font tiêu đề, nút và thẻ có cạnh, sa bàn ấm". The body lists budgets and screenshots.
  - Merge when CI is green (owner preference).

## PR 2: Bản đồ tuyến (branch `feat/ui-ban-do-tuyen`, from `main` after PR 1 merges)

### Task 7: MachineMap in transit-map language

**Files:**
- Modify: `frontend/app/features/workbench/MachineMap.tsx`
- Modify: `frontend/app/features/workbench/MachineMap.test.tsx`

**Interfaces:**
- Consumes: the `edge`, `brand`, `accent` and `highlight` tokens.
- Existing exports keep their signatures: `columns`, `branch`, `beats`, `beatLine`, `MachineMap`.

- [ ] **Step 1: Write the tests in `MachineMap.test.tsx`.** Use the existing fixtures for a library level and a desk (Watchtower) level.
  - `belt is a line`: every belt segment carries `data-line="main"` and class `fill-brand`. Tool-branch segments carry `data-line="tool"` and `fill-accent`. A cut segment keeps the danger dashed class.
  - `stations`: the beat buttons render inside `[data-stations]` as `<button aria-pressed>`, each with a numbered circle `[data-station-dot]`. Pressing beat 3 sets `aria-pressed="true"` on it and only it.
  - `token starts at the door`: `[data-chuyen]` exists with `data-at="input"` before any beat is pressed.
  - `token follows the beat`: press the beat whose column is the model (`llm` or `action_llm`); `data-at` becomes that block type.
    - On a level whose column holds two searches, pressing the search beat sets `data-at="search"`.
    - Its SVG `transform` attribute changes between the two presses (compare the strings).
  - `token reduced motion`: with `matchMedia('(prefers-reduced-motion: reduce)')` mocked to match, pressing a beat calls no `Element.prototype.animate` (spy). With it not matching, it is called once per press.
  - `legend`: `[data-legend]` lists "câu hỏi và trả lời" and "ổ trống, bấm để gắn" on both levels, and "lệnh gọi tool" only on the desk level.
  - `no inline style`: `container.querySelectorAll("[style]").length === 0`.

- [ ] **Step 2: Run them and see them fail.** Run `npx vitest run app/features/workbench/MachineMap.test.tsx`; expected FAIL on the new cases.

- [ ] **Step 3: Implement.**
  - **Belt.** `BELT` goes from `0.25` to `0.42`. Main belt faces get `fill-brand`; the tool branch (`branch(env)`) gets `fill-accent`. Add `data-line`.
  - **Toys.** Toy outlines use `stroke-edge`.
  - **Stations.** `STEP_CHIP` buttons sit in a `data-stations` flex row with a 2 px `bg-edge` rule behind them. Each button starts with a `size-6 rounded-full border-2 border-edge` dot holding its number, filled `bg-brand text-on-brand` when pressed. The row scrolls inside its own `overflow-x-auto` box at narrow widths.
  - **Token.** A `<g data-chuyen data-at={beatId}>` holds a circle with r = 7 px in user units, `fill-surface stroke-edge stroke-[3]`, and an inner dot `fill-edge`.
    - Its position is `iso(...)` at the active beat's toy centre on the belt (reuse the toy's own `cx, cy`). When no beat is active, it sits at the input.
    - It is set through the SVG `transform="translate(x y)"` attribute.
    - On a beat change, when reduced motion is off, call `g.animate([{ transform: "translate(oldx px, oldy px)" }, { transform: "translate(newx px, newy px)" }], { duration: 250, easing: "cubic-bezier(0.05, 0.7, 0.1, 1)" })` from a layout effect keyed on the beat. When reduced motion is on, don't animate.
    - It does nothing while no beat changes (no idle).
  - **Legend.** `<ul data-legend>` under the SVG, in `text-sm text-fg-muted` with a swatch per line (`bg-brand`, `bg-accent`, a dashed `border-accent` ring). Copy, exactly:
    - "câu hỏi và trả lời";
    - "lệnh gọi tool" (desk levels only);
    - "ổ trống, bấm để gắn".
  - **Sockets.** Empty sockets keep their dashed shape and switch the dash colour to `stroke-accent`, with the "Gắn …" label unchanged.

- [ ] **Step 4: Run tests and gates.**
  - `npm run check`;
  - `npm run build && node scripts/check-bundle.mjs` (workbench ≤ 120 kB; record it);
  - axe via `toys.a11y.test.tsx` plus the MachineMap a11y if present.
  - Prove it bites: make `data-at` constant, re-run and see FAIL, then revert. Do the same for removing the reduced-motion guard.

- [ ] **Step 5: Commit.** Message: `feat(workbench): machine map as a transit map (lines, stations, chuyến, legend)`

### Task 8: Verify and ship PR 2

- [ ] **Step 1: Check the viewports.** In the browser, open `/play/watchtower/direct-injection` and one library level at 375 and 1280. Step through the beats, check that the token moves and stops, and confirm no page scroll. Screenshot.
- [ ] **Step 2: Run the gates.** semgrep, then e2e.
- [ ] **Step 3: Push and open the PR.** PR "Bản đồ tuyến cho sơ đồ máy", with the body listing the workbench budget and screenshots. Merge when green.
