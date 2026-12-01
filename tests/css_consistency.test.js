import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Parser mínimo de CSS: resolve as declarações de um seletor,
 * descendo dentro de @media. Serve para verificar valores reais
 * (não apenas a presença de um texto) das regras de estilo.
 */
function parseRules(css, into = new Map()) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rulePattern = /([^{}]*)\{([^{}]*)\}/g;
  let match;
  while ((match = rulePattern.exec(source)) !== null) {
    const prelude = match[1].trim();
    const body = match[2];
    if (prelude.startsWith('@')) {
      parseRules(body, into);
      continue;
    }
    const declarations = {};
    body.split(';').forEach(part => {
      const separator = part.indexOf(':');
      if (separator === -1) return;
      const property = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (property) declarations[property] = value;
    });
    prelude.split(',').forEach(selector => {
      const key = selector.trim();
      if (!key) return;
      into.set(key, Object.assign({}, into.get(key), declarations));
    });
  }
  return into;
}

function declarationsFor(selector) {
  const css = fs.readFileSync('css/components.css', 'utf8');
  const rules = parseRules(css);
  const found = rules.get(selector);
  assert.ok(found, `Regra CSS ausente: ${selector}`);
  return found;
}

function tokenDeclarationsFor(selector) {
  const css = fs.readFileSync('css/tokens.css', 'utf8');
  const rules = parseRules(css);
  const found = rules.get(selector);
  assert.ok(found, `Regra CSS ausente: ${selector}`);
  return found;
}

function pixels(value) {
  const match = /^(-?[\d.]+)px$/.exec(String(value).trim());
  return match ? Number(match[1]) : null;
}

// Aceita px, rem (16px = 1rem) e valores sem unidade (ex.: stroke-width do SVG).
function medida(value) {
  const match = /^(-?[\d.]+)(px|rem)?$/.exec(String(value).trim());
  if (!match) return null;
  const numero = Number(match[1]);
  return match[2] === 'rem' ? numero * 16 : numero;
}

test('checkbox tem área de toque visível, cor de destaque e não depende do padrão do navegador', () => {
  const rule = declarationsFor('input[type="checkbox"]');

  assert.equal(rule['accent-color'], 'var(--accent)');
  assert.ok(pixels(rule.width) >= 24, `Largura do checkbox deveria ser >= 24px, veio ${rule.width}`);
  assert.ok(pixels(rule.height) >= 24, `Altura do checkbox deveria ser >= 24px, veio ${rule.height}`);
});

test('campos de texto e select usam a paleta do jogo e alvo de toque de 44px', () => {
  const textRule = declarationsFor('input[type="text"]');
  const selectRule = declarationsFor('select');

  for (const rule of [textRule, selectRule]) {
    assert.equal(rule['background-color'], 'var(--bg)');
    assert.equal(rule.color, 'var(--ink-inv)');
    assert.ok(pixels(rule['min-height']) >= 44, `min-height deveria ser >= 44px, veio ${rule['min-height']}`);
  }
});

test('rótulo de checkbox vira uma linha clicável consistente com o resto da interface', () => {
  const rule = declarationsFor('.check-option');

  assert.equal(rule.display, 'flex');
  assert.equal(rule['align-items'], 'center');
  assert.ok(pixels(rule['min-height']) >= 44, `min-height do rótulo deveria ser >= 44px, veio ${rule['min-height']}`);
});

test('botão primário usa token de cor em vez de valor fixo', () => {
  const rule = declarationsFor('.btn-primary');

  assert.equal(rule.color, 'var(--ink)');
});

test('cronômetro tem estados visuais distintos para ocioso, rodando e expirado', () => {
  const idle = declarationsFor('.hud-timer.is-idle');
  const expired = declarationsFor('.hud-timer.is-expired');

  assert.ok(idle.opacity, 'Estado ocioso precisa ter opacidade própria');
  assert.ok(expired.opacity, 'Estado expirado precisa ter opacidade própria');
});

test('o navegador desenha os controles nativos na paleta do tema escolhido', () => {
  assert.equal(tokenDeclarationsFor(':root')['color-scheme'], 'dark');
  assert.equal(tokenDeclarationsFor(':root[data-theme="claro"]')['color-scheme'], 'light');
});

test('o placar dos participantes vira uma fileira compacta, não barras empilhadas', () => {
  const rule = declarationsFor('.participant-score-row');

  assert.equal(rule.display, 'inline-flex');
  assert.ok(pixels(rule['min-height']) < 44, `A linha do placar deve ser compacta, veio ${rule['min-height']}`);
});

test('o aviso da partida é um aviso flutuante, sem ocupar espaço acima das cartas', () => {
  const rule = declarationsFor('.feedback-banner');

  assert.equal(rule.position, 'fixed');
  assert.equal(rule['margin-bottom'], '0px');
});

test('a tela de partida tem altura fixa para o tabuleiro caber sem rolar', () => {
  const container = declarationsFor('.app-container.game-screen');
  assert.ok(/^(100vh|100dvh)$/.test(container.height), `A altura precisa ser da viewport, veio ${container.height}`);
  assert.equal(container['max-width'], 'none');
});

test('a grade do tabuleiro é dimensionada por variáveis, não por colunas fixas', () => {
  const rule = declarationsFor('.board-grid');

  assert.ok(rule['grid-template-columns'].includes('var(--cols'), `Colunas precisam vir de --cols, veio ${rule['grid-template-columns']}`);
  assert.ok(rule['grid-template-columns'].includes('var(--card-w'), `Largura precisa vir de --card-w, veio ${rule['grid-template-columns']}`);
  assert.ok(rule['justify-content'] === 'center', 'A grade precisa ficar centrada na área disponível');
});

test('os últimos segundos são reforçados sem piscar (RA-01 e RF-22)', () => {
  const lowRing = declarationsFor('.hud-timer.is-low .timer-ring-fg');
  const lowCount = declarationsFor('.hud-timer.is-low .timer-count');

  assert.ok(medida(lowRing['stroke-width']) > 4, `O anel precisa ficar mais grosso, veio ${lowRing['stroke-width']}`);
  assert.ok(medida(lowCount['font-size']) > 24, `A contagem precisa crescer, veio ${lowCount['font-size']}`);
  assert.ok(!lowRing.animation || /none/.test(lowRing.animation),
    `O anel não pode piscar (RF-22), veio ${lowRing.animation}`);
});

test('o aviso de tempo esgotado também é reforçado', () => {
  const rule = declarationsFor('.hud-timer.is-expired .timer-count');
  assert.ok(medida(rule['font-size']) > 24, `A contagem precisa crescer, veio ${rule['font-size']}`);
});

test('os textos coloridos têm uma variante legível em cada tema', () => {
  const escuro = tokenDeclarationsFor(':root');
  const claro = tokenDeclarationsFor(':root[data-theme="claro"]');

  for (const token of ['--accent-ink', '--soft-ink']) {
    assert.ok(escuro[token], `Falta ${token} no tema escuro`);
    assert.ok(claro[token], `Falta ${token} no tema claro`);
    assert.notEqual(escuro[token], claro[token], `${token} precisa mudar entre os temas`);
  }

  assert.equal(declarationsFor('.btn-toggle').color, 'var(--accent-ink)');
  assert.equal(declarationsFor('.feedback-banner.feedback-soft').color, 'var(--soft-ink)');
});
