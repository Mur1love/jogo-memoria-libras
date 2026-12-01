import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadScreens() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/screens.js', 'utf8'), sandbox);
  return sandbox.window.DVC_SCREENS;
}

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.dataset = {};
    this.className = '';
    this.textContent = '';
    this.disabled = false;
    this.style = { setProperty() {} };
    this.classList = {
      add: (name) => { this.className = (this.className + ' ' + name).trim(); },
      remove: (name) => { this.className = this.className.split(/\s+/).filter(c => c !== name).join(' '); },
      contains: (name) => this.className.split(/\s+/).includes(name),
      toggle: (name, enabled) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        if (enabled) classes.add(name);
        else classes.delete(name);
        this.className = Array.from(classes).join(' ');
      }
    };
  }

  set innerHTML(markup) {
    this.children = [];
    const tagPattern = /<([a-z]+)([^>]*)>/gi;
    let match;
    while ((match = tagPattern.exec(markup)) !== null) {
      const child = this.ownerDocument.createElement(match[1]);
      const id = /id="([^"]*)"/.exec(match[2]);
      if (id) child.id = id[1];
      const className = /class="([^"]*)"/.exec(match[2]);
      if (className) child.className = className[1];
      this.appendChild(child);
    }
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(element) { this.children.push(element); return element; }
  append(...elements) { this.children.push(...elements); }
  replaceChildren(...elements) { this.children = elements; }
  focus() { this.ownerDocument.activeElement = this; }
  click() { if (this.listeners.click) this.listeners.click(); }

  querySelector(selector) {
    const matches = element => selector.startsWith('#')
      ? element.id === selector.slice(1)
      : element.className.split(/\\s+/).includes(selector.slice(1));
    const visit = element => {
      for (const child of element.children) {
        if (matches(child)) return child;
        const nested = visit(child);
        if (nested) return nested;
      }
      return null;
    };
    return visit(this);
  }
}

function loadScreensWithDocument() {
  const document = {
    activeElement: null,
    createElement(tagName) { return new FakeElement(tagName, this); }
  };
  const sandbox = { window: {}, document };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/screens.js', 'utf8'), sandbox);
  return { screens: sandbox.window.DVC_SCREENS, document };
}

test('DVC_SCREENS filtra conceitos do dicionário pelo tema selecionado', () => {
  const screens = loadScreens();
  const concepts = [
    { id: 'algoritmo', tema: 'computacao' },
    { id: 'cadeira', tema: 'escola' },
    { id: 'livro', tema: 'escola' }
  ];

  assert.deepStrictEqual(
    Array.from(screens.getConceptsByTheme(concepts, 'escola'), concept => concept.id),
    ['cadeira', 'livro']
  );
});

test('seletor de níveis só oferece configurações em pares compatíveis com a partida', () => {
  const screens = loadScreens();
  const configs = {
    1: { nome: 'Conhecer', faces: ['sinal', 'imagem'] },
    2: { nome: 'Reconhecer', faces: ['sinal', 'imagem'] },
    3: { nome: 'Visualizar', faces: ['sinal', 'imagem'] },
    4: { nome: 'Definir', faces: ['sinal', 'definicao'] },
    5: { nome: 'Trio', faces: ['sinal', 'palavra', 'imagem'] }
  };

  assert.deepStrictEqual(
    Array.from(screens.getPlayableLevels(configs), level => level.level),
    [1, 2, 3, 4]
  );
});

