import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...values) { values.forEach(value => this.values.add(value)); }
  remove(...values) { values.forEach(value => this.values.delete(value)); }
  contains(value) { return this.values.has(value); }
}

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = {};
    this.classList = new FakeClassList();
    this.style = { setProperty() {}, removeProperty() {} };
    this._textContent = '';
    this.textContentWrites = 0;
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.id = '';
  }
  get textContent() { return this._textContent; }
  set textContent(value) { this._textContent = String(value); this.textContentWrites++; }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') this.id = String(value);
    if (name === 'class') String(value).split(/\s+/).forEach(v => v && this.classList.add(v));
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  replaceChildren(...children) { this.children = children; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  dispatchEvent(event) { (this.listeners[event.type] || []).forEach(handler => handler(event)); }
  click() { this.dispatchEvent({ type: 'click' }); }
  focus() { this.focused = true; }
  get innerHTML() { return this._innerHTML || ''; }
  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
    const tagPattern = /<([a-z]+)([^>]*)>/gi;
    let match;
    while ((match = tagPattern.exec(this._innerHTML)) !== null) {
      const child = new FakeElement(match[1]);
      const id = /id="([^"]*)"/.exec(match[2]);
      if (id) child.setAttribute('id', id[1]);
      const className = /class="([^"]*)"/.exec(match[2]);
      if (className) child.setAttribute('class', className[1]);
      this.appendChild(child);
    }
  }
  play() { return Promise.resolve(); }
  pause() {}
  all() { return [this, ...this.children.flatMap(child => child.all())]; }
  matches(selector) {
    const compound = selector.match(/^([a-z]+)?\[([^=]+)(?:="?([^\]"]+)"?)?\]$/i);
    if (compound) {
      return (!compound[1] || this.tagName.toLowerCase() === compound[1].toLowerCase()) &&
        this.getAttribute(compound[2]) !== null &&
        (compound[3] === undefined || this.getAttribute(compound[2]) === compound[3]);
    }
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    if (selector === '*') return true;
    if (selector === 'button' || selector === 'input' || selector === 'select' || selector === 'label') return this.tagName === selector.toUpperCase();
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  querySelector(selector) { return this.all().find(element => element !== this && element.matches(selector)) || null; }
  querySelectorAll(selector) { return this.all().filter(element => element !== this && element.matches(selector)); }
}

class FakeDocument {
  createElement(tagName) { return new FakeElement(tagName); }
}

function loadScreens() {
  const sandbox = { window: {}, document: new FakeDocument(), setTimeout, clearTimeout };
  vm.createContext(sandbox);
  ['js/core/timer.js', 'js/ui/video.js', 'js/ui/screens.js'].forEach(file => {
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
  });
  return sandbox.window.DVC_SCREENS;
}

function textOf(element) {
  return element.all().map(child => child.textContent || '').join(' ');
}

test('hud_shows_every_participant_score_and_marks_active_turn', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const hud = screens.createHUD(container, { mode: 'equipes', totalPairs: 4 });
  hud.updateModeState({
    activeIndex: 1,
    participants: [
      { id: 't1', name: 'Equipe A', score: 2, shape: 'circle', color: '#2563eb' },
      { id: 't2', name: 'Equipe B', score: 1, shape: 'square', color: '#dc2626' },
      { id: 't3', name: 'Equipe C', score: 0, shape: 'triangle', color: '#16a34a' }
    ],
    requireSignal: true,
    signalConfirmed: false
  });
  const status = container.querySelector('.hud-mode-state');
  const scoreboard = container.querySelector('.participant-scoreboard');
  assert.notEqual(scoreboard.parentNode, status);
  assert.match(textOf(scoreboard), /Equipe A.*Pontuação: 2/);
  assert.match(textOf(scoreboard), /Equipe B.*Pontuação: 1.*Sua vez/);
  assert.match(textOf(scoreboard), /Equipe C.*Pontuação: 0/);
  assert.match(status.textContent, /Vez de Equipe B.*Pontuação: 1/);
  assert.match(status.textContent, /sinal/i);
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.getAttribute('aria-live'), 'polite');
});

