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

function loadMain(options = {}) {
  const document = new FakeDocument();
  const timers = new Map();
  const clock = { now: 0 };
  let nextTimerId = 0;
  let modeOptions;
  let setupOptions;
  let themeOptions;
  let levelOptions;
  let settingsOptions;
  let hudOptions;
  let victoryModalCount = 0;
  const hudCalls = [];
  const deckBuildCalls = [];
  const gameSessionOptions = [];
  const gameSessions = [];
  const modeSessions = [];
  const levelProgressCalls = [];
  const storedSettings = {
    revealDelay: 2500,
    conceptTheme: 'computacao',
    timeLimit: options.timeLimit || 0,
    playbackRate: options.playbackRate,
    projectorMode: Boolean(options.projectorMode)
  };
  const expireCalls = [];
  const flipResults = (options.flipResults || ['flipped']).slice();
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
    DVC_STORE: {
      getSettings: () => ({ ...storedSettings }),
      saveSettings: settings => {
        savedSettings.push(settings);
        return Object.assign(storedSettings, settings);
      },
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
      showModeSetup: (container, options) => { setupOptions = options; },
      showSettings: (container, options) => { settingsOptions = options; },
      showThemeSelection: (container, options) => { themeOptions = options; },
      showLevelSelection: (container, options) => { levelOptions = options; },
      createHUD: (container, options) => {
        hudOptions = options;
        return {
          updateStats() {},
          setFeedback: message => hudCalls.push(['feedback', message]),
          setHintDisabled() {},
          showTimer: seconds => hudCalls.push(['show', seconds]),
          setTimerCount: seconds => hudCalls.push(['count', seconds]),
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
    Date: { now: () => clock.now },
    setTimeout(callback, delay) {
      const id = ++nextTimerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/timer.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('js/core/game.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('js/core/modes.js', 'utf8'), sandbox);
  const createGameSession = window.DVC_GAME.createSession;
  window.DVC_GAME.createSession = sessionOptions => {
    gameSessionOptions.push(sessionOptions);
    const session = options.stubGame
      ? {
        getState: () => ({ status, attempts: 0, matchedPairs: 0, totalPairs: 4, cards }),
        expirePending: () => { expireCalls.push(true); return [deck[0]]; },
        dismissMismatch: () => null,
        getHint: () => null,
        flipCard: () => {
          flipCalls++;
          const resultStatus = flipResults.length > 1 ? flipResults.shift() : flipResults[0];
          return { status: resultStatus, card: deck[0], cards: deck.slice(0, 2), attempts: 4, stars: 3 };
        }
      }
      : createGameSession(sessionOptions);
    gameSessions.push(session);
    return session;
  };
  const createModeSession = window.DVC_MODES.createSession;
  window.DVC_MODES.createSession = sessionOptions => {
    const session = createModeSession(sessionOptions);
    modeSessions.push(session);
    return session;
  };
  vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), sandbox);
  document.listeners.DOMContentLoaded();

  function chooseMode(mode) {
    modeOptions.onSelectMode(mode);
    if (mode !== 'treino') {
      setupOptions.onStart({
        mode,
        participants: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bia' }],
        requireSignal: mode === 'equipes',
        projectorMode: false
      });
    }
  }

  function chooseTheme(theme) {
    themeOptions.onSelect(theme);
    themeOptions.onContinue(theme);
  }

  function startLevel(level) {
    levelOptions.getLevelProgress(level);
    levelOptions.onSelect(level);
    levelOptions.onStart(level);
  }

  return {
    beginGame(theme = 'computacao', level = 1, mode = 'treino') {
      chooseMode(mode);
      chooseTheme(theme);
      startLevel(level);
    },
    finishGame() {
      const board = document.getElementById('board');
      for (let index = 0; index < board.children.length; index += 2) {
        board.children[index].onCardClick(board.children[index].cardData);
        board.children[index + 1].onCardClick(board.children[index + 1].cardData);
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
    get expireCalls() { return expireCalls; },
    get boardCards() { return document.getElementById('board').children; },
    clickCard(index = 0) {
      const board = document.getElementById('board');
      board.children[index].onCardClick(board.children[index].cardData);
    },
    confirmSignal() { hudOptions.onConfirmSignal(); },
    leaveGame() { hudOptions.onChangeTheme(); },
    openSettings() { modeOptions.onOpenSettings(); },
    updateTimeLimit(seconds) { settingsOptions.onTimeLimitChange(seconds); },
    continueTheme(theme = 'computacao') { themeOptions.onContinue(theme); },
    startLevel(level = 1) { levelOptions.onStart(level); },
    advanceTime(milliseconds) { clock.now += milliseconds; },
    runPendingTimers() {
      for (const [id, timer] of Array.from(timers)) {
        timers.delete(id);
        timer.callback();
      }
    },
    runTimerWithDelay(delay) {
      for (const [id, timer] of Array.from(timers)) {
        if (timer.delay === delay) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
    get timerDelays() { return Array.from(timers.values()).map(timer => timer.delay); },
    timerCallbacks(delay) {
      return Array.from(timers.values()).filter(timer => timer.delay === delay).map(timer => timer.callback);
    },
    get timeLimit() { return levelOptions && levelOptions.timeLimit; },
    get currentSettings() { return { ...storedSettings }; },
    get gameSession() { return gameSessions.at(-1); },
    get modeSession() { return modeSessions.at(-1); },
    get hudOptions() { return hudOptions; },
    get settingsOptions() { return settingsOptions; },
    get hudCalls() { return hudCalls; },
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

test('partida concluída mostra resultado sem abrir um segundo diálogo de vídeo', () => {
  const app = loadMain();
  app.beginGame();
  app.finishGame();

  assert.equal(app.gameSession.getState().status, 'finished');
  app.clickCard(6); // última carta de sinal está combinada

  assert.equal(app.modalOpens.length, 0);
  app.runPendingTimers();
  assert.equal(app.victoryModalCount, 1);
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

test('Treino nunca inicia cronômetro, mesmo com tempo configurado', () => {
  const app = loadMain({ timeLimit: 20 });

  app.beginGame('computacao', 1, 'treino');
  app.clickCard(0);

  assert.deepEqual(app.hudCalls, []);
  assert.deepEqual(app.timerDelays, []);
});

test('Duelo e Equipes iniciam cronômetro configurado somente ao aceitar a primeira carta', () => {
  for (const mode of ['duelo', 'equipes']) {
    const app = loadMain({ timeLimit: 20 });
    app.beginGame('computacao', 1, mode);

    assert.deepEqual(app.hudCalls, [], mode);
    assert.deepEqual(app.timerDelays, [], mode);
    if (mode === 'equipes') {
      app.clickCard(0);
      assert.deepEqual(app.hudCalls, [], 'bloqueio de sinal não inicia cronômetro');
      app.confirmSignal();
    }
    app.clickCard(0);

    assert.ok(app.hudCalls.some(([action, seconds]) => action === 'show' && seconds === 20), mode);
    assert.ok(app.timerDelays.includes(20000), mode);

    if (mode === 'equipes') app.confirmSignal();
    app.clickCard(1);
    if (mode === 'equipes') app.confirmSignal();
    app.clickCard(2);
    assert.equal(app.hudCalls.filter(([action]) => action === 'show').length, 2, mode);
    assert.ok(app.timerDelays.includes(20000), mode);
  }
});

test('Duelo e Equipes param o cronômetro após o resultado do segundo cartão', () => {
  for (const mode of ['duelo', 'equipes']) {
    for (const secondCard of [1, 2]) {
      const app = loadMain({ timeLimit: 15 });
      app.beginGame('computacao', 1, mode);
      if (mode === 'equipes') app.confirmSignal();
      app.clickCard(0);
      if (mode === 'equipes') app.confirmSignal();
      app.clickCard(secondCard);

      assert.ok(app.hudCalls.some(([action]) => action === 'hide'), `${mode}, carta ${secondCard}`);
      assert.ok(!app.timerDelays.includes(15000), `${mode}, carta ${secondCard}`);
    }
  }
});

test('expiração desvira só a primeira carta sem tentativa, pontuação ou troca de turno', () => {
  const app = loadMain({ timeLimit: 15 });
  app.beginGame('computacao', 1, 'equipes');
  app.confirmSignal();
  app.clickCard(0);

  app.runTimerWithDelay(15000);

  const gameState = app.gameSession.getState();
  const modeState = app.modeSession.getState();
  assert.equal(gameState.attempts, 0);
  assert.equal(gameState.matchedPairs, 0);
  assert.equal(gameState.flippedCards.length, 0);
  assert.equal(modeState.activeIndex, 0);
  assert.deepEqual(modeState.participants.map(participant => participant.score), [0, 0]);
  assert.equal(app.modeSession.canFlip(), false, 'a timed-out flip must not satisfy the next signal gate');
  app.clickCard(1);
  assert.equal(app.gameSession.getState().flippedCards.length, 0, 'another card still needs a fresh signal');
  app.confirmSignal();
  app.clickCard(1);
  assert.equal(app.gameSession.getState().flippedCards.length, 1);
  assert.ok(app.hudCalls.some(([action]) => action === 'hide'));
  assert.ok(app.hudCalls.some(([action, message]) => action === 'feedback' && message === 'Quase! Tente de novo.'));
});

test('Configurações ativam o cronômetro persistido para a próxima partida competitiva', () => {
  const app = loadMain({ timeLimit: 0 });
  app.openSettings();

  assert.equal(app.settingsOptions.timeLimit, 0);
  app.updateTimeLimit(25);
  assert.equal(app.currentSettings.timeLimit, 25);

  app.beginGame('computacao', 1, 'duelo');
  app.clickCard(0);

  assert.ok(app.hudCalls.some(([action, seconds]) => action === 'show' && seconds === 25));
  assert.ok(app.timerDelays.includes(25000));
});

test('reiniciar ou navegar cancela a rodada cronometrada', () => {
  const app = loadMain({ timeLimit: 15 });
  app.beginGame('computacao', 1, 'duelo');
  app.clickCard(0);
  assert.ok(app.timerDelays.includes(15000));

  app.hudOptions.onRestart();
  assert.ok(!app.timerDelays.includes(15000));
  app.clickCard(0);
  const staleExpireCallback = app.timerCallbacks(15000)[0];
  const abandonedGame = app.gameSession;
  app.leaveGame();
  assert.ok(!app.timerDelays.includes(15000));
  staleExpireCallback();
  assert.equal(abandonedGame.getState().flippedCards.length, 1);
});

test('ticks atualizam o HUD e marcos de 15/10/5 segundos são anunciados', () => {
  const app = loadMain({ timeLimit: 20 });
  app.beginGame('computacao', 1, 'duelo');
  app.clickCard(0);

  app.runTimerWithDelay(1000);
  app.runTimerWithDelay(5000);

  assert.ok(app.hudCalls.some(([action, seconds]) => action === 'count' && seconds === 19));
  assert.ok(app.hudCalls.some(([action, seconds]) => action === 'level' && seconds === 15));
});

test('carta de sinal já virada abre o vídeo ampliado sem virar carta nem mexer na partida', () => {
  const app = loadMain({ stubGame: true, playbackRate: 0.5 });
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

test('Equipes abre sinal já virado sem liberar nova carta antes de novo sinal', () => {
  const app = loadMain();
  app.beginGame('computacao', 1, 'equipes');
  app.confirmSignal();
  app.clickCard(0);

  assert.equal(app.modeSession.canFlip(), false);
  app.clickCard(0);
  assert.equal(app.modalOpens.length, 1);
  assert.equal(app.gameSession.getState().flippedCards.length, 1);

  app.closeModal();
  app.clickCard(2);
  assert.equal(app.gameSession.getState().flippedCards.length, 1);
  app.confirmSignal();
  app.clickCard(2);
  assert.equal(app.gameSession.getState().flippedCards.length, 2);
});

test('vídeo ampliado respeita a preferência de modo projetor', () => {
  const app = loadMain({ stubGame: true, projectorMode: true });
  app.beginGame();
  app.setCards([app.openEntry(0)]);

  app.clickCard(0);

  assert.equal(app.modalOpens[0].options.projector, true);
});

test('carta de sinal par já combinada também abre o vídeo ampliado', () => {
  const app = loadMain({ stubGame: true });
  app.beginGame();
  app.setCards([app.openEntry(0, { isFlipped: true, isMatched: true })]);
  app.clickCard(0);
  assert.equal(app.modalOpens.length, 1);
});

test('carta de sinal ainda virada para baixo apenas vira; carta de imagem virada não abre modal', () => {
  const app = loadMain({ stubGame: true, flipResults: ['flipped'] });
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
  const app = loadMain({ stubGame: true });
  app.beginGame();
  app.setCards([app.openEntry(0)]);
  app.clickCard(0);

  app.modalOpens[0].options.onRateChange(0.75);

  assert.equal(app.savedSettings.at(-1).playbackRate, 0.75);
});

test('Duelo: cronômetro pausa com o modal aberto e retoma ao fechar', () => {
  const app = loadMain({ stubGame: true, timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame('computacao', 1, 'duelo');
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
  const app = loadMain({ stubGame: true, flipResults: ['flipped', 'mismatch'] });
  app.beginGame();
  app.clickCard(0);
  app.clickCard(1); // "quase": agenda desvirar em 2,5 s
  assert.ok(app.timerDelays.includes(2500));
  app.advanceTime(1000);

  app.setStatus('checking');
  app.setCards([app.openEntry(0)]);
  app.clickCard(0); // abre o modal em vez de desvirar e virar de novo
  assert.equal(app.modalOpens.length, 1);
  assert.equal(app.flipCalls, 2);
  assert.ok(!app.timerDelays.includes(2500));

  app.advanceTime(10000); // the mismatch timer remains paused while the modal is open
  app.closeModal();
  assert.ok(app.timerDelays.includes(1500));
  assert.ok(!app.timerDelays.includes(2500));
});

test('sair da partida com o modal aberto fecha o modal em silêncio', () => {
  const app = loadMain({ stubGame: true, timeLimit: 20, flipResults: ['flipped'] });
  app.beginGame('computacao', 1, 'duelo');
  app.clickCard(0);
  app.setCards([app.openEntry(0)]);
  app.clickCard(0);

  app.leaveGame();

  assert.deepEqual(app.closedModals, [{ silent: true }]);
  assert.ok(!app.hudCalls.some(call => call[0] === 'resume'));

});
