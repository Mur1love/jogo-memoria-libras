import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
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
    this.dataset = {};
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.hidden = false;
    this.disabled = false;
    this._innerHTML = '';
  }
  set innerHTML(value) { this._innerHTML = value; this.children = []; }
  get innerHTML() { return this._innerHTML; }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') String(value).split(/\s+/).forEach(v => v && this.classList.add(v));
    if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value);
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  dispatchEvent(event) { (this.listeners[event.type] || []).forEach(listener => listener(event)); }
  click() { this.dispatchEvent({ type: 'click', preventDefault() {} }); }
  focus() { this.focused = true; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const found = [];
    const matches = node => {
      if (selector === '.card') return node.classList.contains('card');
      if (selector.startsWith('#')) return node.getAttribute('id') === selector.slice(1);
      if (selector.startsWith('[data-')) return node.getAttribute(selector.slice(1, -1)) !== null;
      return node.tagName.toLowerCase() === selector.toLowerCase();
    };
    const visit = node => {
      node.children.forEach(child => { if (matches(child)) found.push(child); visit(child); });
    };
    visit(this);
    return found;
  }
}

class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement('html');
    this.app = new FakeElement('div');
    this.hud = new FakeElement('div');
    this.board = new FakeElement('div');
    this.modal = new FakeElement('div');
  }
  getElementById(id) { return { app: this.app, 'hud-container': this.hud, board: this.board, 'modal-root': this.modal }[id] || null; }
  createElement(tagName) { return new FakeElement(tagName); }
  addEventListener(type, listener) { if (type === 'DOMContentLoaded') listener(); }
}

