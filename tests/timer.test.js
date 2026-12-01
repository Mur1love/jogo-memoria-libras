import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadModules() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  ['js/core/store.js', 'js/core/timer.js', 'js/core/game.js'].forEach(file => {
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
  });
  return sandbox.window;
}

// Relógio falso: permite avançar o tempo sem esperar de verdade.
function createFakeClock() {
  let now = 0;
  let nextId = 0;
  const pending = new Map();
  return {
    setTimeout(callback, delay) {
      const id = ++nextId;
      pending.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    now() { return now; },
    tick(ms) {
      const target = now + ms;
      for (;;) {
        const due = Array.from(pending.entries())
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].callback();
      }
      now = target;
    },
    get pendingCount() { return pending.size; }
  };
}

function makeTimer() {
  const { DVC_TIMER } = loadModules();
  const clock = createFakeClock();
  const log = { expired: 0, stopped: 0, started: [], milestones: [], ticks: [], paused: [], resumed: [] };
  const timer = DVC_TIMER.createRoundTimer({
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    now: clock.now,
    onStart: s => log.started.push(s),
    onMilestone: m => log.milestones.push(m),
    onTick: t => log.ticks.push(t),
    onExpire: () => { log.expired++; },
    onStop: () => { log.stopped++; },
    onPause: s => log.paused.push(s),
    onResume: s => log.resumed.push(s)
  });
  return { timer, clock, log };
}

test('cronômetro fica ativo em qualquer modo quando há tempo ligado', () => {
  const { DVC_TIMER } = loadModules();
  assert.equal(DVC_TIMER.isTimerActive(20, 'treino'), true);
  assert.equal(DVC_TIMER.isTimerActive(30, undefined), true);
  assert.equal(DVC_TIMER.isTimerActive(0, 'duelo'), false);
  assert.equal(DVC_TIMER.isTimerActive(undefined, 'duelo'), false);
  assert.equal(DVC_TIMER.isTimerActive(20, 'duelo'), true);
  assert.equal(DVC_TIMER.isTimerActive(15, 'equipes'), true);
});

test('tempo por rodada: varia de 0 a 1min 30 em passos de 5s', () => {
  const { DVC_TIMER } = loadModules();
  assert.equal(DVC_TIMER.TIME_LIMIT_MIN, 0);
  assert.equal(DVC_TIMER.TIME_LIMIT_MAX, 90);
  assert.equal(DVC_TIMER.TIME_LIMIT_STEP, 5);

  assert.equal(DVC_TIMER.normalizeTimeLimit(0), 0);
  assert.equal(DVC_TIMER.normalizeTimeLimit(45), 45);
  assert.equal(DVC_TIMER.normalizeTimeLimit(90), 90);
  assert.equal(DVC_TIMER.normalizeTimeLimit(120), 90, 'acima do máximo trava em 90s');
  assert.equal(DVC_TIMER.normalizeTimeLimit(-10), 0);
  assert.equal(DVC_TIMER.normalizeTimeLimit(17), 15, 'ajusta ao passo de 5s');
  assert.equal(DVC_TIMER.normalizeTimeLimit(undefined), 0);
  assert.equal(DVC_TIMER.normalizeTimeLimit('60'), 60);

  assert.equal(DVC_TIMER.formatTimeLimit(0), 'desligado');
  assert.equal(DVC_TIMER.formatTimeLimit(45), '45s');
  assert.equal(DVC_TIMER.formatTimeLimit(60), '1min');
  assert.equal(DVC_TIMER.formatTimeLimit(90), '1min 30s');
});

test('configuração de tempo persiste no localStorage (dvc.v1.settings)', () => {
  const values = {};
  const storage = {
    getItem: k => (k in values ? values[k] : null),
    setItem: (k, v) => { values[k] = String(v); },
    removeItem: k => { delete values[k]; }
  };
  const sandbox = { window: { localStorage: storage } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/store.js', 'utf8'), sandbox);
  const store = sandbox.window.DVC_STORE;
  assert.equal(store.getSettings().timeLimit, undefined); // desligado por padrão
  store.saveSettings({ timeLimit: 25 });
  assert.equal(JSON.parse(values['dvc.v1.settings']).timeLimit, 25);
  assert.equal(store.getSettings().timeLimit, 25);
});

test('expiração: dispara exatamente ao fim do tempo configurado', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(20);
  clock.tick(19999);
  assert.equal(log.expired, 0);
  clock.tick(1);
  assert.equal(log.expired, 1);
  assert.equal(timer.isRunning(), false);
});

