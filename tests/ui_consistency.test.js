import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SVG_NS = 'http://www.w3.org/2000/svg';

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...values) { values.forEach(value => this.values.add(value)); }
  remove(...values) { values.forEach(value => this.values.delete(value)); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const shouldAdd = force === undefined ? !this.values.has(value) : Boolean(force);
    if (shouldAdd) this.values.add(value);
    else this.values.delete(value);
    return shouldAdd;
  }
  get value() { return Array.from(this.values).join(' '); }
}

class FakeTextNode {
  constructor(text) {
    this.textContent = String(text);
    this.children = [];
  }
  all() { return [this]; }
  matches() { return false; }
}

class FakeElement {
  constructor(tagName, namespaceURI = null) {
    this.tagName = tagName;
    this.namespaceURI = namespaceURI;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.classList = new FakeClassList();
    this.dataset = {};
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.id = '';
    this.tabIndex = 0;
    this.offsetWidth = 0;
    this.style = { setProperty() {}, removeProperty() {} };
  }

  get className() { return this.classList.value; }
  set className(value) {
    this.classList = new FakeClassList();
    String(value).split(/\s+/).filter(Boolean).forEach(name => this.classList.add(name));
  }

  set innerHTML(markup) {
    this._innerHTML = String(markup);
    this.children = [];
    const tagPattern = /<([a-z]+)([^>]*)>/gi;
    let match;
    while ((match = tagPattern.exec(this._innerHTML)) !== null) {
      const child = new FakeElement(match[1]);
      const attrPattern = /([a-z-]+)="([^"]*)"/gi;
      let attr;
      while ((attr = attrPattern.exec(match[2])) !== null) {
        child.setAttribute(attr[1], attr[2]);
      }
      this.appendChild(child);
    }
  }

  get innerHTML() { return this._innerHTML || ''; }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') this.id = String(value);
    if (name === 'type') this.type = String(value);
    if (name === 'class') this.className = value;
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  play() { return Promise.resolve(); }
  pause() {}
  dispatchEvent(event) { (this.listeners[event.type] || []).forEach(handler => handler(event)); }
  click() { this.dispatchEvent({ type: 'click' }); }
  focus() { this.focused = true; }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
  replaceChildren(...nodes) { this.children = nodes; }
  remove() {
    if (this.parentNode && Array.isArray(this.parentNode.children)) {
      this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    }
  }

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
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }

  querySelector(selector) {
    return this.all().find(element => element !== this && element.matches(selector)) || null;
  }
  querySelectorAll(selector) {
    return this.all().filter(element => element !== this && element.matches(selector));
  }
}

class FakeDocument {
  createElement(tagName) { return new FakeElement(tagName); }
  createElementNS(namespaceURI, tagName) { return new FakeElement(tagName, namespaceURI); }
  createTextNode(text) { return new FakeTextNode(text); }
}

function loadScreens() {
  const sandbox = { window: {}, document: new FakeDocument(), setTimeout, clearTimeout };
  vm.createContext(sandbox);
  ['js/core/timer.js', 'js/ui/video.js', 'js/ui/screens.js'].forEach(file => {
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
  });
  return sandbox.window.DVC_SCREENS;
}

function textsOf(element) {
  return element.all().map(child => child.textContent || '').join(' ');
}

test('a tela de tema oferece caminho de volta ao menu inicial', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  let wentBack = false;

  screens.showThemeSelection(container, {
    themes: [{ id: 'computacao', nome: 'Computação' }],
    concepts: [{ id: 'a', tema: 'computacao' }, { id: 'b', tema: 'computacao' }],
    onBack: () => { wentBack = true; }
  });

  const backButton = container.querySelector('#back-to-menu');
  assert.ok(backButton, 'A tela de tema precisa ter o botão de voltar ao menu inicial');
  assert.equal(backButton.classList.contains('btn-action'), true);

  backButton.click();
  assert.equal(wentBack, true);
});

test('o anel do cronômetro é um elemento SVG real, com viewBox preservado', () => {
  const screens = loadScreens();
  const container = new FakeElement();

  screens.createHUD(container, { timeLimit: 15 });

  const ring = container.querySelector('.timer-ring');
  assert.ok(ring, 'O HUD precisa criar o anel do cronômetro');
  assert.equal(ring.namespaceURI, SVG_NS, 'O anel precisa ser criado no namespace SVG');
  assert.equal(ring.getAttribute('viewBox'), '0 0 36 36', 'O atributo viewBox precisa preservar as maiúsculas');

  const circles = ring.querySelectorAll('circle');
  assert.equal(circles.length, 2);
  circles.forEach(circle => {
    assert.equal(circle.namespaceURI, SVG_NS, 'Os círculos do anel também precisam ser SVG');
  });
});

