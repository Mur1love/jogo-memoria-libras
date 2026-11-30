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

function loadMain(options = {}) {
  const hudCalls = [];
  const expireCalls = [];
  const flipResults = (options.flipResults || ['finished']).slice();
  const document = new FakeDocument();
  const timers = new Map();
  const timerWindow = { window: {} };
  vm.createContext(timerWindow);
  vm.runInContext(fs.readFileSync('js/core/timer.js', 'utf8'), timerWindow);
  let nextTimerId = 0;
  let themeOptions;
  let hudOptions;
  let victoryModalCount = 0;
  let cards = options.cards || [];
  let status = 'idle';
  let flipCalls = 0;
  const modalOpens = [];
  const closedModals = [];
  const savedSettings = [];
  const deck = Array.from({ length: 8 }, (_, index) => ({
    cardId: `card-${index}`,
    conceitoId: `concept-${Math.floor(index / 2)}`,
    tipoFace: index % 2 ? 'imagem' : 'sinal',
    conceito: { id: `concept-${Math.floor(index / 2)}`, palavra: `CONCEITO ${index}` }
  }));

  const window = {
    innerWidth: 1200,
    location: { search: options.search || '' },
    DVC_STORE: {
      getSettings: () => ({ revealDelay: 2500, conceptTheme: 'computacao', timeLimit: options.timeLimit, playbackRate: options.playbackRate }),
      saveSettings: settings => { savedSettings.push(settings); return settings; },
      getProgress: () => ({ discovered: [], mastered: [] }),
      getLevelProgress: () => ({ bestStars: 0, history: [] })
    },
    DVC_TEMAS: [{ id: 'computacao', nome: 'Computação' }],
    DVC_CONCEITOS: [{ id: 'concept', tema: 'computacao' }],
    DVC_RNG: { create: () => ({ shuffle: items => items.slice() }) },
    DVC_DECK: {
      CONFIG_NIVEIS: { 1: { nome: 'Conhecer' } },
      buildLevel: () => deck
    },
    DVC_TIMER: timerWindow.window.DVC_TIMER,
    DVC_VIDEO_MODAL: {
      open: (container, modalOptions) => {
        const modal = {
          options: modalOptions,
          close: closeOptions => {
            closedModals.push({ silent: !!(closeOptions && closeOptions.silent) });
            if (!(closeOptions && closeOptions.silent)) modalOptions.onClose();
          }
        };
        modalOpens.push(modal);
        return modal;
      }
    },
    DVC_GAME: {
      createSession: () => ({
        getState: () => ({ status, attempts: 0, matchedPairs: 0, totalPairs: 4, cards }),
        expirePending: () => { expireCalls.push(true); return [deck[0]]; },
        flipCard: () => {
          flipCalls++;
          const status = flipResults.length > 1 ? flipResults.shift() : flipResults[0];
          return { status, card: deck[0], cards: deck.slice(0, 2), attempts: 4, stars: 3 };
        }
      })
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
      showThemeSelection: (container, options) => { themeOptions = options; },
      showLevelSelection: (container, options) => { themeOptions = null; options.onStart(1); },
      createHUD: (container, options) => {
        hudOptions = options;
        return {
          updateStats() {},
          setFeedback() {},
          showTimer: seconds => hudCalls.push(['show', seconds]),
          setTimerLevel: seconds => hudCalls.push(['level', seconds]),
          pauseTimer: () => hudCalls.push(['pause']),
          resumeTimer: () => hudCalls.push(['resume']),
          hideTimer: () => hudCalls.push(['hide'])
        };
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
    beginGame() {
      themeOptions.onContinue('computacao');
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
    setCards(list) { cards = list; },
    setStatus(value) { status = value; },
    openEntry(index, extra = {}) { return { data: deck[index], isFlipped: true, isMatched: false, ...extra }; },
    closeModal() { modalOpens[modalOpens.length - 1].close(); },
    modalOpens,
    closedModals,
    savedSettings,
    get flipCalls() { return flipCalls; },
    get boardCards() { return document.getElementById('board').children; },
    clickCard(index = 0) {
      const board = document.getElementById('board');
      board.children[index].onCardClick(board.children[index].cardData);
    },
    get timerDelays() { return Array.from(timers.values()).map(t => t.delay).sort((a, b) => a - b); },
    runTimerWithDelay(delay) {
      for (const [id, t] of Array.from(timers)) {
        if (t.delay === delay) { timers.delete(id); t.callback(); }
      }
    },
    hudCalls,
    expireCalls,
    get victoryModalCount() { return victoryModalCount; }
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

test('Treino: nenhum cronômetro, mesmo com o tempo ligado nas configurações', () => {
  const app = loadMain({ timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0);
  assert.deepEqual(app.hudCalls, []);
  assert.deepEqual(app.timerDelays, []);
});

test('Duelo com tempo desligado: nenhum cronômetro', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 0, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0);
  assert.deepEqual(app.hudCalls, []);
});

test('Duelo com tempo ligado: o tempo só começa ao virar a primeira carta', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame();
  assert.deepEqual(app.hudCalls, []);
  assert.deepEqual(app.timerDelays, []);
  app.clickCard(0);
  assert.deepEqual(app.hudCalls, [['show', 20]]);
  assert.ok(app.timerDelays.includes(20000));
});

test('Duelo: ao esgotar, desvira com "Quase!" e fica parado até a próxima primeira carta', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0);
  app.runTimerWithDelay(20000);
  assert.equal(app.expireCalls.length, 1);
  assert.deepEqual(app.hudCalls.at(-1), ['hide']);
  assert.deepEqual(app.timerDelays, []);
});

test('Duelo: virar outra primeira carta (terceira carta) reinicia a contagem', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 15, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0);
  app.clickCard(1);
  assert.equal(app.hudCalls.filter(c => c[0] === 'show').length, 2);
  assert.equal(app.timerDelays.filter(d => d === 15000).length, 1);
});

