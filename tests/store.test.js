import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

function loadStore(initialValues = {}) {
  const values = Object.assign({}, initialValues);
  const storage = {
    getItem(key) { return Object.hasOwn(values, key) ? values[key] : null; },
    setItem(key, value) { values[key] = String(value); },
    removeItem(key) { delete values[key]; }
  };
  const sandbox = { window: { localStorage: storage } };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/store.js', 'utf8'), sandbox);
  return { store: sandbox.window.DVC_STORE, storage };
}

test('conceito ativo persiste sem alterar o tema visual existente', () => {
  const { store, storage } = loadStore();

  store.saveSettings({ conceptTheme: 'escola' });

  assert.strictEqual(store.getSettings().conceptTheme, 'escola');
  assert.strictEqual(store.getSettings().theme, 'escuro');
  assert.strictEqual(JSON.parse(storage.getItem('dvc.v1.settings')).conceptTheme, 'escola');
});

test('salvar tema de conceitos preserva configurações legadas existentes', () => {
  const legacySettings = {
    revealDelay: 1800,
    playbackRate: 1.25,
    contrast: 'alto',
    theme: 'claro',
    reducedMotion: true
  };
  const { store, storage } = loadStore({
    'dvc.v1.settings': JSON.stringify(legacySettings)
  });

  store.saveSettings({ conceptTheme: 'escola' });

  assert.deepStrictEqual(JSON.parse(JSON.stringify(store.getSettings())), {
    ...legacySettings,
    conceptTheme: 'escola',
    projectorMode: false
  });
  assert.deepStrictEqual(JSON.parse(storage.getItem('dvc.v1.settings')), {
    ...legacySettings,
    conceptTheme: 'escola',
    projectorMode: false
  });
});

test('progresso legado preserva descobertas e estrelas de Computação', () => {
  const { store } = loadStore({
    'dvc.v1.progress': JSON.stringify({
      discovered: ['algoritmo'],
      starsByLevel: { 1: 3 }
    })
  });

  const progress = store.getProgress();
  const level = store.getLevelProgress('computacao', 1);

  assert.ok(Array.from(progress.discovered).includes('algoritmo'));
  assert.strictEqual(level.bestStars, 3);
  assert.strictEqual(Array.from(level.history).length, 0);
});

test('histórico e melhor estrela são independentes por tema e nível', () => {
  const { store } = loadStore();

  store.recordLevelResult('escola', 1, 8, 2);
  store.recordLevelResult('computacao', 1, 5, 3);
  store.recordLevelResult('escola', 1, 4, 3);

  const schoolLevel = store.getLevelProgress('escola', 1);
  const computingLevel = store.getLevelProgress('computacao', 1);

  assert.strictEqual(schoolLevel.bestStars, 3);
  assert.deepStrictEqual(Array.from(schoolLevel.history, result => result.attempts), [8, 4]);
  assert.strictEqual(computingLevel.bestStars, 3);
  assert.deepStrictEqual(Array.from(computingLevel.history, result => result.attempts), [5]);
  assert.strictEqual(store.getLevelProgress('escola', 2).history.length, 0);
});

test('descobertas e domínio continuam globais entre temas', () => {
  const { store } = loadStore();

  store.markDiscovered('cadeira');
  store.markMastered('cadeira');
  const progress = store.getProgress();

  assert.ok(Array.from(progress.discovered).includes('cadeira'));
  assert.ok(Array.from(progress.mastered).includes('cadeira'));
});

test('projector_mode_defaults_to_false', () => {
  const { store } = loadStore();
  assert.equal(store.getSettings().projectorMode, false);
});

test('projector_mode_persists', () => {
  const { store } = loadStore();
  store.saveSettings({ projectorMode: true });
  assert.equal(store.getSettings().projectorMode, true);
});

test('projector_mode_save_preserves_legacy_settings', () => {
  const { store } = loadStore();
  store.saveSettings({ theme: 'claro', revealDelay: 1800 });
  const saved = store.saveSettings({ projectorMode: true });
  assert.equal(saved.revealDelay, 1800);
  assert.equal(saved.playbackRate, 1);
  assert.equal(saved.contrast, 'padrao');
  assert.equal(saved.theme, 'claro');
  assert.equal(saved.reducedMotion, false);
  assert.equal(saved.projectorMode, true);
});