function createHarness(projectorMode = false) {
  const document = new FakeDocument();
  const timers = new Map();
  let nextTimerId = 0;
  const savedSettings = [];
  const hudCalls = [];
  const competitiveResults = [];
  const deckBuildCalls = [];
  const gameSessionOptions = [];
  const modeSessions = [];
  const progressResults = [];
  const levelProgressCalls = [];
  let selection;
  let setup;
  let themeSelection;
  let levelSelection;
  let settingsScreen;
  let modeAction;
  let hudRef;
  let currentSettings = { revealDelay: 2500, contrast: 'padrao', theme: 'escuro', projectorMode };
  const cards = [];
  const concepts = [
    { id: 'a', palavra: 'A', forma: 'circle', cor: '#111', imagem: 'a.svg', tema: 'computacao' },
    { id: 'b', palavra: 'B', forma: 'square', cor: '#222', imagem: 'b.svg', tema: 'computacao' },
    { id: 'c', palavra: 'C', forma: 'triangle', cor: '#333', imagem: 'c.svg', tema: 'computacao' },
    { id: 'd', palavra: 'D', forma: 'circle', cor: '#444', imagem: 'd.svg', tema: 'computacao' },
    { id: 'e', palavra: 'E', forma: 'circle', cor: '#555', imagem: 'e.svg', tema: 'escola' },
    { id: 'f', palavra: 'F', forma: 'square', cor: '#666', imagem: 'f.svg', tema: 'escola' },
    { id: 'g', palavra: 'G', forma: 'triangle', cor: '#777', imagem: 'g.svg', tema: 'escola' },
    { id: 'h', palavra: 'H', forma: 'circle', cor: '#888', imagem: 'h.svg', tema: 'escola' }
  ];
  const deck = [
    { cardId: 'a-sinal', conceitoId: 'a', tipoFace: 'sinal', conceito: concepts[0] },
    { cardId: 'a-imagem', conceitoId: 'a', tipoFace: 'imagem', conceito: concepts[0] },
    { cardId: 'b-sinal', conceitoId: 'b', tipoFace: 'sinal', conceito: concepts[1] },
    { cardId: 'b-imagem', conceitoId: 'b', tipoFace: 'imagem', conceito: concepts[1] },
    { cardId: 'c-sinal', conceitoId: 'c', tipoFace: 'sinal', conceito: concepts[2] },
    { cardId: 'c-imagem', conceitoId: 'c', tipoFace: 'imagem', conceito: concepts[2] },
    { cardId: 'd-sinal', conceitoId: 'd', tipoFace: 'sinal', conceito: concepts[3] },
    { cardId: 'd-imagem', conceitoId: 'd', tipoFace: 'imagem', conceito: concepts[3] }
  ];
  const store = {
    getSettings: () => ({ ...currentSettings }),
    saveSettings: value => {
      savedSettings.push(value);
      currentSettings = { ...currentSettings, ...value };
      return { ...currentSettings };
    },
    getProgress: () => ({ discovered: [], mastered: [] }),
    getLevelProgress: (theme, level) => {
      levelProgressCalls.push([theme, level]);
      return { bestStars: 0, history: [] };
    },
    markDiscovered: () => {},
    saveLevelStars: () => {},
    recordLevelResult: (...args) => progressResults.push(args)
  };
  const screens = {
    getConceptsByTheme: (items, theme) => items.filter(concept => concept.tema === theme),
    showModeSelection: (container, options) => {
      container.innerHTML = '';
      container.classList.add('selection-screen');
      modeAction = new FakeElement('button');
      modeAction.focus();
      selection = options;
    },
    showModeSetup: (container, options) => { container.innerHTML = ''; container.classList.add('selection-screen'); setup = options; },
    showThemeSelection: (container, options) => { container.innerHTML = ''; themeSelection = options; },
    showLevelSelection: (container, options) => { container.innerHTML = ''; levelSelection = options; },
    showSettings: (container, options) => { container.innerHTML = ''; container.classList.add('selection-screen'); settingsScreen = options; },
    createHUD: (_, options) => {
      const hud = {
        options,
        updates: [],
        feedback: [],
        hintDisabled: [],
        updateStats: (...args) => hud.updates.push(args),
        setFeedback: (...args) => hud.feedback.push(args),
        setHintDisabled: value => hud.hintDisabled.push(value),
        setHintsRemaining: count => hud.hintDisabled.push(count === 0),
        updateModeState: state => hudCalls.push(state)
      };
      hudRef = hud;
      return hud;
    },
    showVictoryModal: () => { throw new Error('Treino deve usar o modal existente, não o competitivo'); },
    showCompetitiveResultModal: (_, options) => competitiveResults.push(options)
  };
  let clock = 0;
  const sandbox = {
    window: {}, document,
    setTimeout: callback => { const id = ++nextTimerId; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
    innerWidth: 1024, Math, Array, Object, String, Date: { now: () => { clock += 500; return clock; } }
  };
  sandbox.window = {
    listeners: {},
    addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); },
    DVC_STORE: store,
    DVC_SCREENS: screens,
    DVC_TEMAS: [
      { id: 'computacao', nome: 'Computação' },
      { id: 'escola', nome: 'Escola' }
    ],
    DVC_CONCEITOS: concepts,
    DVC_RNG: { create: () => ({}) },
    DVC_DECK: {
      CONFIG_NIVEIS: { 1: { nome: 'Conhecer' }, 3: { nome: 'Produzir' } },
      buildLevel: (...args) => { deckBuildCalls.push(args); return deck; }
    },
    DVC_CARD: { create: (cardData, onClick) => {
      const element = new FakeElement('div');
      element.setAttribute('class', 'card');
      element.setAttribute('tabindex', '0');
      const component = {
        element,
        flip: value => value ? element.classList.add('is-flipped') : element.classList.remove('is-flipped'),
        setMatched: () => element.classList.add('is-matched'),
        setShake: () => {}, setHint: () => {}
      };
      cards.push({ cardData, component, onClick });
      return component;
    } }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/game.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('js/core/modes.js', 'utf8'), sandbox);
  const createGameSession = sandbox.window.DVC_GAME.createSession;
  sandbox.window.DVC_GAME.createSession = options => {
    gameSessionOptions.push(options);
    return createGameSession(options);
  };
  const createModeSession = sandbox.window.DVC_MODES.createSession;
  sandbox.window.DVC_MODES.createSession = options => {
    const session = createModeSession(options);
    const resolvePair = session.resolvePair;
    const resolutions = [];
    session.resolvePair = matched => { resolutions.push(matched); return resolvePair(matched); };
    modeSessions.push({ options, session, resolutions });
    return session;
  };
  vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), sandbox);
  return {
    document, selection, get selection() { return selection; }, get setup() { return setup; },
    get themeSelection() { return themeSelection; }, get levelSelection() { return levelSelection; },
    get settingsScreen() { return settingsScreen; }, get modeAction() { return modeAction; }, cards, deck, timers, hudCalls, competitiveResults, savedSettings,
    deckBuildCalls, gameSessionOptions, modeSessions, progressResults, levelProgressCalls,
    get timerCount() { return timers.size; },
    pendingTimerCallbacks() { return Array.from(timers.values()); },
    runNextTimer() { const [id, callback] = timers.entries().next().value; timers.delete(id); callback(); },
    flushTimers() { while (timers.size) this.runNextTimer(); }, start(mode, config = {}) {
      selection.onSelectMode(mode);
      if (mode !== 'treino') setup.onStart({ mode, participants: config.participants || [
        { id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bia' }
      ], requireSignal: config.requireSignal === undefined ? mode === 'equipes' : config.requireSignal, projectorMode: Boolean(config.projectorMode) });
      const theme = config.theme || 'computacao';
      const level = config.level || 1;
      themeSelection.onSelect(theme);
      themeSelection.onContinue(theme);
      levelSelection.onSelect(level);
      levelSelection.onStart(level);
    }, click(cardId) { const card = this.cards.find(item => item.cardData.cardId === cardId); card.onClick(card.cardData, card.component.element); },
    hint() { hudRef.options.onHint(); },
    confirmSignal() { hudRef.options.onConfirmSignal(); },
    get hud() { return hudRef; }
  };
}

