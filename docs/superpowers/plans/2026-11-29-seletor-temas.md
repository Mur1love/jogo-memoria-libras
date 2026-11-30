# Seletor de Temas e Pacotes de Conceitos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add selectable Computação and Escola packages, filter the game and dictionary by the active package, and persist theme-scoped results without losing global concept progress.

**Architecture:** Keep the classic-script, no-build architecture. Extend the concept data and deck API with a theme filter, add theme/level selection screens in the existing screens module, and pass the active theme and level into the existing game/store layers. Missing School video files use the existing placeholder; unverified sources, licenses, and sign review remain explicitly marked as pending.

**Tech Stack:** HTML5, CSS3, vanilla JavaScript ES2020, Node.js built-in test runner.

**Spec:** GitHub issue #1: https://github.com/Mur1love/jogo-memoria-libras/issues/1; PRD sections 6.2–6.4 and 7.1–7.5.

## Global Constraints

- Keep the app runnable from `file://`, with classic scripts, no bundler, and no new dependencies.
- Existing Computação concepts retain their current `categoria` and gain `tema: "computacao"`.
- Escola concepts use unique IDs, retain the existing category field, and use original SVGs without text.
- Never invent Libras signs or claim unverified source/license/reviewer information; absent School videos must fall back safely.
- Keep discovered/mastered concept IDs global; scope stars and attempt history by theme and level.
- Preserve keyboard operation, visible focus outlines of at least 3px, and touch targets of at least 44×44px.

## Review Focus

- A theme with 4–5 concepts must use all available concepts; fewer than 4 must not produce a broken board — test the 4-concept minimum in `tests/deck.test.js` and prevent starting themes with fewer than 4.
- Legacy progress/settings must remain readable — test migration and theme persistence in `tests/store.test.js`.
- Switching theme must not mix card/dictionary entries or per-level results — test deck filtering and theme/level result isolation.
- Missing or empty video sources must not create a broken control or throw — test `DVC_VIDEO.create` in `tests/video.test.js`.
- Keyboard-only theme selection and announcement must remain accessible — test selector markup/handlers and focus/touch styles in `tests/themes.test.js`.

---

### Task 1: Theme Data, School Package, and Theme-Aware Deck

**Files:**
- Modify: `js/data/conceitos.js`
- Modify: `js/core/deck.js`
- Modify: `tests/conceitos.test.js`
- Modify: `tests/deck.test.js`
- Create: `assets/img/cadeira.svg`, `assets/img/mesa.svg`, `assets/img/livro.svg`, `assets/img/quadro.svg`, `assets/img/mochila.svg`, `assets/img/caneta.svg`

**Interfaces:**
- `DVC_TEMAS`: metadata for available themes `computacao` and `escola` (display name, color, geometric icon).
- `DVC_DECK.buildLevel(levelNumber, concepts, rng, theme)`: preserves existing three-argument calls; when `theme` is provided, selects only concepts whose `tema` matches. Returns no cards for fewer than 4 eligible concepts; for 4–5 uses every eligible concept.

- [ ] Add failing concept-schema tests for `tema` on every item, 8 Computação concepts, and the 6 named Escola concepts.
- [ ] Add failing deck tests proving theme isolation and 4-/5-concept fallback; verify fewer than 4 cannot make a playable deck.
- [ ] Run `node --test tests/conceitos.test.js tests/deck.test.js` and confirm failures are due to missing theme behavior.
- [ ] Add `tema: "computacao"` to existing concepts and add Escola records with IDs `cadeira`, `mesa`, `livro`, `quadro`, `mochila`, and `caneta`; mark source/license with `[VALIDAR]`, leave reviewer empty, and point video to the not-yet-provided `<id>.mp4` path.
- [ ] Add original high-contrast, no-text SVG illustrations and `DVC_TEMAS` metadata.
- [ ] Implement optional theme filtering and the 4-concept minimum in `buildLevel`.
- [ ] Run the focused tests and verify Computação remains 8 concepts and Escola has exactly 6.

### Task 2: Persisted Theme Settings and Theme/Level Progress

