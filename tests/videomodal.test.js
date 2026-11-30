import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.className = '';
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.parent = null;
    this.classList = {
      toggle: (name, enabled) => {
        const classes = new Set(this.className.split(/\s+/).filter(Boolean));
        if (enabled) classes.add(name);
        else classes.delete(name);
        this.className = Array.from(classes).join(' ');
      }
    };
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(element) { element.parent = this; this.children.push(element); return element; }
  append(...elements) { elements.forEach(element => this.appendChild(element)); }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    this.parent = null;
  }
  focus() { this.ownerDocument.activeElement = this; }
  click() { this.listeners.click({ target: this }); }
}

function setup(options = {}) {
  const calls = { play: 0, pause: 0, replay: 0, rates: [], created: null };
  let fallbackCallback = null;
  let videoAvailable = Boolean(options.videoSrc !== undefined ? options.videoSrc : 'assets/videos/senha.mp4');

  const document = {
    activeElement: null,
    keydownListeners: [],
    createElement(tagName) { return new FakeElement(tagName, this); },
    addEventListener(name, callback) { if (name === 'keydown') this.keydownListeners.push(callback); },
    removeEventListener(name, callback) {
      if (name === 'keydown') this.keydownListeners = this.keydownListeners.filter(item => item !== callback);
    },
    pressKey(key, extra = {}) {
      const event = {
        key,
        shiftKey: false,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...extra
      };
      this.keydownListeners.slice().forEach(listener => listener(event));
      return event;
    }
  };

  const window = {
    DVC_VIDEO: {
      create(createOptions) {
        calls.created = createOptions;
        fallbackCallback = createOptions.onFallback;
        const component = {
          element: new FakeElement('div', document),
          play() { calls.play++; },
          pause() { calls.pause++; },
          replay() { calls.replay++; },
          setPlaybackRate(rate) { calls.rates.push(rate); },
          hasVideo: () => videoAvailable
        };
        if (!videoAvailable) createOptions.onFallback();
        return component;
      }
    }
  };

  const sandbox = { window, document };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/videomodal.js', 'utf8'), sandbox);

  const container = new FakeElement('div', document);
  const opener = new FakeElement('div', document);
  const events = { closed: 0, rates: [] };
  const modal = window.DVC_VIDEO_MODAL.open(container, {
    videoSrc: 'assets/videos/senha.mp4',
    palavra: 'SENHA',
    returnFocusTo: opener,
    onClose: () => { events.closed++; },
    onRateChange: rate => { events.rates.push(rate); },
    ...options
  });

  const overlay = container.children[0];
  const content = overlay ? overlay.children[0] : null;
  const [word, frame, controls] = content ? content.children : [];
  const [replayButton, speedGroup, closeButton] = controls ? controls.children : [];

  return {
    api: window.DVC_VIDEO_MODAL,
    document, container, opener, modal, calls, events,
    overlay, content, word, frame, controls, replayButton, speedGroup, closeButton,
    rateButtons: speedGroup ? speedGroup.children : [],
    removeVideo() { videoAvailable = false; fallbackCallback(); }
  };
}

test('abre centralizado como diálogo acessível com nome, palavra em destaque e vídeo tocando', () => {
  const t = setup();

  assert.equal(t.container.children.length, 1);
  assert.equal(t.overlay.attributes.role, 'dialog');
  assert.equal(t.overlay.attributes['aria-modal'], 'true');
  assert.equal(t.overlay.attributes['aria-label'], 'Vídeo do sinal: SENHA');
  assert.match(t.overlay.className, /modal-overlay/);
  assert.equal(t.word.textContent, 'SENHA');
  assert.equal(t.calls.play, 1);
  assert.equal(t.document.activeElement, t.frame); // foco vai para o vídeo
  assert.equal(t.modal.isOpen(), true);
});

test('Esc fecha, devolve o foco à carta de origem e remove o listener do teclado', () => {
  const t = setup();

  const event = t.document.pressKey('Escape');

  assert.equal(event.defaultPrevented, true);
  assert.equal(t.container.children.length, 0);
  assert.equal(t.document.activeElement, t.opener);
  assert.equal(t.events.closed, 1);
  assert.equal(t.document.keydownListeners.length, 0);
  assert.equal(t.calls.pause, 1);
  assert.equal(t.modal.isOpen(), false);
});