test('hud_announces_only_concise_status_changes', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const hud = screens.createHUD(container, { mode: 'equipes', totalPairs: 4 });
  const initialState = {
    activeIndex: 1,
    participants: [
      { id: 'a', name: 'Equipe A', score: 2 },
      { id: 'b', name: 'Equipe B', score: 1 }
    ],
    requireSignal: true,
    hasSignaled: false
  };

  hud.updateModeState(initialState);
  const status = container.querySelector('.hud-mode-state');
  const scoreboard = container.querySelector('.participant-scoreboard');
  assert.equal(status.textContent, 'Vez de Equipe B. Pontuação: 1. Confirme o sinal antes de jogar.');
  assert.match(textOf(scoreboard), /Equipe A.*Pontuação: 2/);
  assert.match(textOf(scoreboard), /Equipe B.*Pontuação: 1/);

  const initialWrites = status.textContentWrites;
  hud.updateModeState(initialState);
  assert.equal(status.textContentWrites, initialWrites);

  hud.updateModeState({
    ...initialState,
    participants: [initialState.participants[0], { ...initialState.participants[1], score: 2 }]
  });
  assert.equal(status.textContent, 'Vez de Equipe B. Pontuação: 2. Confirme o sinal antes de jogar.');
  assert.equal(status.textContentWrites, initialWrites + 1);
});

test('participant_marker_combines_shape_and_color_across_screens', () => {
  const screens = loadScreens();
  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'duelo' });
  const setupMarkers = setup.querySelectorAll('.participant-marker');
  assert.equal(setupMarkers.length, 2);
  assert.ok(setupMarkers[0].classList.contains('shape-circulo'));
  assert.ok(setupMarkers[0].classList.contains('marker-color-blue'));
  assert.ok(setupMarkers[1].classList.contains('shape-quadrado'));
  assert.ok(setupMarkers[1].classList.contains('marker-color-red'));

  const hudContainer = new FakeElement();
  const hud = screens.createHUD(hudContainer, { mode: 'duelo' });
  hud.updateModeState({ activeIndex: 0, participants: [
    { id: 'p1', name: 'Ana', score: 2, shape: 'circle', color: '#2563eb' },
    { id: 'p2', name: 'Bia', score: 1, shape: 'triangle', color: '#dc2626' }
  ] });
  assert.equal(hudContainer.querySelectorAll('.participant-marker').length, 2);

  const result = new FakeElement();
  screens.showCompetitiveResultModal(result, {
    result: { scores: { p1: 2, p2: 1 }, winnerIds: ['p1'], isTie: false },
    participants: [
      { id: 'p1', name: 'Ana', shape: 'circle', color: '#2563eb' },
      { id: 'p2', name: 'Bia', shape: 'triangle', color: '#dc2626' }
    ]
  });
  assert.equal(result.querySelectorAll('.participant-marker').length, 2);
  assert.ok(result.querySelectorAll('.participant-marker')[1].classList.contains('shape-triangulo'));
  assert.ok(result.querySelectorAll('.participant-marker')[1].classList.contains('marker-color-red'));
});

test('participant_marker_tracks_multiple_shape_and_color_changes', () => {
  const screens = loadScreens();
  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'duelo' });
  const shape = setup.querySelector('select[data-participant-shape="0"]');
  const color = setup.querySelector('select[data-participant-color="0"]');

  shape.value = 'square';
  shape.dispatchEvent({ type: 'change' });
  color.value = '#16a34a';
  color.dispatchEvent({ type: 'change' });
  shape.value = 'triangle';
  shape.dispatchEvent({ type: 'change' });

  const markers = setup.querySelectorAll('.participant-marker');
  assert.equal(markers.length, 2);
  assert.ok(markers[0].classList.contains('shape-triangulo'));
  assert.ok(markers[0].classList.contains('marker-color-green'));
  assert.equal(markers[0].classList.contains('shape-quadrado'), false);
  assert.equal(markers[0].classList.contains('marker-color-blue'), false);
});

