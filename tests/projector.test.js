import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const css = fs.readFileSync('css/components.css', 'utf8');
const baseCss = fs.readFileSync('css/base.css', 'utf8');
const mediaMatch = css.match(/@media\s*\(\s*min-width:\s*(\d+)px\s*\)\s*\{([\s\S]*)\}\s*$/i);
const projectorMediaMinWidth = Number(mediaMatch?.[1]);
const projectorBlock = mediaMatch?.[2] || '';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function rulesFor(selector) {
  const escaped = escapeRegExp(selector);
  return Array.from(projectorBlock.matchAll(new RegExp(escaped + '[^}]*\\}', 'gi')), match => match[0]);
}

function ruleFor(selector) {
  return rulesFor(selector).join('\n');
}

function declarationValue(source, property, unit = 'px') {
  const match = source.match(new RegExp(`${escapeRegExp(property)}\\s*:\\s*([0-9.]+)${unit}`, 'i'));
  return match ? Number(match[1]) : null;
}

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
}

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = {};
    this.classList = new FakeClassList();
    this.style = { setProperty() {}, removeProperty() {} };
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') String(value).split(/\s+/).forEach(value => value && this.classList.add(value));
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  focus() { this.focused = true; }
  all() { return [this, ...this.children.flatMap(child => child.all())]; }
  matches(selector) {
    const compound = selector.match(/^([a-z]+)?\[([^=]+)(?:="?([^\]"]+)"?)?\]$/i);
    if (compound) {
      return (!compound[1] || this.tagName.toLowerCase() === compound[1].toLowerCase()) &&
        this.getAttribute(compound[2]) !== null &&
        (compound[3] === undefined || this.getAttribute(compound[2]) === compound[3]);
    }
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  querySelector(selector) { return this.all().find(element => element !== this && element.matches(selector)) || null; }
  querySelectorAll(selector) { return this.all().filter(element => element !== this && element.matches(selector)); }
}

class FakeDocument {
  createElement(tagName) { return new FakeElement(tagName); }
}

function loadScreensForProjectorTest() {
  const sandbox = { window: {}, document: new FakeDocument(), setTimeout, clearTimeout };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('js/ui/screens.js', 'utf8'), sandbox);
  return sandbox.window.DVC_SCREENS;
}

test('projector_mode_enlarges_primary_ui', () => {
  const baseFontSize = declarationValue(baseCss, 'font-size');
  const projectorFontSize = declarationValue(projectorBlock, 'font-size');
  const turnRule = ruleFor('html[data-projector="true"] .hud-mode-state');
  const scoreRule = ruleFor('html[data-projector="true"] .hud-stat-value');
  const scoreboardRule = ruleFor('html[data-projector="true"] .participant-scoreboard');
  const cardRule = ruleFor('html[data-projector="true"] .card-definition');

  assert.equal(projectorMediaMinWidth, 1200);
  assert.ok(projectorMediaMinWidth <= 1920, 'projector media query must apply at 1920px');
  assert.equal(baseFontSize, 16);
  assert.equal(projectorFontSize, 20);
  assert.ok(projectorFontSize / baseFontSize >= 1.25, 'projector scale must be at least 1.25x');
  assert.equal(declarationValue(turnRule, 'font-size'), 32);
  assert.equal(declarationValue(scoreRule, 'font-size'), 32);
  assert.equal(declarationValue(scoreboardRule, 'font-size'), 32);
  assert.equal(declarationValue(cardRule, 'font-size'), 24);
});

