import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.className = '';
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = { setProperty() {} };
    this.currentTime = 0;
    this.hidden = false;
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  appendChild(element) { this.children.push(element); return element; }
  append(...elements) { this.children.push(...elements); }
  replaceChildren(...elements) { this.children = elements; }
  load() {}
  play() { return Promise.resolve(); }
  pause() {}
  dispatch(name) { if (this.listeners[name]) this.listeners[name](); }
}

function loadVideo() {
  const sandbox = {
    window: {},
    document: { createElement: tagName => new FakeElement(tagName) }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/video.js', 'utf8'), sandbox);
  return sandbox.window.DVC_VIDEO;
}

test('vídeo sem caminho mostra placeholder imediatamente e não cria replay inútil', () => {
  const video = loadVideo();
  const component = video.create({ videoSrc: '', palavra: 'CADEIRA' });

  assert.strictEqual(component.videoElement, null);
  assert.strictEqual(component.element.children.length, 1);
  assert.strictEqual(component.element.children[0].className, 'video-placeholder');
  assert.ok(!component.element.children.some(child => child.className === 'btn-card-replay'));
  assert.strictEqual(component.element.children[0].children[1].textContent, 'CADEIRA');
});

test('replay só fica disponível quando a carta está aberta e o vídeo pode tocar', () => {
  const video = loadVideo();
  const component = video.create({ videoSrc: 'assets/videos/cadeira.mp4', palavra: 'CADEIRA' });
  const replay = component.element.children.find(child => child.className === 'btn-card-replay');

  component.setReplayAriaState(true);
  assert.strictEqual(replay.hidden, true);
  assert.strictEqual(replay.tabIndex, -1);
  assert.strictEqual(replay.attributes['aria-hidden'], 'true');

  component.videoElement.dispatch('canplay');

  assert.strictEqual(replay.hidden, false);
  assert.strictEqual(replay.tabIndex, 0);
  assert.ok(!Object.hasOwn(replay.attributes, 'aria-hidden'));
});

test('erro após vídeo carregável oculta replay durante nova tentativa e no fallback', () => {
  const video = loadVideo();
  const component = video.create({ videoSrc: 'assets/videos/cadeira.mp4', palavra: 'CADEIRA' });
  const replay = component.element.children.find(child => child.className === 'btn-card-replay');

  component.videoElement.dispatch('canplay');
  component.setReplayAriaState(true);
  assert.strictEqual(replay.hidden, false);

  component.videoElement.dispatch('error');
  assert.strictEqual(replay.hidden, true);
  assert.strictEqual(replay.tabIndex, -1);
  assert.strictEqual(replay.attributes['aria-hidden'], 'true');

  component.videoElement.dispatch('error');
  assert.strictEqual(component.element.children.length, 1);
  assert.strictEqual(component.element.children[0].className, 'video-placeholder');
});

test('erro no carregamento substitui vídeo por placeholder e remove o replay', () => {
  const video = loadVideo();
  const component = video.create({ videoSrc: 'assets/videos/ausente.mp4', palavra: 'LIVRO' });

  component.videoElement.dispatch('error');
  component.videoElement.dispatch('error');

  assert.strictEqual(component.element.children.length, 1);
  assert.strictEqual(component.element.children[0].className, 'video-placeholder');
  assert.strictEqual(component.element.children[0].children[1].textContent, 'LIVRO');
  assert.ok(!component.element.children.some(child => child.className === 'btn-card-replay'));
});

test('hasVideo, onFallback e setPlaybackRate para o vídeo ampliado', () => {
  const video = loadVideo();

  let fallbacks = 0;
  const empty = video.create({ videoSrc: '', palavra: 'MESA', onFallback: () => { fallbacks++; } });
  assert.strictEqual(empty.hasVideo(), false);
  assert.strictEqual(fallbacks, 1);
  assert.doesNotThrow(() => empty.setPlaybackRate(0.5));

  fallbacks = 0;
  const component = video.create({ videoSrc: 'assets/videos/mesa.mp4', palavra: 'MESA', onFallback: () => { fallbacks++; } });
  assert.strictEqual(component.hasVideo(), true);
  component.setPlaybackRate(0.75);
  assert.strictEqual(component.videoElement.playbackRate, 0.75);
  assert.strictEqual(component.videoElement.defaultPlaybackRate, 0.75);

  component.videoElement.dispatch('error'); // tenta a extensão alternativa
  assert.strictEqual(component.hasVideo(), true);
  component.videoElement.dispatch('error'); // sem vídeo: placeholder
  assert.strictEqual(component.hasVideo(), false);
  assert.strictEqual(fallbacks, 1);
});