test('mode_screen_actions_have_visible_button_styles', () => {
  const screens = loadScreens();
  const selection = new FakeElement();
  screens.showModeSelection(selection);
  assert.ok(selection.classList.contains('menu-screen'));
  assert.ok(selection.querySelector('.selection-actions'));
  assert.ok(selection.querySelectorAll('button').every(button => button.classList.contains('btn-action')));

  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'equipes' });
  assert.ok(setup.querySelector('.selection-actions'));
  assert.ok(setup.querySelectorAll('button').every(button => button.classList.contains('btn-action')));

  const settings = new FakeElement();
  screens.showSettings(settings);
  assert.ok(settings.querySelector('.selection-actions'));
  assert.ok(settings.querySelectorAll('button').every(button => button.classList.contains('btn-action')));

  const result = new FakeElement();
  screens.showCompetitiveResultModal(result, { result: { scores: {}, winnerIds: [], isTie: true } });
  assert.ok(result.querySelector('.modal-actions'));
  assert.ok(result.querySelectorAll('button').every(button => button.classList.contains('btn-action')));
});

test('signal_action_uses_required_copy', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.createHUD(container, { mode: 'equipes' });
  assert.equal(container.querySelector('button[data-action="confirm-signal"]').textContent, 'Sinalizamos ✔');
});

test('mode_selection_offers_three_modes_and_settings', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const selected = [];
  let settingsOpened = false;
  screens.showModeSelection(container, {
    onSelectMode: mode => selected.push(mode),
    onOpenSettings: () => { settingsOpened = true; }
  });
  assert.match(textOf(container), /Treino/);
  assert.match(textOf(container), /Duelo/);
  assert.match(textOf(container), /Equipes/);
  assert.match(textOf(container), /Configurações/);
  const buttons = container.querySelectorAll('button');
  buttons.find(button => button.getAttribute('data-mode') === 'duelo').click();
  buttons.find(button => button.getAttribute('data-action') === 'settings').click();
  assert.deepEqual(selected, ['duelo']);
  assert.equal(settingsOpened, true);
});

test('mode_setup_and_settings_focus_their_first_useful_control', () => {
  const screens = loadScreens();
  const selection = new FakeElement();
  screens.showModeSelection(selection);
  assert.equal(selection.querySelector('button[data-mode="treino"]').focused, true);

  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'duelo' });
  assert.equal(setup.querySelector('input[data-participant-name="0"]').focused, true);

  const settings = new FakeElement();
  screens.showSettings(settings);
  assert.equal(settings.querySelector('input[data-projector-mode]').focused, true);
});

test('duel_setup_has_two_editable_participants', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  let config;
  screens.showModeSetup(container, { mode: 'duelo', onStart: value => { config = value; } });
  const inputs = container.querySelectorAll('input');
  assert.equal(inputs.filter(input => input.getAttribute('data-participant-name') !== null).length, 2);
  container.querySelector('button[data-action="start"]').click();
  assert.equal(config.participants.length, 2);
  assert.equal(Array.prototype.map.call(config.participants, participant => participant.name).join('|'), 'Jogador 1|Jogador 2');
  assert.equal(config.requireSignal, false);
});

test('teams_setup_defaults_to_two_with_signal_enabled', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  let config;
  screens.showModeSetup(container, { mode: 'equipes', onStart: value => { config = value; } });
  assert.equal(container.querySelectorAll('input[data-signal]').length, 1);
  assert.equal(container.querySelector('input[data-signal]').checked, true);
  container.querySelector('button[data-action="start"]').click();
  assert.equal(config.participants.length, 2);
  assert.equal(config.requireSignal, true);
});

test('participants_have_shape_and_color_choices', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showModeSetup(container, { mode: 'duelo' });
  assert.equal(container.querySelectorAll('select[data-participant-shape]').length, 2);
  assert.equal(container.querySelectorAll('select[data-participant-color]').length, 2);
});

test('team_count_stays_between_two_and_six', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showModeSetup(container, { mode: 'equipes' });
  const add = container.querySelector('button[data-action="add-participant"]');
  const remove = container.querySelector('button[data-action="remove-participant"]');
  for (let i = 0; i < 10; i++) add.click();
  assert.equal(container.querySelectorAll('input[data-participant-name]').length, 6);
  for (let i = 0; i < 10; i++) remove.click();
  assert.equal(container.querySelectorAll('input[data-participant-name]').length, 2);
});