test('o cronômetro já aparece na rodada quando há tempo configurado', () => {
  const screens = loadScreens();

  const comTempo = new FakeElement();
  screens.createHUD(comTempo, { timeLimit: 15 });
  const timer = comTempo.querySelector('#hud-timer');
  assert.equal(timer.hidden, false, 'Com tempo configurado o cronômetro precisa ficar visível');
  assert.equal(timer.querySelector('.timer-count').textContent, '15');
  assert.equal(timer.classList.contains('is-idle'), true);

  const semTempo = new FakeElement();
  screens.createHUD(semTempo, { timeLimit: 0 });
  assert.equal(semTempo.querySelector('#hud-timer').hidden, true, 'Sem tempo configurado o cronômetro fica oculto');
});

test('o cronômetro segue o ciclo de vida da partida: ocioso, rodando e expirado', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const hud = screens.createHUD(container, { timeLimit: 15 });
  const timer = container.querySelector('#hud-timer');

  assert.equal(timer.hidden, false, 'antes da primeira virada o cronômetro já está à vista');
  assert.equal(timer.classList.contains('is-idle'), true);

  hud.showTimer(15);
  assert.equal(timer.classList.contains('is-running'), true);
  assert.equal(timer.classList.contains('is-idle'), false);
  assert.equal(timer.hidden, false);

  hud.expireTimer();
  assert.equal(timer.classList.contains('is-expired'), true);
  assert.equal(timer.hidden, false);
  assert.equal(timer.querySelector('.timer-count').textContent, '0');
});

test('o cronômetro expirado fica visível e marcado como expirado', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.createHUD(container, { timeLimit: 15 });
  const hud = screens.createHUD(container, { timeLimit: 15 });
  const timer = container.querySelector('#hud-timer');

  hud.showTimer(15);
  hud.expireTimer();

  assert.equal(timer.hidden, false);
  assert.equal(timer.classList.contains('is-expired'), true);
  assert.equal(timer.querySelector('.timer-count').textContent, '0');
});

test('os selects de forma e cor mostram rótulos legíveis em vez de valores internos', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  screens.showModeSetup(container, { mode: 'duelo' });

  const shapeSelect = container.querySelector('select[data-participant-shape]');
  const shapeOptions = shapeSelect.querySelectorAll('option').map(option => option.textContent);
  assert.deepEqual(shapeOptions, ['Círculo', 'Quadrado', 'Triângulo']);
  assert.deepEqual(
    shapeSelect.querySelectorAll('option').map(option => option.value),
    ['circle', 'square', 'triangle'],
    'O valor interno das formas não pode mudar'
  );

  const colorSelect = container.querySelector('select[data-participant-color]');
  const colorOptions = colorSelect.querySelectorAll('option').map(option => option.textContent);
  assert.deepEqual(colorOptions, ['Azul', 'Vermelho', 'Verde', 'Amarelo', 'Roxo', 'Ciano']);
  assert.equal(colorSelect.querySelectorAll('option')[0].value, '#2563eb');
});

test('o fim de jogo oferece revisar os sinais vistos da partida', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  let revisou = 0;

  screens.showVictoryModal(container, { onReviewSigns: () => { revisou++; } });

  const botao = container.querySelector('#btn-victory-review');
  assert.ok(botao, 'O modal de vitória precisa do botão de revisão dos sinais');
  assert.equal(botao.getAttribute('data-action'), 'review-signs');

  botao.click();
  assert.equal(revisou, 1);
  assert.ok(!container.querySelector('#btn-victory-review'), 'Abrir o resumo fecha o menu de fim de jogo');
});

test('os três menus de fim de jogo oferecem a revisão dos sinais', () => {
  const screens = loadScreens();

  const vitoria = new FakeElement();
  screens.showVictoryModal(vitoria, { onReviewSigns: () => {} });
  assert.ok(vitoria.querySelector('#btn-victory-review'));

  const fimTempo = new FakeElement();
  screens.showTimeoutModal(fimTempo, { onReviewSigns: () => {} });
  assert.ok(fimTempo.querySelector('#btn-timeout-review'));

  const competitivo = new FakeElement();
  screens.showCompetitiveResultModal(competitivo, {
    result: { scores: {}, winnerIds: [], isTie: true },
    onReviewSigns: () => {}
  });
  assert.ok(competitivo.querySelector('#btn-competitive-review'));
});