**Files:**
- Modify: `js/core/store.js`
- Modify: `js/core/game.js`
- Modify: `tests/game.test.js`
- Create: `tests/store.test.js`

**Interfaces:**
- `DVC_STORE.saveSettings({ conceptTheme })` / `getSettings()`: persist the selected concept package under `dvc.v1.settings` without changing the existing visual `theme` setting.
- `DVC_STORE.recordLevelResult(theme, level, attempts, stars)`: append an attempt result and retain best stars under the theme+level pair.
- `DVC_STORE.markMastered(conceptId)`: persist a global mastered concept ID; matching in level 3 or above calls it.
- `DVC_GAME.createSession({ deck, theme, level, ... })`: saves discovery/mastery globally and records the completed result for its theme and level.

- [ ] Add failing tests for selected-theme persistence, legacy `starsByLevel` compatibility, independent history/best stars across themes, global discovery/mastery, and mastery only on levels 3–5.
- [ ] Run `node --test tests/store.test.js tests/review_fixes.test.js tests/game.test.js` and confirm failures are expected.
- [ ] Extend progress normalization so existing stored values remain readable; expose theme-scoped stars and attempt history while preserving the legacy Computação stars alias.
- [ ] Update game sessions to carry theme/level and save completed results; retain fallback compatibility with stores lacking the new API.
- [ ] Run the focused tests and confirm localStorage-blocked fallback still works.

### Task 3: Accessible Theme/Level Selection and Dictionary Filtering

**Files:**
- Modify: `js/ui/screens.js`
- Modify: `js/main.js`
- Modify: `css/components.css`
- Modify: `tests/smoke.test.js`
- Create: `tests/themes.test.js`

**Interfaces:**
- `DVC_SCREENS.showThemeSelection(container, options)`: render available themes and concept counts; callbacks are `onSelect(themeId)` and `onContinue()`.
- `DVC_SCREENS.showLevelSelection(container, options)`: render supported pair levels and theme-scoped best stars/history; callbacks are `onSelect(level)` and `onStart()`.
- `DVC_SCREENS.createHUD` adds controls to return to themes or levels and identifies the active theme/level.
- `main.js` owns selected theme/level, persists theme changes immediately, passes the theme to `buildLevel`, and filters dictionary entries to that theme.

- [ ] Add failing checks for theme-before-level flow, counts and geometric icons with text labels, `aria-live="polite"`, keyboard handlers, focus/touch sizing, and dictionary theme filtering.
- [ ] Run `node --test tests/themes.test.js tests/smoke.test.js` and confirm the selector is missing.
- [ ] Implement the theme selection screen followed by the supported pair-level selection screen. Keep the unsupported trio level out of the playable choices.
- [ ] Add the theme-filtered dictionary view with discovered/mastered status and theme+level result summary.
- [ ] Add accessible theme/level buttons and HUD navigation; keep selection usable via Tab/Enter/Space/arrows without reload.
- [ ] Run focused tests; verify theme switches rebuild the board and do not clear store progress.

### Task 4: Empty-Video Fallback and End-to-End Verification

**Files:**
- Modify: `js/ui/video.js`
- Modify: `css/components.css`
- Modify: `README.md`
- Create: `tests/video.test.js`

**Interfaces:**
- `DVC_VIDEO.create({ videoSrc, palavra })`: an empty or failed source renders the existing placeholder and does not expose a non-functional replay control.

- [ ] Add a failing runtime test for empty video source fallback and failed-source fallback.
- [ ] Run `node --test tests/video.test.js` and confirm the empty source path is not handled safely.
- [ ] Implement immediate fallback for empty paths and disable/hide replay when no video can play.
- [ ] Document the new theme flow and the pending validation status for Escola media; do not add fabricated `.mp4` files or attribution.
- [ ] Run `node --test tests/*.test.js` and inspect the final diff for accidental changes.
- [ ] Manually verify via browser if available: keyboard-only theme selection, theme switching, Escola cards with empty School video assets, and unchanged Computação gameplay.