test('seletor oferece anúncio, seleção por teclado e alvos acessíveis antes do tabuleiro', () => {
  const screensSource = fs.readFileSync('js/ui/screens.js', 'utf8');
  const mainSource = fs.readFileSync('js/main.js', 'utf8');
  const componentsCss = fs.readFileSync('css/components.css', 'utf8');
  const baseCss = fs.readFileSync('css/base.css', 'utf8');

  assert.ok(screensSource.includes('aria-live="polite"'));
  assert.ok(screensSource.includes('role="radiogroup"'));
  assert.ok(screensSource.includes("setAttribute('role', 'radio')"));
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) {
    assert.ok(screensSource.includes(key), `Seletor precisa suportar ${key}`);
  }
  assert.ok(mainSource.includes('showThemeSelection'));
  assert.ok(mainSource.includes('showLevelSelection'));
  assert.ok(componentsCss.includes('.theme-option'));
  assert.ok(componentsCss.includes('min-height: 44px'));
  assert.ok(baseCss.includes('outline: 3px solid'));
});

test('setas movem foco e Enter/Espaço ativam os botões nativos de tema', () => {
  const { screens, document } = loadScreensWithDocument();
  const container = document.createElement('div');
  const themes = [
    { id: 'computacao', nome: 'Computação', cor: '#2563EB', forma: 'losango' },
    { id: 'escola', nome: 'Escola', cor: '#B45309', forma: 'triangulo' }
  ];
  const concepts = themes.flatMap(theme => Array.from({ length: 4 }, (_, index) => ({
    id: `${theme.id}-${index}`,
    tema: theme.id,
    palavra: `${theme.nome} ${index}`
  })));
  const selectedThemes = [];

  screens.showThemeSelection(container, {
    themes,
    concepts,
    selectedTheme: 'computacao',
    progress: { discovered: [], mastered: [] },
    onSelect: themeId => selectedThemes.push(themeId)
  });

  const buttons = container.querySelector('#theme-options').children;
  let prevented = false;
  buttons[0].listeners.keydown({
    key: 'ArrowRight',
    preventDefault() { prevented = true; }
  });

  assert.strictEqual(prevented, true);
  assert.strictEqual(document.activeElement, buttons[1]);
  assert.strictEqual(buttons[1].attributes['aria-checked'], 'true');
  assert.deepStrictEqual(selectedThemes, ['escola']);

  function pressButtonKey(button, key) {
    let defaultPrevented = false;
    button.listeners.keydown({
      key,
      preventDefault() { defaultPrevented = true; }
    });
    if (!defaultPrevented && (key === 'Enter' || key === ' ')) button.click();
  }

  assert.strictEqual(buttons[0].tagName, 'button');
  assert.strictEqual(buttons[1].tagName, 'button');
  pressButtonKey(buttons[1], 'Enter');
  pressButtonKey(buttons[0], ' ');
  assert.deepStrictEqual(selectedThemes, ['escola', 'escola', 'computacao']);
});

test('ao renderizar cada tela, foco fica no tema ou nível selecionado', () => {
  const { screens, document } = loadScreensWithDocument();
  const container = document.createElement('div');
  const theme = { id: 'escola', nome: 'Escola', cor: '#B45309', forma: 'triangulo' };
  const concepts = Array.from({ length: 4 }, (_, index) => ({
    id: `conceito-${index}`,
    tema: 'escola',
    palavra: `CONCEITO ${index}`
  }));

  screens.showThemeSelection(container, {
    themes: [theme],
    concepts,
    selectedTheme: 'escola',
    progress: { discovered: [], mastered: [] }
  });
  assert.strictEqual(document.activeElement.dataset.theme, 'escola');
  assert.strictEqual(document.activeElement.attributes['aria-checked'], 'true');

  screens.showLevelSelection(container, {
    theme,
    concepts,
    levelConfigs: {
      1: { nome: 'Conhecer', faces: ['sinal', 'imagem'], pares: 6 },
      2: { nome: 'Reconhecer', faces: ['sinal', 'imagem'], pares: 8 }
    },
    selectedLevel: 2,
    progress: { discovered: [], mastered: [] },
    getLevelProgress: () => ({ bestStars: 0, history: [] })
  });
  assert.ok(document.activeElement.className.includes('level-option'));
  assert.strictEqual(document.activeElement.attributes['aria-checked'], 'true');
});