test('sem sinais vistos o botão de revisão não aparece', () => {
  const screens = loadScreens();
  const container = new FakeElement();

  screens.showVictoryModal(container, {});

  assert.equal(container.querySelector('#btn-victory-review'), null);
});

test('o resumo dos sinais abre mostrando o primeiro sinal tocando', () => {
  const screens = loadScreens();
  const container = new FakeElement();
  const clicked = [];

  screens.showTimeoutModal(container, {
    matchedPairs: 3,
    totalPairs: 6,
    attempts: 5,
    onPlayAgain: () => clicked.push('play-again'),
    onChangeLevel: () => clicked.push('level'),
    onChangeTheme: () => clicked.push('theme')
  });

  const content = textsOf(container);
  assert.ok(content.includes('Tempo esgotado'), 'O modal precisa avisar que o tempo acabou');
  assert.ok(content.includes('3'), 'O modal precisa mostrar quantos pares foram encontrados');
  assert.ok(content.includes('6'), 'O modal precisa mostrar quantos pares existiam');

  const playAgain = container.querySelector('#btn-timeout-play-again');
  const level = container.querySelector('#btn-timeout-level');
  const theme = container.querySelector('#btn-timeout-theme');
  assert.ok(playAgain && level && theme, 'O modal precisa oferecer as três saídas');
  assert.equal(level.classList.contains('btn-action'), true);

  playAgain.click();
  level.click();
  theme.click();
  assert.deepEqual(clicked, ['play-again', 'level', 'theme']);
});

test('o menu inicial apresenta o nome do jogo, os modos e o espaço do vídeo em Libras', () => {
  const screens = loadScreens();
  const container = new FakeElement();

  screens.showModeSelection(container, {});

  const content = textsOf(container);
  assert.ok(content.includes('Jogo da Memória em Libras'), 'O menu precisa mostrar o nome do jogo');
  assert.ok(content.includes('Treino'), 'O menu precisa oferecer o modo Treino');
  assert.ok(content.includes('Duelo'), 'O menu precisa oferecer o modo Duelo');
  assert.ok(content.includes('Equipes'), 'O menu precisa oferecer o modo Equipes');

  const frame = container.querySelector('.menu-video-frame');
  assert.ok(frame, 'O menu precisa ter o espaço reservado para o vídeo em Libras');
  assert.ok(
    frame.querySelector('.card-video-wrapper'),
    'O espaço do vídeo precisa comportar o player com fallback de vídeo pendente'
  );
});

test('o menu inicial destaca o modo escolhido com um único botão primário', () => {
  const screens = loadScreens();
  const container = new FakeElement();

  screens.showModeSelection(container, {});

  const modes = container.querySelectorAll('button[data-mode]');
  assert.equal(modes.length, 3);
  modes.forEach(button => {
    assert.equal(button.classList.contains('btn-action'), true);
  });
  assert.equal(
    container.querySelectorAll('button.btn-primary').length <= 1,
    true,
    'O menu não pode ter mais de um botão primário'
  );
});

test('as caixas de seleção recebem o mesmo rótulo consistente em todas as telas', () => {
  const screens = loadScreens();

  function labelOf(container, checkbox) {
    return container.querySelectorAll('label').find(label => label.children.includes(checkbox));
  }

  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'equipes' });
  const setupLabel = labelOf(setup, setup.querySelector('input[data-signal]'));
  assert.ok(setupLabel, 'A caixa de sinal precisa estar dentro de um rótulo');
  assert.equal(setupLabel.classList.contains('check-option'), true);

  const settings = new FakeElement();
  screens.showSettings(settings, {});
  const settingsLabel = labelOf(settings, settings.querySelector('input[data-projector-mode]'));
  assert.ok(settingsLabel, 'A caixa do projetor precisa estar dentro de um rótulo');
  assert.equal(settingsLabel.classList.contains('check-option'), true);

  const nameLabel = setup.querySelectorAll('label').find(label => label.textContent === 'Nome 1');
  assert.equal(nameLabel.classList.contains('field-option'), true);
  assert.equal(nameLabel.classList.contains('check-option'), false);
});

test('os controles de formulário das telas de configuração ficam agrupados do mesmo jeito', () => {
  const screens = loadScreens();

  const setup = new FakeElement();
  screens.showModeSetup(setup, { mode: 'equipes' });
  const setupCheckboxes = setup.querySelectorAll('input[type="checkbox"]');
  assert.equal(setupCheckboxes.length, 2);
  assert.ok(textsOf(setup).includes('Exigir confirmação de sinal'));

  const settings = new FakeElement();
  screens.showSettings(settings, {});
  assert.equal(settings.querySelectorAll('input[type="checkbox"]').length, 1);
});