test('botão Fechar e clique fora fecham; clique dentro do conteúdo não fecha', () => {
  const inside = setup();
  inside.overlay.listeners.click({ target: inside.content });
  assert.equal(inside.container.children.length, 1);

  const byButton = setup();
  byButton.closeButton.click();
  assert.equal(byButton.container.children.length, 0);
  assert.equal(byButton.document.activeElement, byButton.opener);

  const byOutside = setup();
  byOutside.overlay.listeners.click({ target: byOutside.overlay });
  assert.equal(byOutside.container.children.length, 0);
  assert.equal(byOutside.events.closed, 1);
});

test('fechar duas vezes só avisa uma vez', () => {
  const t = setup();
  t.modal.close();
  t.modal.close();
  t.document.pressKey('Escape');
  assert.equal(t.events.closed, 1);
});

test('fechamento silencioso não devolve foco nem chama onClose', () => {
  const t = setup();
  t.document.activeElement = null;
  t.modal.close({ silent: true });
  assert.equal(t.container.children.length, 0);
  assert.equal(t.document.activeElement, null);
  assert.equal(t.events.closed, 0);
  assert.equal(t.document.keydownListeners.length, 0);
});

test('foco preso: Tab e Shift+Tab ciclam entre os controles do modal', () => {
  const t = setup();
  const first = t.replayButton;
  const last = t.closeButton;

  last.focus();
  let event = t.document.pressKey('Tab');
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.document.activeElement, first);

  first.focus();
  event = t.document.pressKey('Tab', { shiftKey: true });
  assert.equal(event.defaultPrevented, true);
  assert.equal(t.document.activeElement, last);

  t.frame.focus(); // foco inicial, no vídeo: Shift+Tab vai para o último controle
  t.document.pressKey('Tab', { shiftKey: true });
  assert.equal(t.document.activeElement, last);

  t.rateButtons[1].focus(); // no meio da sequência o navegador segue sozinho
  event = t.document.pressKey('Tab');
  assert.equal(event.defaultPrevented, false);
});

test('Tab pula controles escondidos quando não há vídeo', () => {
  const t = setup({ videoSrc: '' });
  t.removeVideo();
  assert.equal(t.replayButton.hidden, true);
  assert.equal(t.speedGroup.hidden, true);

  t.closeButton.focus();
  t.document.pressKey('Tab');
  assert.equal(t.document.activeElement, t.closeButton); // único controle visível
});

test('velocidade: começa na escolha lembrada, aplica ao vídeo e avisa a mudança', () => {
  const t = setup({ playbackRate: 0.75 });

  assert.deepEqual(t.rateButtons.map(button => button.textContent), ['0,5×', '0,75×', '1×']);
  assert.deepEqual(t.rateButtons.map(button => button.attributes['aria-pressed']), ['false', 'true', 'false']);
  assert.deepEqual(t.calls.rates, [0.75]);

  t.rateButtons[0].click();

  assert.deepEqual(t.calls.rates, [0.75, 0.5]);
  assert.deepEqual(t.events.rates, [0.5]);
  assert.deepEqual(t.rateButtons.map(button => button.attributes['aria-pressed']), ['true', 'false', 'false']);
});

test('velocidade inválida ou ausente vira 1×', () => {
  assert.deepEqual(setup({ playbackRate: 3 }).calls.rates, [1]);
  assert.deepEqual(setup({ playbackRate: undefined }).calls.rates, [1]);
});

test('botão Replay reinicia o vídeo', () => {
  const t = setup();
  t.replayButton.click();
  assert.equal(t.calls.replay, 1);
  assert.equal(t.replayButton.textContent, 'Replay');
});

test('sem vídeo: mostra o placeholder, sem replay nem velocidade, e o modal continua fechável', () => {
  const t = setup({ videoSrc: '' });
  t.removeVideo();

  assert.equal(t.replayButton.hidden, true);
  assert.equal(t.speedGroup.hidden, true);
  assert.equal(t.closeButton.hidden, false);
  t.document.pressKey('Escape');
  assert.equal(t.container.children.length, 0);
});

test('modo projetor usa a classe de moldura maior', () => {
  assert.match(setup({ projector: true }).content.className, /is-projector/);
  assert.doesNotMatch(setup().content.className, /is-projector/);
});

test('o modal não usa áudio', () => {
  const source = fs.readFileSync('js/ui/videomodal.js', 'utf8');
  assert.ok(!/new Audio|AudioContext|\.muted\s*=\s*false/.test(source));
});
