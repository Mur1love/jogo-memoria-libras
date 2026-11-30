# Modos Duelo e Equipes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add local Duelo and Equipes modes with turn/score handling, optional signal confirmation, accessible setup/results, and projector presentation while preserving Treino.

**Architecture:** Keep `DVC_GAME` responsible for card matching and add a small `DVC_MODES` state machine for competitive turns, scores, signal confirmation, and hint limits. `main.js` coordinates mode selection, existing game events, and screens; `DVC_SCREENS` renders mode/setup/settings/HUD/result views. Persist only projector preference through the existing store; keep participant names and competitive scores in memory.

**Tech Stack:** HTML5, CSS3, vanilla JavaScript ES2020 classic scripts, Node.js built-in test runner; no new dependencies or bundler.

**Spec:** `docs/superpowers/specs/2026-11-30-modos-duelo-equipes-design.md` (GitHub issue #4).

## Global Constraints

- Continue supporting direct `file://` execution with classic scripts and no external dependencies.
- The app uses mode IDs `treino`, `duelo`, and `equipes`; `DVC_MODES.createSession` is competitive-only (`duelo`/`equipes`), while Treino stays on the existing `DVC_GAME` path. Do not implement the timer from issue #2 in this work.
- Duelo has 2 participants; Equipes has 2–6 teams and signal confirmation enabled by default.
- A match awards one pair and retains the active participant; a mismatch advances to the next participant/team.
- Competitive modes allow at most 3 hints per game; Treino hints remain unlimited.
- In Equipes, with signal rule enabled, each accepted card flip requires a fresh “Sinalizamos ✔” confirmation.
- Preserve existing discovered-concept and star persistence; do not persist names, competitive scores, or winners.
- Projector mode is persisted in `dvc.v1.settings`; at 1920×1080 target at least 32px for turn/score/signal text, 24px for primary card text, and 56×56px for essential controls, with at least 1.25× enlargement.
- No audio, network traffic, punitive copy, or UI that selects/highlights/names a student automatically; maintain keyboard operation, visible focus, and ≥44×44px normal touch targets.

## Review Focus

1. **Signal-gated interaction during a mismatch:** a card click without confirmation must not dismiss the mismatch or flip a card; each accepted flip consumes its own confirmation. Pin in `tests/main_modes.test.js`.
2. **Participant/team count boundaries:** reject Duel counts other than 2 and team counts outside 2–6; the setup UI cannot add a seventh or remove below two. Pin in `tests/modes.test.js` and `tests/modes_ui.test.js`.
3. **Competitive ties and multiple tied teams:** report all highest-scoring participants as a tie, not an arbitrary winner. Pin in `tests/modes.test.js`.
4. **Editable names as untrusted text:** names such as `<img onerror=...>` must render as text, not executable markup. Pin in `tests/modes_ui.test.js`.
5. **Training regression:** mode selection must preserve the existing solo game, unlimited hints, and non-competitive completion; no signal gate or competitive score appears. Pin in `tests/main_modes.test.js`.

---

### Task 1: Competitive Mode State Machine

**Files:**
- Create: `js/core/modes.js`
- Create: `tests/modes.test.js`

**Interfaces:**
- Produces `window.DVC_MODES.createSession({ mode, participants, requireSignal })`, where `mode` is `duelo` or `equipes` and each participant is `{ id, name, shape, color }`.
- A session exposes `getState()`, `canFlip()`, `confirmSignal()`, `consumeSignal()`, `resolvePair(matched)`, `consumeHint()`, and `getResult()`. `resolvePair(matched)` returns `false` without changing score/turn until two accepted signal-gated flips have been consumed for that pair; otherwise it applies the result and returns `true`.
- `getState()` returns cloned participants with `score`, `activeIndex`, `mode`, `requireSignal`, `hasSignaled`, `hintsUsed`, and `hintsRemaining`.
- `getResult()` returns `{ scores, winnerIds, isTie }`; ties include every participant with the highest score.

- [x] **Step 1: Add failing state-machine tests** named `duel_match_keeps_turn_and_scores_pair`, `duel_mismatch_passes_turn`, `teams_rotate_in_order_after_mismatch`, `teams_match_keeps_turn`, `team_signal_is_required_and_consumed_per_flip`, `team_pair_resolution_requires_two_confirmed_flips`, `competitive_hints_stop_after_three`, `invalid_participant_counts_are_rejected`, and `result_reports_all_winners_on_tie`.
- [x] **Step 2: Run `node --test tests/modes.test.js`** and verify the new signal-resolution test fails because the state machine accepts a pair result with fewer than two consumed confirmations.
- [x] **Step 3: Implement `DVC_MODES.createSession(options)` in `js/core/modes.js`.** Validate exactly 2 Duel participants and 2–6 Equipes; default `requireSignal` to true for Equipes; track consumed confirmations for accepted flips and reject pair resolution until two are consumed when the rule is on; score the active participant on a match, rotate only on a mismatch, cap `consumeHint()` at 3, and compute all winners in `getResult()`.
- [x] **Step 4: Run `node --test tests/modes.test.js`** and verify all state, boundary, signal, hint, and tie tests pass; then run `node --test tests/*.test.js` and confirm no regressions.

### Task 2: Mode Selection, Setup, and Projector Preference

**Files:**
- Modify: `js/core/store.js`
- Create: `tests/store.test.js`
- Modify: `js/ui/screens.js`
- Create: `tests/modes_ui.test.js`

**Interfaces:**
- `DVC_STORE.getSettings()` includes `projectorMode: false` by default; `saveSettings({ projectorMode })` persists it while retaining existing and legacy settings.
- `DVC_SCREENS.showModeSelection(container, { onSelectMode(mode), onOpenSettings() })` renders Treino, Duelo, Equipes, and Configurações actions.
- `DVC_SCREENS.showModeSetup(container, { mode, projectorMode, onProjectorChange(enabled), onBack(), onStart(config) })` invokes `onStart({ mode, participants, requireSignal, projectorMode })`; each participant is `{ id, name, shape, color }`, and defaults use generic labels.
- `DVC_SCREENS.showSettings(container, { projectorMode, onProjectorChange(enabled), onBack() })` edits projector preference.
- Extend `DVC_SCREENS.createHUD(container, { mode, totalPairs, modeState, onConfirmSignal, ... })` to return `updateModeState(state)` while preserving `updateStats`, `setFeedback`, and `setHintDisabled`. The persistent turn/score region uses `role="status"` and `aria-live="polite"`.
- Add `DVC_SCREENS.showCompetitiveResultModal(container, { result, participants, onPlayAgain(), onChooseMode() })`; `result` is `DVC_MODES.getResult()` and `participants` is `DVC_MODES.getState().participants`, used to show display names for score rows and winner IDs. User names are inserted as text, not HTML.
- Setup controls use native buttons, inputs, selects, and labels so they work with Tab/Enter/Space; participant names are assigned via text/value APIs, never interpolated into HTML.

- [x] **Step 1: Add failing store tests** `projector_mode_defaults_to_false`, `projector_mode_persists`, and `projector_mode_save_preserves_legacy_settings`.
- [x] **Step 2: Add failing screen tests** `mode_selection_offers_three_modes_and_settings`, `duel_setup_has_two_editable_participants`, `teams_setup_defaults_to_two_with_signal_enabled`, `participants_have_shape_and_color_choices`, `team_count_stays_between_two_and_six`, `projector_setting_callback_updates_without_reload`, `participant_names_render_as_text`, `mode_setup_controls_have_keyboard_labels`, `hud_announces_current_turn_and_signal_action`, `signal_action_is_hidden_when_rule_is_disabled`, `competitive_result_uses_display_name_for_winner`, `result_modal_renders_names_as_text`, and `competitive_result_shows_all_scores_and_tie`.
- [x] **Step 3: Run `node --test tests/store.test.js tests/modes_ui.test.js`** and verify expected failures for missing preference and screens.
- [x] **Step 4: Add the default/persistence behavior to `js/core/store.js` and implement the listed screen/HUD/result functions in `js/ui/screens.js`.** Clamp team add/remove actions to 2–6; default labels to “Jogador 1/2” or “Equipe 1/2”; keep the Equipes signal checkbox checked unless explicitly turned off; provide shape and color controls for each participant; show the signal action only while the Equipes rule is enabled; resolve winner IDs through the supplied participant names.
- [x] **Step 5: Run `node --test tests/store.test.js tests/modes_ui.test.js`** and verify persistence, form constraints, accessible controls, callbacks, and safe text rendering pass; then run `node --test tests/*.test.js` and confirm no regressions.

### Task 3: Game Flow, Competitive HUD, and Results

**Files:**
- Modify: `js/main.js`
- Modify: `index.html`
- Modify: `tests/smoke.test.js`
- Create: `tests/main_modes.test.js`

**Interfaces:**
- `main.js` uses Task 1’s `DVC_MODES.createSession(...)` and Task 2’s screen callbacks; it passes `{ mode, participants, requireSignal }` into the competitive session.
- Consume `DVC_SCREENS.showModeSelection`, `showModeSetup`, `showSettings`, `createHUD`, and `showCompetitiveResultModal` from Task 2.
- Include `js/core/modes.js` in `index.html` after `game.js` and before `screens.js`/`main.js`; update the script-order smoke test accordingly.

- [ ] **Step 1: Add failing app-flow tests** `training_still_starts_and_keeps_unlimited_hints`, `duel_match_and_mismatch_update_visible_turn`, `team_flip_without_signal_has_no_game_side_effects`, `team_signal_is_required_again_for_second_card`, `competitive_hints_disable_after_three_uses`, `competitive_finish_shows_winner_or_tie`, and `projector_preference_applies_on_load_and_without_reload` using the existing VM/FakeElement style; add `modes_script_loads_after_game_before_screens` to `tests/smoke.test.js`.
- [ ] **Step 2: Run `node --test tests/main_modes.test.js tests/smoke.test.js`** and verify the new flow is absent and the script-order test fails for the missing mode script.
- [ ] **Step 3: Wire `main.js` to start at mode selection, route Training directly to the existing game, route Duelo/Equipes through setup, and create the competitive session before using the same card engine.** Retain existing discovery/star store calls and apply projector setting on initial load.
- [ ] **Step 4: Connect HUD callbacks and mode-state updates.** Check `canFlip()` before dismissing mismatches; consume signal only after an accepted flip; resolve score/turn once per match or mismatch; obtain a hint pair before consuming one of the three competitive hints; preserve unlimited Training hints.
- [ ] **Step 5: Show the existing Training victory modal for Treino and Task 2’s competitive result modal after all pairs for Duelo/Equipes; wire replay with the same setup and provide a return to mode selection.**
- [ ] **Step 6: Apply the stored projector setting at startup and update it immediately from both Configurações and Equipes setup.**
- [ ] **Step 7: Verify native keyboard actions operate mode selection, setup, signal confirmation, and card flipping using Enter/Space and the existing arrow navigation.**
- [ ] **Step 8: Run `node --test tests/main_modes.test.js tests/game.test.js`** and verify Training remains unchanged and competitive turn/signal/result/projector flows pass; then run `node --test tests/*.test.js` and confirm no regressions.

### Task 4: Projector Styling, Documentation, and Full Verification

**Files:**
- Modify: `css/components.css`
- Modify: `README.md`
- Create: `tests/projector.test.js`

**Interfaces:**
- The projector preference is reflected as `data-projector="true"` on the document root and styles only presentation, not game rules.
- Primary projector text/control sizing follows the measurable targets in the spec; essential board, turn, score, active signal control, and navigation remain visible.

- [ ] **Step 1: Add failing projector CSS checks** `projector_mode_enlarges_primary_ui`, `projector_mode_keeps_essential_controls_visible`, and `projector_icons_pair_shape_with_color`.
- [ ] **Step 2: Run `node --test tests/projector.test.js`** and verify the projector selectors/styles are missing.
- [ ] **Step 3: Implement projector styles in `css/components.css`.** Apply at least 1.25× presentation, 32px turn/score/signal text, 24px primary card text, and 56×56px essential controls at 1920×1080; hide only decorative/auxiliary content. Style participant icons with both a geometric shape and color.
- [ ] **Step 4: Update `README.md`** with the three mode flows, team signal rule, projector setting, and competitive hint limit.
- [ ] **Step 5: Run `node --test tests/*.test.js`** and verify all existing and new tests pass.
- [ ] **Step 6: Review `git diff --check` and the final diff** for whitespace errors, accidental changes, audio/network additions, and any training behavior regressions. If a browser/projector is available, manually verify keyboard-only play and 6 m legibility at 1080p; report this physical check separately from automated tests.

### Task 5: Final Review Corrections for Issue #4

**Files:**
- Modify: `js/ui/screens.js`
- Modify: `css/components.css`
- Modify: `js/main.js`
- Modify: `tests/modes_ui.test.js`
- Modify: `tests/main_modes.test.js`

**Interfaces:**
- Display every participant's name and pair score in the competitive HUD, with the active participant marked as “Sua vez”.
- Remove selection-only presentation classes from the shared `#app` container when the game shell is recreated, so selection styling does not persist into play.
- Render each participant's chosen geometric shape and color together in setup, HUD score rows, and competitive result rows. Keep names as text and map existing shape/color choices to safe presentation classes.
- Use the signal action copy “Sinalizamos ✔”. Ensure the buttons rendered by mode selection, setup, settings, and result screens receive visible action styling.
- A click during a signal-gated mismatch without a fresh confirmation must neither dismiss the mismatch nor flip another card.

- [x] **Step 1: Add failing UI and flow tests** `hud_shows_every_participant_score_and_marks_active_turn`, `participant_marker_combines_shape_and_color_across_screens`, `mode_screen_actions_have_visible_button_styles`, `signal_action_uses_required_copy`, `team_mismatch_click_without_signal_does_not_dismiss_or_flip`, and `starting_game_removes_selection_screen_style`.
- [x] **Step 2: Run `node --test tests/modes_ui.test.js tests/main_modes.test.js`** and verify the missing scoreboard, markers/styles/copy, and mismatch-click behavior fail for the expected reasons.
- [x] **Step 3: Implement the minimal screen, CSS, and shell cleanup** in `js/ui/screens.js`, `css/components.css`, and `js/main.js`; use text nodes for participant names and existing local shape/color choices.
- [x] **Step 4: Run the focused UI and flow tests** and verify every participant, visual marker, signal label, screen action style, and mismatch gate passes.
- [x] **Step 5: Run `node --test tests/*.test.js` and `git diff --check`**; verify Training and all previously reviewed behavior remain unchanged.