test('projector_mode_keeps_essential_controls_visible', () => {
  const visibleRules = {
    'html[data-projector="true"] .board-container': 'flex',
    'html[data-projector="true"] .board-grid': 'grid',
    'html[data-projector="true"] .hud-mode-state': 'flex',
    'html[data-projector="true"] [data-action="confirm-signal"]': 'flex'
  };

  for (const [selector, display] of Object.entries(visibleRules)) {
    const rule = ruleFor(selector);
    assert.notEqual(rule, '', `missing projector rule for ${selector}`);
    assert.match(rule, new RegExp(`display:\\s*${display}`, 'i'));
    assert.doesNotMatch(rule, /display:\s*none/i, `${selector} must remain visible`);
  }

  const essentialNavigation = [
    'button[data-mode]',
    'button[data-action="settings"]',
    'button[data-action="back"]',
    'button[data-action="start"]',
    'button[data-action="add-participant"]',
    'button[data-action="remove-participant"]'
  ];
  const projectorButtonRule = ruleFor('html[data-projector="true"] button');
  const projectorRoleButtonRule = ruleFor('html[data-projector="true"] [role="button"]');

  assert.notEqual(projectorButtonRule, '', 'all native buttons need a projector sizing rule');
  assert.notEqual(projectorRoleButtonRule, '', 'role=button controls need a projector sizing rule');
  assert.equal(declarationValue(projectorButtonRule, 'min-width'), 56);
  assert.equal(declarationValue(projectorButtonRule, 'min-height'), 56);
  assert.equal(declarationValue(projectorRoleButtonRule, 'min-width'), 56);
  assert.equal(declarationValue(projectorRoleButtonRule, 'min-height'), 56);
  for (const selector of essentialNavigation) {
    assert.match(selector, /^button\[/, `${selector} must be covered by the native button rule`);
    assert.equal(declarationValue(projectorButtonRule, 'min-width'), 56);
    assert.equal(declarationValue(projectorButtonRule, 'min-height'), 56);
  }
});

test('projector_css_covers_rendered_screen_controls', () => {
  const screens = loadScreensForProjectorTest();
  const selection = new FakeElement();
  const setup = new FakeElement();
  const settings = new FakeElement();
  const hud = new FakeElement();

  screens.showModeSelection(selection);
  screens.showModeSetup(setup, { mode: 'equipes' });
  screens.showSettings(settings, { projectorMode: true });
  screens.createHUD(hud, {
    mode: 'equipes',
    modeState: {
      activeIndex: 0,
      participants: [{ name: 'Equipe A', score: 2 }],
      requireSignal: true,
      signalConfirmed: false
    }
  });

  const renderedControls = [
    ...selection.querySelectorAll('button[data-mode]'),
    selection.querySelector('button[data-action="settings"]'),
    ...setup.querySelectorAll('button[data-action]'),
    settings.querySelector('button[data-action="back"]'),
    hud.querySelector('button[data-action="confirm-signal"]')
  ].filter(Boolean);
  const expectedSelectors = [
    'button[data-mode]',
    'button[data-action="settings"]',
    'button[data-action="add-participant"]',
    'button[data-action="remove-participant"]',
    'button[data-action="back"]',
    'button[data-action="start"]',
    'button[data-action="confirm-signal"]'
  ];
  const projectorButtonRule = ruleFor('html[data-projector="true"] button');

  assert.equal(renderedControls.length, 10, 'all selection, setup, settings, and HUD controls must render');
  for (const selector of expectedSelectors) {
    const matching = renderedControls.filter(control => control.matches(selector));
    assert.ok(matching.length > 0, `${selector} must match a rendered DVC_SCREENS button`);
    for (const control of matching) {
      assert.equal(control.tagName, 'BUTTON');
      assert.equal(control.hidden, false, `${selector} must be visible`);
      assert.equal(control.disabled, false, `${selector} must be active`);
      assert.equal(declarationValue(projectorButtonRule, 'min-width'), 56);
      assert.equal(declarationValue(projectorButtonRule, 'min-height'), 56);
    }
  }
  assert.equal(hud.querySelector('button[data-action="confirm-signal"]').hidden, false, 'active signal control must be visible');
  const renderedScoreboard = hud.all().find(element => element.getAttribute('class') === 'participant-scoreboard');
  assert.ok(renderedScoreboard, 'competitive scoreboard must render in the HUD');
  assert.equal(declarationValue(ruleFor('html[data-projector="true"] .participant-scoreboard'), 'font-size'), 32);
});

test('projector_mode_sizes_rendered_setup_and_settings_form_controls', () => {
  const screens = loadScreensForProjectorTest();
  const setup = new FakeElement();
  const settings = new FakeElement();

  screens.showModeSetup(setup, { mode: 'equipes' });
  screens.showSettings(settings, { projectorMode: true });

  const participantNames = setup.querySelectorAll('input[data-participant-name]');
  const participantShapes = setup.querySelectorAll('select[data-participant-shape]');
  const participantColors = setup.querySelectorAll('select[data-participant-color]');
  const signalCheckbox = setup.querySelector('input[data-signal]');
  const setupProjectorCheckbox = setup.querySelector('input[data-projector-mode]');
  const settingsProjectorCheckbox = settings.querySelector('input[data-projector-mode]');

  assert.equal(participantNames.length, 2, 'team setup must render participant name inputs');
  assert.equal(participantShapes.length, 2, 'team setup must render participant shape selects');
  assert.equal(participantColors.length, 2, 'team setup must render participant color selects');
  assert.ok(signalCheckbox, 'team setup must render the signal checkbox');
  assert.ok(setupProjectorCheckbox, 'team setup must render the projector checkbox');
  assert.ok(settingsProjectorCheckbox, 'settings must render the projector checkbox');

  const readableControls = [
    ['html[data-projector="true"] input[data-participant-name]', participantNames],
    ['html[data-projector="true"] select[data-participant-shape]', participantShapes],
    ['html[data-projector="true"] select[data-participant-color]', participantColors]
  ];
  for (const [selector, controls] of readableControls) {
    const rule = ruleFor(selector);
    assert.notEqual(rule, '', `missing projector sizing rule for ${selector}`);
    assert.ok(declarationValue(rule, 'min-height') >= 56, `${selector} must be at least 56px high`);
    assert.ok(declarationValue(rule, 'font-size') >= 24, `${selector} text must be large and readable`);
    assert.ok(controls.every(control => control.tagName === (selector.includes(' input[') ? 'INPUT' : 'SELECT')));
  }

  const checkboxRules = [
    ['html[data-projector="true"] input[data-signal]', signalCheckbox],
    ['html[data-projector="true"] input[data-projector-mode]', setupProjectorCheckbox],
    ['html[data-projector="true"] input[data-projector-mode]', settingsProjectorCheckbox]
  ];
  for (const [selector, control] of checkboxRules) {
    const rule = ruleFor(selector);
    assert.notEqual(rule, '', `missing projector sizing rule for ${selector}`);
    assert.ok(declarationValue(rule, 'width') >= 56, `${selector} must be at least 56px wide`);
    assert.ok(declarationValue(rule, 'height') >= 56, `${selector} must be at least 56px high`);
    assert.equal(control.tagName, 'INPUT');
  }
});

test('projector_icons_pair_shape_with_color', () => {
  const iconRule = ruleFor('html[data-projector="true"] .theme-icon');

  assert.match(iconRule, /background-color:/i);
  assert.equal(declarationValue(iconRule, 'width'), 56);
  assert.equal(declarationValue(iconRule, 'height'), 56);
  assert.match(css, /\.theme-shape\.shape-circulo[^}]*border-radius:\s*50%/i);
  assert.match(css, /\.theme-shape\.shape-(?:triangulo|estrela|hexagono|cruz)[^}]*clip-path:/i);
});