function participants(names = ['Ana', 'Bia']) { return names.map((name, index) => ({ id: 'p' + (index + 1), name })); }

function completeAllPairs(app) {
  ['a', 'b', 'c', 'd'].forEach(concept => {
    app.click(concept + '-sinal');
    app.click(concept + '-imagem');
  });
}

test('starting_game_removes_selection_screen_style', () => {
  const app = createHarness();
  assert.equal(app.document.app.classList.contains('selection-screen'), true);
  app.start('duelo', { participants: participants() });
  assert.equal(app.document.app.classList.contains('selection-screen'), false);
});

test('starting_after_mode_setup_recreates_the_game_shell', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  assert.match(app.document.app.innerHTML, /id="board"/);
});

test('nested_theme_and_level_screens_clear_root_selection_framing', () => {
  const training = createHarness();
  training.selection.onSelectMode('treino');
  assert.equal(training.document.app.classList.contains('selection-screen'), false);
  training.themeSelection.onContinue('computacao');
  assert.equal(training.document.app.classList.contains('selection-screen'), false);

  const competitive = createHarness();
  competitive.selection.onSelectMode('equipes');
  assert.equal(competitive.document.app.classList.contains('selection-screen'), true);
  competitive.setup.onStart({ mode: 'equipes', participants: participants(), requireSignal: true });
  assert.equal(competitive.document.app.classList.contains('selection-screen'), false);
  competitive.themeSelection.onContinue('escola');
  assert.equal(competitive.document.app.classList.contains('selection-screen'), false);
});

test('training_still_starts_and_limits_hints_to_two', () => {
  const app = createHarness();
  app.start('treino');
  for (let i = 0; i < 4; i += 1) app.hint();
  assert.equal(app.cards.length, 8);
  // começa com 2 restantes, cai para 1 e esgota em 0: nada além disso
  assert.deepEqual(app.hud.hintDisabled, [false, false, true]);
  assert.equal(app.hud.options.mode, undefined);
});

test('duel_match_and_mismatch_update_visible_turn', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  app.click('a-sinal'); app.click('b-sinal');
  assert.equal(app.hudCalls.at(-1).activeIndex, 1);
  app.click('a-imagem'); app.click('a-sinal');
  assert.equal(app.hudCalls.at(-1).participants[1].score, 1);
  assert.equal(app.hudCalls.at(-1).activeIndex, 1);
});

test('team_flip_without_signal_has_no_game_side_effects', () => {
  const app = createHarness();
  app.start('equipes', { participants: participants() });
  app.click('a-sinal');
  assert.equal(app.cards[0].component.element.classList.contains('is-flipped'), false);
  assert.equal(app.hudCalls.length, 0);
});

test('team_signal_is_required_again_for_second_card', () => {
  const app = createHarness();
  app.start('equipes', { participants: participants() });
  app.confirmSignal();
  app.click('a-sinal');
  app.click('b-sinal');
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), false);
  app.confirmSignal();
  app.click('b-sinal');
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), true);
});

test('team_mismatch_click_without_signal_does_not_dismiss_or_flip', () => {
  const app = createHarness();
  app.start('equipes', { participants: participants() });
  app.confirmSignal();
  app.click('a-sinal');
  app.confirmSignal();
  app.click('b-sinal');
  app.click('a-imagem');
  assert.equal(app.cards[0].component.element.classList.contains('is-flipped'), true);
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), true);
  assert.equal(app.cards[1].component.element.classList.contains('is-flipped'), false);

  app.runNextTimer();
  assert.equal(app.cards[0].component.element.classList.contains('is-flipped'), false);
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), false);

  app.click('a-imagem');
  assert.equal(app.cards[1].component.element.classList.contains('is-flipped'), false);
  app.confirmSignal();
  app.click('a-imagem');
  assert.equal(app.cards[1].component.element.classList.contains('is-flipped'), true);
});