test('Duelo: acerto, "quase" e fim de jogo escondem o anel e cancelam a expiração', () => {
  for (const second of ['match', 'mismatch', 'finished']) {
    const app = loadMain({ search: '?modo=duelo', timeLimit: 15, flipResults: ['flipped', second] });
    app.beginGame();
    app.clickCard(0);
    app.clickCard(1);
    assert.deepEqual(app.hudCalls.at(-1), ['hide'], second);
    assert.deepEqual(app.timerDelays.filter(d => d === 15000), [], second);
    assert.equal(app.expireCalls.length, 0, second);
  }
});

test('carta de sinal já virada abre o vídeo ampliado sem virar carta nem mexer na partida', () => {
  const app = loadMain({ playbackRate: 0.5 });
  app.beginGame();
  app.setCards([app.openEntry(0)]); // deck[0] é carta de sinal

  app.clickCard(0);

  assert.equal(app.modalOpens.length, 1);
  assert.equal(app.flipCalls, 0);
  const modalOptions = app.modalOpens[0].options;
  assert.equal(modalOptions.palavra, 'CONCEITO 0');
  assert.equal(modalOptions.playbackRate, 0.5);
  assert.equal(modalOptions.returnFocusTo, app.boardCards[0]);
});

test('carta de sinal par já combinada também abre o vídeo ampliado', () => {
  const app = loadMain();
  app.beginGame();
  app.setCards([app.openEntry(0, { isFlipped: true, isMatched: true })]);
  app.clickCard(0);
  assert.equal(app.modalOpens.length, 1);
});

test('carta de sinal ainda virada para baixo apenas vira; carta de imagem virada não abre modal', () => {
  const app = loadMain({ flipResults: ['flipped'] });
  app.beginGame();

  app.setCards([app.openEntry(0, { isFlipped: false })]);
  app.clickCard(0);
  assert.equal(app.modalOpens.length, 0);
  assert.equal(app.flipCalls, 1);

  app.setCards([app.openEntry(1)]); // deck[1] é carta de imagem
  app.clickCard(1);
  assert.equal(app.modalOpens.length, 0);
  assert.equal(app.flipCalls, 2);
});

test('trocar a velocidade no modal fica salva nas configurações', () => {
  const app = loadMain();
  app.beginGame();
  app.setCards([app.openEntry(0)]);
  app.clickCard(0);

  app.modalOpens[0].options.onRateChange(0.75);

  assert.equal(app.savedSettings.at(-1).playbackRate, 0.75);
});

test('Duelo: cronômetro pausa com o modal aberto e retoma ao fechar', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0); // inicia a contagem
  assert.ok(app.timerDelays.includes(20000));

  app.setCards([app.openEntry(0)]);
  app.clickCard(0); // abre o modal
  assert.deepEqual(app.hudCalls.at(-1), ['pause']);
  assert.deepEqual(app.timerDelays, []); // nada agendado: o tempo está parado
  assert.equal(app.expireCalls.length, 0);

  app.closeModal();
  assert.deepEqual(app.hudCalls.at(-1), ['resume']);
  assert.ok(app.timerDelays.length > 0);
  assert.equal(app.expireCalls.length, 0);
});

test('"Quase": o desvirar automático espera o modal fechar e depois recomeça', () => {
  const app = loadMain({ flipResults: ['flipped', 'mismatch'] });
  app.beginGame();
  app.clickCard(0);
  app.clickCard(1); // "quase": agenda desvirar em 2,5 s
  assert.ok(app.timerDelays.includes(2500));

  app.setStatus('checking');
  app.setCards([app.openEntry(0)]);
  app.clickCard(0); // abre o modal em vez de desvirar e virar de novo
  assert.equal(app.modalOpens.length, 1);
  assert.equal(app.flipCalls, 2);
  assert.ok(!app.timerDelays.includes(2500));

  app.closeModal();
  assert.ok(app.timerDelays.includes(2500));
});

test('sair da partida com o modal aberto fecha o modal em silêncio', () => {
  const app = loadMain({ search: '?modo=duelo', timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame();
  app.clickCard(0);
  app.setCards([app.openEntry(0)]);
  app.clickCard(0);

  app.leaveGame();

  assert.deepEqual(app.closedModals, [{ silent: true }]);
  assert.ok(!app.hudCalls.some(call => call[0] === 'resume'));
});
