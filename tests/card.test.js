import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.dataset = {};
    this.className = '';
    this.textContent = '';
    this.style = { setProperty() {} };
    this.classList = {
      contains: name => this.className.split(/\s+/).includes(name),
      add: name => { this.className = `${this.className} ${name}`.trim(); },
      remove: name => {
        this.className = this.className.split(/\s+/).filter(value => value !== name).join(' ');
      }
    };
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(element) { this.children.push(element); return element; }
  querySelector(selector) {
    const className = selector.slice(1);
    const visit = element => {
      for (const child of element.children) {
        if (child.className.split(/\s+/).includes(className)) return child;
        const nested = visit(child);
        if (nested) return nested;
      }
      return null;
    };
    return visit(this);
  }
}

function loadCard(video = null) {
  const window = {};
  if (video) window.DVC_VIDEO = video;
  const sandbox = {
    window,
    document: { createElement: tagName => new FakeElement(tagName) }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/card.js', 'utf8'), sandbox);
  return sandbox.window.DVC_CARD;
}

test('face de definição apresenta a definição textual do conceito', () => {
  const card = loadCard();
  const definition = 'Assento usado para sentar na sala de aula.';
  const component = card.create({
    cardId: 'card_1_cadeira',
    conceitoId: 'cadeira',
    tipoFace: 'definicao',
    conceito: {
      id: 'cadeira',
      palavra: 'CADEIRA',
      definicao: definition,
      imagem: 'assets/img/cadeira.svg',
      cor: '#2563EB',
      forma: 'quadrado'
    },
    exibirPalavra: false
  }, () => {});

  const definitionElement = component.element.querySelector('.card-definition');
  assert.ok(definitionElement, 'a face deve conter um elemento de definição');
  assert.strictEqual(definitionElement.textContent, definition);
});

test('face de definição inclui a pista no nome acessível quando aberta', () => {
  const card = loadCard();
  const definition = 'Assento usado para sentar na sala de aula.';
  const component = card.create({
    cardId: 'card_1_cadeira',
    conceitoId: 'cadeira',
    tipoFace: 'definicao',
    conceito: { palavra: 'CADEIRA', definicao: definition, cor: '#2563EB', forma: 'quadrado' },
    exibirPalavra: false
  }, () => {});

  component.flip(true);

  assert.ok(component.element.attributes['aria-label'].includes(definition));
});

test('Enter e Espaço no botão replay não viram a carta', () => {
  const replayButton = new FakeElement('button');
  const videoWrapper = new FakeElement('div');
  videoWrapper.appendChild(replayButton);
  let replayCount = 0;
  let cardActivationCount = 0;
  replayButton.addEventListener('click', event => {
    event.stopPropagation();
    replayCount++;
  });
  const card = loadCard({
    create: () => ({
      element: videoWrapper,
      setReplayAriaState() {},
      play() {},
      pause() {},
      replay() {}
    })
  });
  const component = card.create({
    cardId: 'card_1_cadeira',
    conceitoId: 'cadeira',
    tipoFace: 'sinal',
    conceito: { palavra: 'CADEIRA', video: 'assets/videos/cadeira.mp4', cor: '#2563EB', forma: 'quadrado' },
    exibirPalavra: false
  }, () => { cardActivationCount++; });

  for (const key of ['Enter', ' ']) {
    const event = {
      key,
      target: replayButton,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }
    };
    component.element.listeners.keydown(event);
    if (!event.defaultPrevented) replayButton.listeners.click({ stopPropagation() {} });
  }

  assert.strictEqual(cardActivationCount, 0);
  assert.strictEqual(replayCount, 2);
});