test('team_resize_preserves_existing_values_and_defaults_only_new_rows', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showModeSetup(container, { mode: 'equipes' });
  const add = container.querySelector('button[data-action="add-participant"]');
  const remove = container.querySelector('button[data-action="remove-participant"]');
  let names = container.querySelectorAll('input[data-participant-name]');
  let shapes = container.querySelectorAll('select[data-participant-shape]');
  let colors = container.querySelectorAll('select[data-participant-color]');
  names[0].value = 'Equipe Aurora';
  names[1].value = 'Equipe Mar';
  shapes[0].value = 'triangle';
  shapes[1].value = 'circle';
  colors[0].value = '#9333ea';
  colors[1].value = '#0891b2';

  add.click();
  names = container.querySelectorAll('input[data-participant-name]');
  shapes = container.querySelectorAll('select[data-participant-shape]');
  colors = container.querySelectorAll('select[data-participant-color]');
  assert.deepEqual(names.map(input => input.value), ['Equipe Aurora', 'Equipe Mar', 'Equipe 3']);
  assert.deepEqual(shapes.map(select => select.value), ['triangle', 'circle', 'triangle']);
  assert.deepEqual(colors.map(select => select.value), ['#9333ea', '#0891b2', '#16a34a']);

  remove.click();
  names = container.querySelectorAll('input[data-participant-name]');
  shapes = container.querySelectorAll('select[data-participant-shape]');
  colors = container.querySelectorAll('select[data-participant-color]');
  assert.deepEqual(names.map(input => input.value), ['Equipe Aurora', 'Equipe Mar']);
  assert.deepEqual(shapes.map(select => select.value), ['triangle', 'circle']);
  assert.deepEqual(colors.map(select => select.value), ['#9333ea', '#0891b2']);
});

test('as configurações oferecem um slider de tempo de 0 a 1min 30 e persistem o valor', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const selectedLimits = [];
  screens.showSettings(container, {
    timeLimit: 0,
    onTimeLimitChange: seconds => selectedLimits.push(seconds)
  });

  const slider = container.querySelector('#time-limit-slider');
  assert.ok(slider, 'Precisa existir um slider de tempo');
  assert.equal(slider.getAttribute('min'), '0');
  assert.equal(slider.getAttribute('max'), '90');
  assert.equal(slider.getAttribute('step'), '5');
  assert.equal(slider.value, '0');
  assert.equal(container.querySelector('#time-limit-value').textContent, 'desligado');

  slider.value = '30';
  slider.dispatchEvent({ type: 'input' });
  assert.deepEqual(selectedLimits, [30]);
  assert.equal(container.querySelector('#time-limit-value').textContent, '30s');

  slider.value = '90';
  slider.dispatchEvent({ type: 'input' });
  assert.deepEqual(selectedLimits, [30, 90]);
  assert.equal(container.querySelector('#time-limit-value').textContent, '1min 30s');
});

test('o slider da tela de níveis mostra o tempo já salvo', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showLevelSelection(container, {
    theme: { id: 'computacao', nome: 'Computação' },
    concepts: [],
    levelConfigs: { 1: { nome: 'Conhecer', faces: ['sinal', 'imagem'] } },
    selectedLevel: 1,
    timeLimit: 45,
    onTimeLimitChange: () => {}
  });

  const slider = container.querySelector('#time-limit-slider');
  assert.equal(slider.value, '45');
  assert.equal(container.querySelector('#time-limit-value').textContent, '45s');
});

test('projector_setting_callback_updates_without_reload', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const values = [];
  screens.showSettings(container, { projectorMode: false, onProjectorChange: value => values.push(value) });
  const toggle = container.querySelector('input[data-projector-mode]');
  toggle.checked = true;
  toggle.dispatchEvent({ type: 'change' });
  assert.deepEqual(values, [true]);
  assert.equal(toggle.checked, true);
});

