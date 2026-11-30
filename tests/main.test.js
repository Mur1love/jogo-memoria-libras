import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeElement {
  constructor(tagName, ownerDocument, id = '') {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.id = id;
    this.className = '';
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.hidden = false;
    this.textContent = '';
  }

  set innerHTML(markup) {
    this._innerHTML = markup;
    this.children = [];
    if (this.id === 'app') this.ownerDocument.mountApp(this);
  }

  get innerHTML() { return this._innerHTML || ''; }
  setAttribute(name, value) { this[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(element) { this.children.push(element); return element; }
  focus() {}

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = element => selector.startsWith('.')
      ? element.className.split(/\s+/).includes(selector.slice(1))
      : element.id === selector.slice(1);
    const results = [];
    const visit = element => {
      for (const child of element.children) {
        if (matches(child)) results.push(child);
        visit(child);
      }
    };
    visit(this);
    return results;
  }
}

class FakeDocument {
  constructor() {
    this.elements = new Map();
    this.documentElement = new FakeElement('html', this);
    this.elements.set('app', new FakeElement('div', this, 'app'));
  }

  addEventListener(name, callback) { this.listeners = { ...(this.listeners || {}), [name]: callback }; }
  createElement(tagName) { return new FakeElement(tagName, this); }
  getElementById(id) { return this.elements.get(id) || null; }

  mountApp(app) {
    const create = (tagName, id, className = '') => {
      const element = new FakeElement(tagName, this, id);
      element.className = className;
      this.elements.set(id, element);
      app.appendChild(element);
      return element;
    };
    create('div', 'screen-container');
    create('div', 'hud-container');
    const boardContainer = create('main', '', 'board-container');
    const board = new FakeElement('div', this, 'board');
    board.className = 'board-grid';
    boardContainer.appendChild(board);
    this.elements.set('board', board);
    create('div', 'modal-root');
  }
}

function loadMain() {
  const document = new FakeDocument();
  const timers = new Map();
  let nextTimerId = 0;
  let modeOptions;
  let themeOptions;
  let levelOptions;
  let hudOptions;
  let victoryModalCount = 0;
  const deckBuildCalls = [];
  const gameSessionOptions = [];
  const levelProgressCalls = [];
  const storedSettings = { revealDelay: 2500, conceptTheme: 'computacao' };
  const deck = Array.from({ length: 8 }, (_, index) => ({
    cardId: `card-${index}`,
    conceitoId: `concept-${Math.floor(index / 2)}`,
    tipoFace: index % 2 ? 'imagem' : 'sinal',
    conceito: { id: `concept-${Math.floor(index / 2)}`, palavra: `CONCEITO ${index}` }
  }));

  const window = {
    innerWidth: 1200,
    DVC_STORE: {
      getSettings: () => ({ ...storedSettings }),
      saveSettings: settings => Object.assign(storedSettings, settings),
      getProgress: () => ({ discovered: [], mastered: [] }),
      getLevelProgress: (theme, level) => {
        levelProgressCalls.push([theme, level]);
        return { bestStars: 0, history: [] };
      }
    },
    DVC_TEMAS: [
      { id: 'computacao', nome: 'Computação' },
      { id: 'escola', nome: 'Escola' }
    ],
    DVC_CONCEITOS: [
      ...Array.from({ length: 4 }, (_, index) => ({ id: `computer-${index}`, tema: 'computacao' })),
      ...Array.from({ length: 4 }, (_, index) => ({ id: `school-${index}`, tema: 'escola' }))
    ],
    DVC_RNG: { create: () => ({ shuffle: items => items.slice() }) },
    DVC_DECK: {
      CONFIG_NIVEIS: { 1: { nome: 'Conhecer' }, 3: { nome: 'Produzir' } },
      buildLevel: (...args) => { deckBuildCalls.push(args); return deck; }
    },
    DVC_GAME: {
      createSession: options => {
        gameSessionOptions.push(options);
        return {
          getState: () => ({ status: 'idle' }),
          flipCard: () => ({ status: 'finished', cards: deck.slice(0, 2), attempts: 4, stars: 3 })
        };
      }
    },
    DVC_CARD: {
      create: (cardData, onCardClick) => {
        const element = new FakeElement('button', document);
        element.className = 'card';
        element.cardData = cardData;
        element.onCardClick = onCardClick;
        return {
          element,
          setMatched() {},
          flip() {},
          setShake() {},
          setHint() {},
          replayVideo() {}
        };
      }
    },
    DVC_SCREENS: {
      getConceptsByTheme: (concepts, theme) => concepts.filter(concept => concept.tema === theme),
      showModeSelection: (container, options) => { modeOptions = options; },
      showModeSetup: () => {},
      showSettings: () => {},
      showThemeSelection: (container, options) => { themeOptions = options; },
      showLevelSelection: (container, options) => { levelOptions = options; },
      createHUD: (container, options) => {
        hudOptions = options;
        return { updateStats() {}, setFeedback() {}, setHintDisabled() {} };
      },
      showVictoryModal: () => { victoryModalCount++; }
    }
  };

  const sandbox = {
    document,
    window,
    setTimeout(callback, delay) {
      const id = ++nextTimerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), sandbox);
  document.listeners.DOMContentLoaded();

  return {
    beginGame(theme = 'computacao', level = 1) {
      modeOptions.onSelectMode('treino');
      themeOptions.onSelect(theme);
      themeOptions.onContinue(theme);
      levelOptions.getLevelProgress(level);
      levelOptions.onSelect(level);
      levelOptions.onStart(level);
    },
    finishGame() {
      const board = document.getElementById('board');
      board.children[0].onCardClick(board.children[0].cardData);
    },
    leaveGame() { hudOptions.onChangeTheme(); },
    runPendingTimers() {
      for (const [id, timer] of Array.from(timers)) {
        timers.delete(id);
        timer.callback();
      }
    },
    get victoryModalCount() { return victoryModalCount; },
    get deckBuildCalls() { return deckBuildCalls; },
    get gameSessionOptions() { return gameSessionOptions; },
    get levelProgressCalls() { return levelProgressCalls; }
  };
}

test('não mostra vitória antiga depois que a pessoa navega para outro tema', () => {
  const app = loadMain();

  app.beginGame();
  app.finishGame();
  app.leaveGame();
  app.runPendingTimers();

  assert.strictEqual(app.victoryModalCount, 0);
});

test('Treino mantém tema e nível selecionados no deck, na sessão e no progresso do nível', () => {
  const app = loadMain();

  app.beginGame('escola', 3);

  assert.equal(app.deckBuildCalls.at(-1)[0], 3);
  assert.equal(app.deckBuildCalls.at(-1)[3], 'escola');
  assert.equal(app.gameSessionOptions.at(-1).theme, 'escola');
  assert.equal(app.gameSessionOptions.at(-1).level, 3);
  assert.ok(app.levelProgressCalls.some(([theme, level]) => theme === 'escola' && level === 3));
});