test('team_mismatch_timeout_dismisses_without_signal_and_next_flip_requires_signal', () => {
  const app = createHarness();
  app.start('equipes', { participants: participants() });
  app.confirmSignal();
  app.click('a-sinal');
  app.confirmSignal();
  app.click('b-sinal');
  assert.equal(app.cards[0].component.element.classList.contains('is-flipped'), true);
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), true);

  app.runNextTimer();
  assert.equal(app.cards[0].component.element.classList.contains('is-flipped'), false);
  assert.equal(app.cards[2].component.element.classList.contains('is-flipped'), false);

  app.click('a-imagem');
  assert.equal(app.cards[1].component.element.classList.contains('is-flipped'), false);
  app.confirmSignal();
  app.click('a-imagem');
  assert.equal(app.cards[1].component.element.classList.contains('is-flipped'), true);
});

test('competitive_hints_disable_after_two_uses', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  for (let i = 0; i < 4; i += 1) app.hint();
  assert.deepEqual(app.hud.hintDisabled, [false, false, true]);
});

test('competitive_finish_shows_winner_or_tie', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  completeAllPairs(app);
  app.flushTimers();
  assert.equal(app.competitiveResults.length, 1);
  assert.deepEqual(app.competitiveResults[0].result.winnerIds, ['p1']);
  assert.deepEqual(app.modeSessions[0].resolutions, [true, true, true, true]);
});

test('competitive_result_actions_focus_the_game_or_first_mode_action', () => {
  const replayApp = createHarness();
  replayApp.start('duelo', { participants: participants() });
  completeAllPairs(replayApp);
  replayApp.flushTimers();
  replayApp.competitiveResults[0].onPlayAgain();
  assert.equal(replayApp.document.board.querySelector('.card').focused, true);

  const modeApp = createHarness();
  modeApp.start('duelo', { participants: participants() });
  completeAllPairs(modeApp);
  modeApp.flushTimers();
  modeApp.competitiveResults[0].onChooseMode();
  assert.equal(modeApp.modeAction.focused, true);
});

test('competitive_setup_uses_theme_and_level_selectors_for_deck_session_and_progress', () => {
  const app = createHarness();
  app.selection.onSelectMode('duelo');
  app.setup.onStart({ mode: 'duelo', participants: participants(), requireSignal: false, projectorMode: false });

  assert.equal(app.deckBuildCalls.length, 0);
  app.themeSelection.onSelect('escola');
  app.themeSelection.onContinue('escola');
  assert.equal(app.levelSelection.theme.id, 'escola');
  app.levelSelection.getLevelProgress(3);
  app.levelSelection.onSelect(3);
  app.levelSelection.onStart(3);

  assert.equal(app.deckBuildCalls.at(-1)[0], 3);
  assert.equal(app.deckBuildCalls.at(-1)[3], 'escola');
  assert.equal(app.gameSessionOptions.at(-1).theme, 'escola');
  assert.equal(app.gameSessionOptions.at(-1).level, 3);
  assert.equal(app.modeSessions.at(-1).options.mode, 'duelo');
  assert.equal(app.modeSessions.at(-1).options.participants[0].name, 'Ana');
  assert.ok(app.levelProgressCalls.some(([theme, level]) => theme === 'escola' && level === 3));

  completeAllPairs(app);
  assert.equal(app.progressResults.at(-1)[0], 'escola');
  assert.equal(app.progressResults.at(-1)[1], 3);
});

test('restarting_clears_pending_hint_and_mismatch_timers', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  app.hint();
  app.click('a-sinal'); app.click('b-sinal');
  assert.equal(app.timerCount, 2);

  app.hud.options.onRestart();

  assert.equal(app.timerCount, 0);
});

test('stale_competitive_result_callback_cannot_show_after_navigation', () => {
  const app = createHarness();
  app.start('duelo', { participants: participants() });
  completeAllPairs(app);
  const staleResultCallback = app.pendingTimerCallbacks().at(-1);

  app.hud.options.onChangeTheme();
  staleResultCallback();

  assert.equal(app.competitiveResults.length, 0);
});

test('projector_preference_applies_on_load_and_without_reload', () => {
  const app = createHarness(true);
  assert.equal(app.document.documentElement.getAttribute('data-projector'), 'true');
  app.selection.onOpenSettings();
  app.settingsScreen.onProjectorChange(false);
  assert.equal(app.document.documentElement.getAttribute('data-projector'), 'false');
  assert.equal(app.savedSettings.at(-1).projectorMode, false);
  app.selection.onSelectMode('equipes');
  app.setup.onProjectorChange(true);
  assert.equal(app.document.documentElement.getAttribute('data-projector'), 'true');
});