test('participant_names_render_as_text', () => {
  const screens = loadScreens();
  const setup = new FakeElement();
  const maliciousName = '<img src=x onerror=alert(1)>';
  let config;
  screens.showModeSetup(setup, { mode: 'duelo', onStart: value => { config = value; } });
  setup.querySelector('input[data-participant-name]').value = maliciousName;
  setup.querySelector('button[data-action="start"]').click();
  assert.equal(config.participants[0].name, maliciousName);

  const result = new FakeElement();
  screens.showCompetitiveResultModal(result, {
    result: { scores: { p1: 1 }, winnerIds: ['p1'], isTie: false },
    participants: [{ id: 'p1', name: maliciousName }]
  });
  assert.match(textOf(result), new RegExp(maliciousName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(result.querySelector('img'), null);
});

test('mode_setup_controls_have_keyboard_labels', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showModeSetup(container, { mode: 'duelo' });
  assert.ok(container.querySelectorAll('label').length >= 6);
  assert.ok(container.querySelectorAll('button').every(button => button.getAttribute('type') === 'button'));
});

test('hud_announces_current_turn_and_signal_action', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const hud = screens.createHUD(container, { mode: 'equipes', totalPairs: 4 });
  const state = { activeIndex: 1, participants: [{ name: 'Equipe A', score: 2 }, { name: 'Equipe B', score: 1 }], requireSignal: true, signalConfirmed: false };
  hud.updateModeState(state);
  const status = container.querySelector('.hud-mode-state');
  assert.ok(status);
  assert.match(status.textContent, /Equipe B/);
  assert.match(status.textContent, /sinal/i);
});

test('signal_action_is_hidden_when_rule_is_disabled', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const hud = screens.createHUD(container, {
    mode: 'equipes',
    modeState: { activeIndex: 0, participants: [{ name: 'Equipe A', score: 0 }], requireSignal: false }
  });
  const signal = container.querySelector('button[data-action="confirm-signal"]');
  assert.ok(signal);
  assert.equal(signal.hidden, true);
  hud.updateModeState({ activeIndex: 0, participants: [{ name: 'Equipe A', score: 0 }], requireSignal: true });
  assert.equal(signal.hidden, false);
  hud.updateModeState({ activeIndex: 0, participants: [{ name: 'Equipe A', score: 0 }], requireSignal: false });
  assert.equal(signal.hidden, true);
});

test('competitive_result_uses_display_name_for_winner', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showCompetitiveResultModal(container, {
    result: { scores: { p1: 4, p2: 1 }, winnerIds: ['p1'], isTie: false },
    participants: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bia' }]
  });
  assert.match(textOf(container), /Vencedor: Ana/);
  assert.doesNotMatch(textOf(container), /Vencedor: p1/);
});

test('result_modal_renders_names_as_text', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const name = '<img src=x onerror=alert(1)>';
  screens.showCompetitiveResultModal(container, {
    result: { scores: { p1: 2 }, winnerIds: ['p1'], isTie: false },
    participants: [{ id: 'p1', name }]
  });
  assert.match(textOf(container), new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(container.querySelector('img'), null);
});

test('competitive_result_shows_all_scores_and_tie', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showCompetitiveResultModal(container, {
    result: { scores: { p1: 3, p2: 3 }, participants: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bia' }], winnerIds: ['p1', 'p2'], isTie: true }
  });
  assert.match(textOf(container), /Ana/);
  assert.match(textOf(container), /Bia/);
  assert.match(textOf(container), /3/);
  assert.match(textOf(container), /empate|tie/i);
});

test('competitive_result_traps_tab_and_shift_tab_between_actions', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showCompetitiveResultModal(container, { result: { scores: {}, winnerIds: [], isTie: true } });
  const overlay = container.querySelector('.modal-overlay');
  const again = container.querySelector('button[data-action="play-again"]');
  const choose = container.querySelector('button[data-action="choose-mode"]');
  assert.equal(again.focused, true);

  let prevented = false;
  overlay.dispatchEvent({ type: 'keydown', key: 'Tab', target: choose, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(again.focused, true);

  prevented = false;
  overlay.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true, target: again, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(choose.focused, true);
});

test('competitive_result_actions_remove_overlay_before_navigation', () => {
  const screens = loadScreens();
  for (const action of ['play-again', 'choose-mode']) {
    const container = new FakeElement();
    let overlay;
    let navigated = false;
    screens.showCompetitiveResultModal(container, {
      result: { scores: {}, winnerIds: [], isTie: true },
      onPlayAgain: () => {
        assert.equal(container.children.includes(overlay), false);
        navigated = true;
      },
      onChooseMode: () => {
        assert.equal(container.children.includes(overlay), false);
        screens.showModeSelection(container);
        assert.equal(container.querySelector('button[data-mode="treino"]').focused, true);
        navigated = true;
      }
    });
    overlay = container.querySelector('.modal-overlay');
    container.querySelector(`button[data-action="${action}"]`).click();
    assert.equal(container.children.includes(overlay), false);
    assert.equal(navigated, true);
  }
});