test('reiniciar a contagem reinicia o prazo do cronômetro', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(15);
  clock.tick(10000);
  timer.start(15);
  clock.tick(10000);
  assert.equal(log.expired, 0);
  clock.tick(5000);
  assert.equal(log.expired, 1);
  assert.deepEqual(log.started, [15, 15]);
});

test('completar o par antes do tempo cancela a expiração', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(15);
  timer.stop();
  clock.tick(60000);
  assert.equal(log.expired, 0);
  assert.equal(log.stopped, 1);
  assert.equal(clock.pendingCount, 0);
});

test('marcos de aviso para leitor de tela: só 15, 10 e 5 s', () => {
  const a = makeTimer();
  a.timer.start(30);
  a.clock.tick(30000);
  assert.deepEqual(a.log.milestones, [15, 10, 5]);

  const b = makeTimer();
  b.timer.start(15);
  b.clock.tick(15000);
  assert.deepEqual(b.log.milestones, [10, 5]);
});

test('marcos não disparam depois que o timer foi parado', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(30);
  clock.tick(16000);
  timer.stop();
  clock.tick(30000);
  assert.deepEqual(log.milestones, [15]);
});

test('timeUp encerra a rodada: desvia a carta virada sem contar tentativa', () => {
  const { DVC_GAME } = loadModules();
  const deck = Array.from({ length: 8 }, (_, i) => ({
    cardId: `c${i}`, conceitoId: `k${Math.floor(i / 2)}`
  }));
  const game = DVC_GAME.createSession({ deck });

  game.flipCard('c0');
  const summary = game.timeUp();
  assert.equal(summary.pending.length, 1);
  assert.equal(summary.pending[0].cardId, 'c0');
  const state = game.getState();
  assert.equal(state.status, 'finished');
  assert.equal(state.attempts, 0);
  assert.equal(state.flippedCards.length, 0);
  assert.equal(game.flipCard('c0').status, 'ignored'); // a partida acabou
});

test('fonte do timer não usa áudio', () => {
  const sources = ['js/core/timer.js', 'js/main.js', 'js/ui/screens.js']
    .map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert.ok(!/new Audio|AudioContext/.test(sources));
});

test('contagem regressiva visível: um tick por segundo até 1', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(5);
  clock.tick(5000);
  assert.deepEqual(log.ticks, [4, 3, 2, 1]);
  assert.equal(log.expired, 1);
});

test('ticks param quando o timer é parado ou reiniciado', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(10);
  clock.tick(3000);
  timer.stop();
  clock.tick(20000);
  assert.deepEqual(log.ticks, [9, 8, 7]);
});

test('pausa congela o tempo e retoma de onde parou', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(20);
  clock.tick(5000);
  timer.pause();
  assert.deepEqual(log.paused, [15]);
  assert.equal(timer.isPaused(), true);
  clock.tick(60000);
  assert.equal(log.expired, 0);
  timer.resume();
  assert.deepEqual(log.resumed, [15]);
  clock.tick(14999);
  assert.equal(log.expired, 0);
  clock.tick(1);
  assert.equal(log.expired, 1);
});

test('ticks e marcos continuam corretos depois de retomar', () => {
  const { timer, clock, log } = makeTimer();
  timer.start(10);
  clock.tick(2500); // ticks 9 e 8 já ocorreram
  timer.pause();
  clock.tick(10000);
  timer.resume(); // faltam 7,5 s
  clock.tick(10000);
  assert.deepEqual(log.ticks, [9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(log.milestones, [10, 5].filter(m => m < 10));
  assert.equal(log.expired, 1);
});

test('parar durante a pausa cancela tudo; pausar/retomar sem timer ativo não faz nada', () => {
  const { timer, clock, log } = makeTimer();
  timer.pause();
  timer.resume();
  assert.deepEqual(log.paused, []);
  timer.start(15);
  timer.pause();
  timer.stop();
  timer.resume();
  clock.tick(60000);
  assert.equal(log.expired, 0);
  assert.equal(log.stopped, 1);
  assert.deepEqual(log.resumed, []);
});
