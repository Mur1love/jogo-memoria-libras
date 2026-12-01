import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadLayout() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/core/layout.js', 'utf8'), sandbox);
  return sandbox.window.DVC_LAYOUT;
}

test('a grade do tabuleiro segue a grade do nível e cabe sem rolar', () => {
  const { chooseBoardLayout } = loadLayout();

  // Nível 2: 16 cartas na grade 4x4 do PRD, em uma tela 1366x768
  const layout = chooseBoardLayout(16, 1334, 600, 4);
  assert.ok(layout, 'Precisa escolher uma grade para 16 cartas');
  assert.equal(layout.cols, 4, 'A grade do nível 2 tem 4 colunas');
  assert.equal(layout.rows, 4, 'A grade do nível 2 tem 4 linhas');
  assert.ok(layout.cardWidth >= 64, `A carta precisa continuar legível, veio ${layout.cardWidth}`);

  const usedWidth = layout.cols * layout.cardWidth + (layout.cols - 1) * layout.gap;
  const usedHeight = layout.rows * (layout.cardWidth * 5 / 4) + (layout.rows - 1) * layout.gap;
  assert.ok(usedWidth <= 1334 + 0.5, `A largura usada não pode passar da tela, veio ${usedWidth}`);
  assert.ok(usedHeight <= 600 + 0.5, `A altura usada não pode passar da tela, veio ${usedHeight}`);
});

test('com 6 pares a grade fica 4x3 e também cabe sem rolar', () => {
  const { chooseBoardLayout } = loadLayout();
  const layout = chooseBoardLayout(12, 1334, 600, 4);

  assert.equal(layout.cols, 4);
  assert.equal(layout.rows, 3);
  const usedHeight = layout.rows * (layout.cardWidth * 5 / 4) + (layout.rows - 1) * layout.gap;
  assert.ok(usedHeight <= 600 + 0.5);
});

test('o nível Trio usa a grade 5x3 do PRD e cabe sem rolar', () => {
  const { chooseBoardLayout } = loadLayout();
  const layout = chooseBoardLayout(15, 1334, 600, 5);
  assert.equal(layout.cols, 5);
  assert.equal(layout.rows, 3);
  const usedWidth = layout.cols * layout.cardWidth + (layout.cols - 1) * layout.gap;
  const usedHeight = layout.rows * (layout.cardWidth * 5 / 4) + (layout.rows - 1) * layout.gap;
  assert.ok(usedWidth <= 1334 + 0.5);
  assert.ok(usedHeight <= 600 + 0.5);
});

test('quando a grade preferida não couber, o tabuleiro reduz as colunas em vez de rolar', () => {
  const { chooseBoardLayout } = loadLayout();
  // área muito baixa: 4 linhas não cabem com carta legível
  const layout = chooseBoardLayout(16, 1334, 200, 4);
  assert.ok(layout, 'Precisa escolher uma grade mesmo em uma tela baixa');
  assert.ok(layout.rows < 4, `Deve reduzir as linhas para caber, veio ${layout.rows}`);
  const usedHeight = layout.rows * (layout.cardWidth * 5 / 4) + (layout.rows - 1) * layout.gap;
  assert.ok(usedHeight <= 200 + 0.5, `A altura usada não pode passar da tela, veio ${usedHeight}`);
});

test('em telas estreitas a grade mantém a carta legível', () => {
  const { chooseBoardLayout } = loadLayout();
  const layout = chooseBoardLayout(16, 380, 560, 4);

  assert.ok(layout.cols <= 4, `Em uma tela estreita não deve usar muitas colunas, veio ${layout.cols}`);
  assert.ok(layout.cardWidth >= 64, `A carta não pode ficar minúscula, veio ${layout.cardWidth}`);
  const usedWidth = layout.cols * layout.cardWidth + (layout.cols - 1) * layout.gap;
  assert.ok(usedWidth <= 380 + 0.5);
  const usedHeight = layout.rows * (layout.cardWidth * 5 / 4) + (layout.rows - 1) * layout.gap;
  assert.ok(usedHeight <= 560 + 0.5);
});

test('entradas inválidas não quebram a escolha da grade', () => {
  const { chooseBoardLayout } = loadLayout();
  assert.equal(chooseBoardLayout(0, 1334, 600, 4), null);
  assert.equal(chooseBoardLayout(16, 0, 600, 4), null);
  assert.equal(chooseBoardLayout(16, 1334, 0, 4), null);
  assert.equal(chooseBoardLayout(undefined, 1334, 600), null);
});

test('telas de menu e seleção removem o bloqueio de rolagem da partida (game-screen)', () => {
  const src = fs.readFileSync('js/ui/screens.js', 'utf8');
  const fn = src.slice(src.indexOf('function applyScreenClass'), src.indexOf('function element('));
  assert.ok(fn.includes("'game-screen'"), 'applyScreenClass precisa tirar a classe game-screen ao voltar para o menu');
});
