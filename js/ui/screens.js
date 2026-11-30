/**
 * DVC_SCREENS — Seletor de tema e nível, dicionário, HUD e modais.
 */
(function() {
  function getConceptsByTheme(concepts, themeId) {
    return (concepts || []).filter(concept => concept.tema === themeId);
  }

  function getPlayableLevels(levelConfigs) {
    return Object.keys(levelConfigs || {})
      .map(Number)
      .sort((a, b) => a - b)
      .filter(level => {
        const config = levelConfigs[level];
        return config && Array.isArray(config.faces) && config.faces.length === 2;
      })
      .map(level => ({ level, ...levelConfigs[level] }));
  }

  function renderDictionary(container, theme, concepts, progress) {
    const panel = document.createElement('section');
    panel.className = 'dictionary-panel';
    panel.setAttribute('aria-labelledby', 'dictionary-title');

    const title = document.createElement('h2');
    title.id = 'dictionary-title';
    title.textContent = `Dicionário — ${theme ? theme.nome : 'Tema'}`;
    panel.appendChild(title);

    const list = document.createElement('ul');
    list.className = 'dictionary-list';
    const discovered = progress && Array.isArray(progress.discovered) ? progress.discovered : [];
    const mastered = progress && Array.isArray(progress.mastered) ? progress.mastered : [];

    getConceptsByTheme(concepts, theme && theme.id).forEach(concept => {
      const item = document.createElement('li');
      const status = mastered.includes(concept.id)
        ? 'Dominado'
        : discovered.includes(concept.id) ? 'Descoberto' : 'Ainda não descoberto';
      item.textContent = `${concept.palavra} — ${status}`;
      list.appendChild(item);
    });

    if (!list.children.length) {
      const emptyItem = document.createElement('li');
      emptyItem.textContent = 'Nenhum conceito disponível neste tema.';
      list.appendChild(emptyItem);
    }

    panel.appendChild(list);
    container.replaceChildren(panel);
  }

  function selectWithArrowKeys(event, buttons, currentIndex, onSelect) {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !backward) return;

    event.preventDefault();
    const nextIndex = forward
      ? (currentIndex + 1) % buttons.length
      : (currentIndex - 1 + buttons.length) % buttons.length;
    const nextButton = buttons[nextIndex];
    nextButton.focus();
    onSelect(nextButton);
  }

  function showThemeSelection(container, options) {
    const themes = options.themes || [];
    const concepts = options.concepts || [];
    const validThemes = themes.filter(theme => getConceptsByTheme(concepts, theme.id).length >= 4);
    let selectedTheme = validThemes.find(theme => theme.id === options.selectedTheme) || validThemes[0] || null;

    container.innerHTML = `
      <section class="selection-screen" aria-labelledby="theme-selection-title">
        <header class="selection-header">
          <h1 id="theme-selection-title">Escolha um tema</h1>
          <p id="theme-announcement" aria-live="polite"></p>
        </header>
        <div id="theme-options" class="theme-options" role="radiogroup" aria-label="Temas de conceitos"></div>
        <div id="theme-dictionary"></div>
        <div class="selection-actions">
          <button type="button" class="btn-action btn-primary" id="continue-to-levels">Continuar para os níveis</button>
        </div>
      </section>
    `;

    const group = container.querySelector('#theme-options');
    const announcement = container.querySelector('#theme-announcement');
    const dictionary = container.querySelector('#theme-dictionary');
    const continueButton = container.querySelector('#continue-to-levels');
    const themeButtons = [];

    function updateSelectedTheme(theme, shouldPersist) {
      if (!theme) return;
      selectedTheme = theme;
      themeButtons.forEach(({ button, item }) => {
        const isSelected = item.id === selectedTheme.id;
        button.setAttribute('aria-checked', String(isSelected));
        button.tabIndex = isSelected ? 0 : -1;
        button.classList.toggle('is-selected', isSelected);
      });

      const count = getConceptsByTheme(concepts, selectedTheme.id).length;
      announcement.textContent = `Tema ${selectedTheme.nome} selecionado. ${count} conceitos disponíveis.`;
      renderDictionary(dictionary, selectedTheme, concepts, options.progress);
      if (shouldPersist && options.onSelect) options.onSelect(selectedTheme.id);
    }

    themes.forEach(theme => {
      const count = getConceptsByTheme(concepts, theme.id).length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme-option';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.disabled = count < 4;
      button.tabIndex = -1;
      button.dataset.theme = theme.id;

      const icon = document.createElement('span');
      icon.className = `theme-icon theme-shape shape-${theme.forma}`;
      icon.setAttribute('aria-hidden', 'true');
      icon.style.setProperty('--theme-color', theme.cor);

      const name = document.createElement('span');
      name.className = 'theme-name';
      name.textContent = theme.nome;

      const conceptCount = document.createElement('span');
      conceptCount.className = 'theme-count';
      conceptCount.textContent = `${count} conceitos disponíveis`;

      button.append(icon, name, conceptCount);
      const item = { button, item: theme };
      themeButtons.push(item);
      button.addEventListener('click', () => updateSelectedTheme(theme, true));
      button.addEventListener('keydown', event => {
        const enabledButtons = themeButtons.filter(entry => !entry.button.disabled).map(entry => entry.button);
        const index = enabledButtons.indexOf(button);
        selectWithArrowKeys(event, enabledButtons, index, nextButton => {
          const nextTheme = themes.find(candidate => candidate.id === nextButton.dataset.theme);
          updateSelectedTheme(nextTheme, true);
        });
      });
      group.appendChild(button);
    });

    continueButton.disabled = !selectedTheme;
    continueButton.addEventListener('click', () => {
      if (selectedTheme && options.onContinue) options.onContinue(selectedTheme.id);
    });

    updateSelectedTheme(selectedTheme, false);
    const selectedThemeButton = selectedTheme && themeButtons.find(entry => entry.item.id === selectedTheme.id);
    if (selectedThemeButton) selectedThemeButton.button.focus();
  }

  function setupTimeLimitToggle(container, options) {
    const timerApi = window.DVC_TIMER;
    const timeToggle = container.querySelector('#time-limit-toggle');
    const timeStatus = container.querySelector('#time-limit-status');
    if (!timeToggle || !timerApi || !options.onTimeLimitChange) return;

    let timeLimit = timerApi.normalizeTimeLimit(options.timeLimit);
    const renderTimeLimit = () => {
      timeToggle.textContent = `Tempo: ${timerApi.formatTimeLimit(timeLimit)}`;
    };
    renderTimeLimit();
    timeToggle.addEventListener('click', () => {
      timeLimit = timerApi.nextTimeLimit(timeLimit);
      renderTimeLimit();
      if (timeStatus) timeStatus.textContent = `Tempo por rodada: ${timerApi.formatTimeLimit(timeLimit)}.`;
      options.onTimeLimitChange(timeLimit);
    });
  }

  function showLevelSelection(container, options) {
    const theme = options.theme;
    const concepts = options.concepts || [];
    const levels = getPlayableLevels(options.levelConfigs)
      .filter(level => getConceptsByTheme(concepts, theme.id).length >= 4);
    let selectedLevel = levels.find(level => level.level === options.selectedLevel) || levels[0] || null;

    container.innerHTML = `
      <section class="selection-screen" aria-labelledby="level-selection-title">
        <header class="selection-header">
          <h1 id="level-selection-title">Escolha um nível</h1>
          <p class="selection-subtitle"></p>
        </header>
        <div id="level-options" class="level-options" role="radiogroup" aria-label="Níveis disponíveis"></div>
        <div id="level-dictionary"></div>
        <div class="selection-settings">
          <button type="button" class="btn-action" id="time-limit-toggle" aria-describedby="time-limit-note"></button>
          <p id="time-limit-note" class="selection-note">Tempo por rodada: começa ao virar a primeira carta e vale só nos modos competitivos (Duelo e Equipes). No Treino nunca há cronômetro.</p>
          <span id="time-limit-status" class="sr-only" aria-live="polite"></span>
        </div>
        <div class="selection-actions">
          <button type="button" class="btn-action" id="change-theme">Trocar tema</button>
          <button type="button" class="btn-action btn-primary" id="start-level">Iniciar nível</button>
        </div>
      </section>
    `;

    const group = container.querySelector('#level-options');
    const subtitle = container.querySelector('.selection-subtitle');
    const dictionary = container.querySelector('#level-dictionary');
    const changeThemeButton = container.querySelector('#change-theme');
    const startButton = container.querySelector('#start-level');
    const levelButtons = [];
    subtitle.textContent = `${theme.nome} — ${getConceptsByTheme(concepts, theme.id).length} conceitos`;

    function updateSelectedLevel(level, shouldNotify) {
      if (!level) return;
      selectedLevel = level;
      levelButtons.forEach(({ button, item }) => {
        const isSelected = item.level === selectedLevel.level;
        button.setAttribute('aria-checked', String(isSelected));
        button.tabIndex = isSelected ? 0 : -1;
        button.classList.toggle('is-selected', isSelected);
      });
      startButton.textContent = `Iniciar nível ${level.level}`;
      if (shouldNotify && options.onSelect) options.onSelect(level.level);
    }

    levels.forEach(level => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'level-option';
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.tabIndex = -1;

      const title = document.createElement('span');
      title.className = 'level-name';
      title.textContent = `Nível ${level.level}: ${level.nome}`;
      const record = options.getLevelProgress
        ? options.getLevelProgress(level.level)
        : { bestStars: 0, history: [] };
      const stars = document.createElement('span');
      stars.className = 'level-stars';
      stars.setAttribute('aria-label', `${record.bestStars || 0} estrelas de melhor resultado`);
      stars.textContent = `${'★'.repeat(record.bestStars || 0)}${'☆'.repeat(3 - (record.bestStars || 0))}`;
      const attempts = document.createElement('span');
      attempts.className = 'level-attempt-history';
      attempts.textContent = `${(record.history || []).length} partidas registradas`;

      button.append(title, stars, attempts);
      const entry = { button, item: level };
      levelButtons.push(entry);
      button.addEventListener('click', () => updateSelectedLevel(level, true));
      button.addEventListener('keydown', event => {
        const enabledButtons = levelButtons.map(item => item.button);
        const index = enabledButtons.indexOf(button);
        selectWithArrowKeys(event, enabledButtons, index, nextButton => {
          const nextLevel = levels[enabledButtons.indexOf(nextButton)];
          updateSelectedLevel(nextLevel, true);
        });
      });
      group.appendChild(button);
    });

    setupTimeLimitToggle(container, options);

    changeThemeButton.addEventListener('click', () => {
      if (options.onChangeTheme) options.onChangeTheme();
    });
    startButton.disabled = !selectedLevel;
    startButton.addEventListener('click', () => {
      if (selectedLevel && options.onStart) options.onStart(selectedLevel.level);
    });
    renderDictionary(dictionary, theme, concepts, options.progress);
    updateSelectedLevel(selectedLevel, false);
    const selectedLevelButton = selectedLevel && levelButtons.find(entry => entry.item.level === selectedLevel.level);
    if (selectedLevelButton) selectedLevelButton.button.focus();
  }

  function clear(container) {
    container.innerHTML = '';
    if (Array.isArray(container.children)) container.children.length = 0;
  }

  function element(tag, text, attrs) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    Object.keys(attrs || {}).forEach(function(name) {
      const value = attrs[name];
      if (name === 'checked' || name === 'disabled' || name === 'hidden') node[name] = Boolean(value);
      else if (name === 'value') node.value = value;
      else node.setAttribute(name, value);
    });
    return node;
  }

  const SHAPE_CLASSES = Object.freeze({
    circle: 'shape-circulo',
    square: 'shape-quadrado',
    triangle: 'shape-triangulo'
  });
  const COLOR_CLASSES = Object.freeze({
    '#2563eb': 'marker-color-blue',
    '#dc2626': 'marker-color-red',
    '#16a34a': 'marker-color-green',
    '#ca8a04': 'marker-color-yellow',
    '#9333ea': 'marker-color-purple',
    '#0891b2': 'marker-color-cyan'
  });
  const SHAPE_NAMES = Object.freeze({ circle: 'círculo', square: 'quadrado', triangle: 'triângulo' });
  const COLOR_NAMES = Object.freeze({
    '#2563eb': 'azul', '#dc2626': 'vermelho', '#16a34a': 'verde',
    '#ca8a04': 'amarelo', '#9333ea': 'roxo', '#0891b2': 'ciano'
  });

  function addLabel(container, text, control) {
    const label = element('label', text);
    if (control.id) label.setAttribute('for', control.id);
    label.appendChild(control);
    container.appendChild(label);
    return label;
  }

  function participantMarker(participant) {
    const shape = SHAPE_CLASSES[participant.shape] || SHAPE_CLASSES.circle;
    const color = COLOR_CLASSES[participant.color] || COLOR_CLASSES['#2563eb'];
    return element('span', '', {
      class: 'participant-marker ' + shape + ' ' + color,
      role: 'img',
      'aria-label': 'Marcador: ' + (SHAPE_NAMES[participant.shape] || SHAPE_NAMES.circle) + ' ' + (COLOR_NAMES[participant.color] || COLOR_NAMES['#2563eb'])
    });
  }

  function actionContainer(className) {
    return element('div', undefined, { class: className || 'selection-actions' });
  }

  function createHUD(container, options) {
    options = options || {};
    const onHint = options.onHint || function() {};
    const onRestart = options.onRestart || function() {};
    const onConfirmSignal = options.onConfirmSignal || function() {};
    clear(container);

    const header = element('header', undefined, {
      class: 'hud', role: 'region', 'aria-label': 'Painel de controle do jogo'
    });
    const title = element('div', undefined, { class: 'hud-title' });
    title.appendChild(element('span', '🎬', { 'aria-hidden': 'true' }));
    title.appendChild(element('span', 'Dicionário Vivo — ' + (options.themeName || 'Computação') + ' · Nível ' +
      (options.level || 1) + ': ' + (options.levelName || 'Conhecer')));
    header.appendChild(title);

    const stats = element('div', undefined, { class: 'hud-stats' });
    const attemptsBox = element('div', undefined, { class: 'hud-stat' });
    attemptsBox.appendChild(element('span', 'Tentativas', { class: 'hud-stat-label' }));
    const attemptsEl = element('span', '0', { class: 'hud-stat-value', id: 'hud-attempts' });
    attemptsBox.appendChild(attemptsEl);
    const matchesBox = element('div', undefined, { class: 'hud-stat' });
    matchesBox.appendChild(element('span', 'Pares', { class: 'hud-stat-label' }));
    const matchesEl = element('span', '0 / ' + (options.totalPairs || 6), {
      class: 'hud-stat-value', id: 'hud-matches'
    });
    matchesBox.appendChild(matchesEl);
    stats.appendChild(attemptsBox);
    stats.appendChild(matchesBox);

    const timerEl = element('div', undefined, {
      class: 'hud-stat hud-timer', id: 'hud-timer', hidden: true
    });
    timerEl.appendChild(element('span', 'Tempo', { class: 'hud-stat-label' }));
    const timerVisual = element('span', undefined, { class: 'timer-visual', 'aria-hidden': 'true' });
    const timerRing = element('svg', undefined, {
      class: 'timer-ring', viewBox: '0 0 36 36', width: '36', height: '36', focusable: 'false'
    });
    timerRing.appendChild(element('circle', undefined, { class: 'timer-ring-bg', cx: '18', cy: '18', r: '16' }));
    timerRing.appendChild(element('circle', undefined, { class: 'timer-ring-fg', cx: '18', cy: '18', r: '16' }));
    timerVisual.appendChild(timerRing);
    const timerBar = element('span', undefined, { class: 'timer-bar' });
    timerBar.appendChild(element('span', undefined, { class: 'timer-bar-fill' }));
    timerVisual.appendChild(timerBar);
    const timerCount = element('span', '0', { class: 'timer-count', id: 'timer-count' });
    timerVisual.appendChild(timerCount);
    timerEl.appendChild(timerVisual);
    stats.appendChild(timerEl);
    header.appendChild(stats);

    const actions = element('div', undefined, { class: 'hud-actions' });
    const changeThemeBtn = element('button', 'Trocar tema', {
      type: 'button', class: 'btn-action', id: 'btn-change-theme'
    });
    const changeLevelBtn = element('button', 'Trocar nível', {
      type: 'button', class: 'btn-action', id: 'btn-change-level'
    });
    const hintBtn = element('button', undefined, {
      type: 'button', class: 'btn-action', id: 'btn-hint', 'aria-label': 'Pedir dica de um par'
    });
    hintBtn.appendChild(element('img', undefined, {
      src: 'assets/ui/lampada.svg', alt: '', 'aria-hidden': 'true', style: 'width:20px;height:20px;'
    }));
    hintBtn.appendChild(element('span', 'Dica'));
    const restartBtn = element('button', 'Reiniciar', {
      type: 'button', class: 'btn-action', id: 'btn-restart', 'aria-label': 'Reiniciar partida'
    });
    actions.appendChild(changeThemeBtn);
    actions.appendChild(changeLevelBtn);
    actions.appendChild(hintBtn);
    let signalBtn = null;
    if (options.mode === 'equipes') {
      signalBtn = element('button', 'Sinalizamos ✔', {
        type: 'button', class: 'btn-action', 'data-action': 'confirm-signal'
      });
      signalBtn.hidden = options.modeState ? !Boolean(options.modeState.requireSignal) : false;
      signalBtn.addEventListener('click', onConfirmSignal);
      actions.appendChild(signalBtn);
    }
    actions.appendChild(restartBtn);
    header.appendChild(actions);
    container.appendChild(header);

    const feedbackEl = element('div', '', {
      id: 'feedback-region', class: 'feedback-banner', role: 'status', 'aria-live': 'polite'
    });
    const modeStateEl = element('div', '', { class: 'hud-mode-state', role: 'status', 'aria-live': 'polite' });
    const scoreboardEl = element('div', undefined, { class: 'participant-scoreboard' });
    container.appendChild(feedbackEl);
    const timerSr = element('span', '', { id: 'timer-sr', class: 'sr-only', 'aria-live': 'polite' });
    container.appendChild(timerSr);
    container.appendChild(modeStateEl);
    container.appendChild(scoreboardEl);

    changeThemeBtn.addEventListener('click', options.onChangeTheme || function() {});
    changeLevelBtn.addEventListener('click', options.onChangeLevel || function() {});
    hintBtn.addEventListener('click', onHint);
    restartBtn.addEventListener('click', onRestart);
    let feedbackTimeout = null;

    function updateStats(attempts, matches, totalPairs) {
      attemptsEl.textContent = String(attempts);
      matchesEl.textContent = matches + ' / ' + totalPairs;
    }

    function setFeedback(message, type, durationMs) {
      durationMs = durationMs === undefined ? 2500 : durationMs;
      if (feedbackTimeout) clearTimeout(feedbackTimeout);
      feedbackEl.textContent = message;
      feedbackEl.className = 'feedback-banner';
      if (type === 'ok') feedbackEl.classList.add('feedback-ok');
      else if (type === 'soft') feedbackEl.classList.add('feedback-soft');
      if (durationMs > 0) {
        feedbackTimeout = setTimeout(function() {
          feedbackEl.textContent = '';
          feedbackEl.className = 'feedback-banner';
        }, durationMs);
      }
    }

    function setHintDisabled(disabled) {
      hintBtn.disabled = disabled;
    }

    function showTimer(seconds) {
      timerEl.classList.remove('is-warn', 'is-low', 'is-running');
      timerEl.style.setProperty('--timer-dur', `${seconds}s`);
      timerCount.textContent = String(seconds);
      timerEl.hidden = false;
      void timerEl.offsetWidth;
      timerEl.classList.add('is-running');
      timerSr.textContent = '';
    }

    function setTimerCount(remainingSeconds) {
      timerCount.textContent = String(remainingSeconds);
      if (remainingSeconds <= 10) timerEl.classList.add('is-warn');
      else timerEl.classList.remove('is-warn');
      if (remainingSeconds <= 5) timerEl.classList.add('is-low');
      else timerEl.classList.remove('is-low');
    }

    function setTimerLevel(remainingSeconds) {
      timerSr.textContent = `Restam ${remainingSeconds} segundos.`;
    }

    // Pausa a animação do anel enquanto o vídeo ampliado está aberto.
    function pauseTimer() {
      if (timerEl) timerEl.classList.add('is-paused');
    }

    function resumeTimer() {
      if (timerEl) timerEl.classList.remove('is-paused');
    }

    function hideTimer() {
      if (!timerEl) return;
      timerEl.classList.remove('is-warn', 'is-low', 'is-running', 'is-paused');
      timerEl.hidden = true;
      timerSr.textContent = '';
    }

    function updateModeState(state) {
      state = state || {};
      const participants = state.participants || [];
      const activeIndex = Number(state.activeIndex) || 0;
      const active = participants[activeIndex];
      if (signalBtn) signalBtn.hidden = !Boolean(state.requireSignal);
      if (!active) {
        if (modeStateEl.textContent) modeStateEl.textContent = '';
        clear(scoreboardEl);
        return;
      }

      let message = 'Vez de ' + active.name + '. Pontuação: ' + active.score + '.';
      if (state.requireSignal) {
        message += state.hasSignaled || state.signalConfirmed
          ? ' Sinal confirmado.'
          : ' Confirme o sinal antes de jogar.';
      }
      if (modeStateEl.textContent !== message) modeStateEl.textContent = message;
      clear(scoreboardEl);
      participants.forEach(function(participant, index) {
        const row = element('div', undefined, {
          class: 'participant-score-row' + (index === activeIndex ? ' is-active' : '')
        });
        row.appendChild(participantMarker(participant));
        row.appendChild(element('span', participant.name, { class: 'participant-name' }));
        row.appendChild(element('span', 'Pontuação: ' + participant.score, { class: 'participant-score' }));
        if (index === activeIndex) row.appendChild(element('span', 'Sua vez', { class: 'participant-turn' }));
        scoreboardEl.appendChild(row);
      });
    }

    if (options.modeState) updateModeState(options.modeState);
    return {
      updateStats,
      setFeedback,
      setHintDisabled,
      updateModeState,
      showTimer,
      setTimerCount,
      setTimerLevel,
      pauseTimer,
      resumeTimer,
      hideTimer
    };
  }

  function showVictoryModal(container, options) {
    const stars = options.stars || 1;
    const attempts = options.attempts || 0;
    const onPlayAgain = options.onPlayAgain || function() {};
    const onChangeLevel = options.onChangeLevel || function() {};
    const onChangeTheme = options.onChangeTheme || function() {};
    const starsStr = '⭐'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'modal-victory-title');
    overlay.innerHTML = `
      <div class="modal-content">
        <h2 id="modal-victory-title" class="modal-title">Episódio Concluído!</h2>
        <div class="modal-stars" aria-label="Avaliação: ${stars} estrelas de 3">${starsStr}</div>
        <div class="modal-stats">
          <p>Você encontrou todos os pares em <strong>${attempts}</strong> tentativas.</p>
        </div>
        <div class="modal-actions modal-actions-stack">
          <button type="button" class="btn-action btn-primary" id="btn-play-again">Jogar novamente</button>
          <button type="button" class="btn-action" id="btn-victory-level">Escolher nível</button>
          <button type="button" class="btn-action" id="btn-victory-theme">Trocar tema</button>
        </div>
      </div>
    `;

    const actions = [
      [overlay.querySelector('#btn-play-again'), onPlayAgain],
      [overlay.querySelector('#btn-victory-level'), onChangeLevel],
      [overlay.querySelector('#btn-victory-theme'), onChangeTheme]
    ];
    actions.forEach(([button, callback]) => {
      button.addEventListener('click', function() {
        overlay.remove();
        callback();
      });
    });

    container.appendChild(overlay);
    actions[0][0].focus();
  }

  function showModeSelection(container, options) {
    options = options || {};
    clear(container);
    container.classList.add('selection-screen');
    const header = element('header', undefined, { class: 'selection-header' });
    header.appendChild(element('h1', 'Escolha o modo de jogo'));
    container.appendChild(header);
    const actions = actionContainer();
    [['treino', 'Treino'], ['duelo', 'Duelo'], ['equipes', 'Equipes']].forEach(function(item) {
      const button = element('button', item[1], { type: 'button', class: 'btn-action', 'data-mode': item[0] });
      button.addEventListener('click', function() {
        (options.onSelectMode || function() {})(item[0]);
      });
      actions.appendChild(button);
    });
    const settingsButton = element('button', 'Configurações', {
      type: 'button', class: 'btn-action', 'data-action': 'settings'
    });
    settingsButton.addEventListener('click', options.onOpenSettings || function() {});
    actions.appendChild(settingsButton);
    container.appendChild(actions);
    const firstModeButton = actions.querySelector('button[data-mode]');
    if (firstModeButton) firstModeButton.focus();
  }

  function showModeSetup(container, options) {
    options = options || {};
    const mode = options.mode === 'equipes' ? 'equipes' : 'duelo';
    const isTeams = mode === 'equipes';
    const shapes = ['circle', 'square', 'triangle'];
    const colors = ['#2563eb', '#dc2626', '#16a34a', '#ca8a04', '#9333ea', '#0891b2'];
    function defaultParticipant(index) {
      return {
        name: (isTeams ? 'Equipe ' : 'Jogador ') + (index + 1),
        shape: shapes[index % shapes.length],
        color: colors[index % colors.length]
      };
    }
    let participants = [defaultParticipant(0), defaultParticipant(1)];
    clear(container);
    container.classList.add('selection-screen');
    const header = element('header', undefined, { class: 'selection-header' });
    header.appendChild(element('h1', isTeams ? 'Configurar equipes' : 'Configurar duelo'));
    container.appendChild(header);
    const list = element('div', undefined, { class: 'participants' });
    container.appendChild(list);

    function captureParticipants() {
      const names = list.querySelectorAll('input[data-participant-name]');
      const participantShapes = list.querySelectorAll('select[data-participant-shape]');
      const participantColors = list.querySelectorAll('select[data-participant-color]');
      participants = Array.prototype.map.call(names, function(input, index) {
        return {
          name: input.value,
          shape: participantShapes[index].value,
          color: participantColors[index].value
        };
      });
    }

    function renderParticipants() {
      clear(list);
      participants.forEach(function(participant, index) {
        const row = element('div', undefined, { class: 'participant-row' });
        const input = element('input', undefined, {
          type: 'text',
          'data-participant-name': String(index),
          value: participant.name
        });
        const shape = element('select', undefined, {
          'data-participant-shape': String(index),
          'aria-label': 'Forma do participante ' + (index + 1)
        });
        shapes.forEach(function(value) { shape.appendChild(element('option', value, { value })); });
        shape.value = participant.shape;
        const color = element('select', undefined, {
          'data-participant-color': String(index),
          'aria-label': 'Cor do participante ' + (index + 1)
        });
        colors.forEach(function(value) { color.appendChild(element('option', value, { value })); });
        color.value = participant.color;
        let marker = participantMarker({ shape: shape.value, color: color.value });
        row.appendChild(marker);
        function refreshMarker() {
          const replacement = participantMarker({ shape: shape.value, color: color.value });
          if (typeof row.replaceChild === 'function') row.replaceChild(replacement, marker);
          else {
            const markerIndex = row.children.indexOf(marker);
            if (markerIndex >= 0) row.children[markerIndex] = replacement;
            replacement.parentNode = row;
          }
          marker = replacement;
        }
        shape.addEventListener('change', refreshMarker);
        color.addEventListener('change', refreshMarker);
        addLabel(row, 'Nome ' + (index + 1), input);
        addLabel(row, 'Forma ' + (index + 1), shape);
        addLabel(row, 'Cor ' + (index + 1), color);
        list.appendChild(row);
      });
    }

    renderParticipants();
    if (isTeams) {
      const controls = element('div', undefined, { class: 'team-count-controls' });
      const remove = element('button', 'Remover equipe', {
        type: 'button', class: 'btn-action', 'data-action': 'remove-participant'
      });
      const add = element('button', 'Adicionar equipe', {
        type: 'button', class: 'btn-action', 'data-action': 'add-participant'
      });
      remove.addEventListener('click', function() {
        if (participants.length > 2) {
          captureParticipants();
          participants.pop();
          renderParticipants();
        }
      });
      add.addEventListener('click', function() {
        if (participants.length < 6) {
          captureParticipants();
          participants.push(defaultParticipant(participants.length));
          renderParticipants();
        }
      });
      controls.appendChild(remove);
      controls.appendChild(add);
      container.appendChild(controls);
    }

    let signal;
    if (isTeams) {
      signal = element('input', undefined, {
        type: 'checkbox', 'data-signal': 'true', checked: options.requireSignal !== false
      });
      addLabel(container, 'Exigir confirmação de sinal', signal);
    }
    const projector = element('input', undefined, {
      type: 'checkbox', 'data-projector-mode': 'true', checked: Boolean(options.projectorMode)
    });
    projector.addEventListener('change', function() {
      (options.onProjectorChange || function() {})(Boolean(projector.checked));
    });
    addLabel(container, 'Modo projetor', projector);

    const actions = actionContainer();
    const back = element('button', 'Voltar', { type: 'button', class: 'btn-action', 'data-action': 'back' });
    back.addEventListener('click', options.onBack || function() {});
    const start = element('button', 'Iniciar', {
      type: 'button', class: 'btn-action btn-primary', 'data-action': 'start'
    });
    start.addEventListener('click', function() {
      const names = list.querySelectorAll('input[data-participant-name]');
      const participantShapes = list.querySelectorAll('select[data-participant-shape]');
      const participantColors = list.querySelectorAll('select[data-participant-color]');
      const participants = Array.prototype.map.call(names, function(input, index) {
        return {
          id: (isTeams ? 't' : 'p') + (index + 1),
          name: input.value || ((isTeams ? 'Equipe ' : 'Jogador ') + (index + 1)),
          shape: participantShapes[index].value,
          color: participantColors[index].value
        };
      });
      (options.onStart || function() {})({
        mode,
        participants,
        requireSignal: isTeams ? Boolean(signal.checked) : false,
        projectorMode: Boolean(projector.checked)
      });
    });
    actions.appendChild(back);
    actions.appendChild(start);
    container.appendChild(actions);
    const firstNameInput = list.querySelector('input[data-participant-name]');
    if (firstNameInput) firstNameInput.focus();
  }

  function showSettings(container, options) {
    options = options || {};
    clear(container);
    container.classList.add('selection-screen');
    const header = element('header', undefined, { class: 'selection-header' });
    header.appendChild(element('h1', 'Configurações'));
    container.appendChild(header);
    const projector = element('input', undefined, {
      type: 'checkbox', 'data-projector-mode': 'true', checked: Boolean(options.projectorMode)
    });
    projector.addEventListener('change', function() {
      (options.onProjectorChange || function() {})(Boolean(projector.checked));
    });
    addLabel(container, 'Modo projetor', projector);

    const timerSettings = element('div', undefined, { class: 'selection-settings' });
    timerSettings.appendChild(element('button', undefined, {
      type: 'button', class: 'btn-action', id: 'time-limit-toggle', 'aria-describedby': 'time-limit-note'
    }));
    timerSettings.appendChild(element('p', 'Tempo por rodada: começa ao virar a primeira carta e vale só nos modos competitivos (Duelo e Equipes). No Treino nunca há cronômetro.', {
      id: 'time-limit-note', class: 'selection-note'
    }));
    timerSettings.appendChild(element('span', '', {
      id: 'time-limit-status', class: 'sr-only', 'aria-live': 'polite'
    }));
    container.appendChild(timerSettings);
    setupTimeLimitToggle(container, options);

    const actions = actionContainer();
    const back = element('button', 'Voltar', { type: 'button', class: 'btn-action', 'data-action': 'back' });
    back.addEventListener('click', options.onBack || function() {});
    actions.appendChild(back);
    container.appendChild(actions);
    projector.focus();
  }

  function showCompetitiveResultModal(container, options) {
    options = options || {};
    const result = options.result || { scores: {}, winnerIds: [], isTie: false };
    const participants = options.participants || result.participants || result.players ||
      Object.keys(result.scores || {}).map(function(id) { return { id, name: id }; });
    const overlay = element('div', undefined, {
      class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'competitive-result-title'
    });
    const content = element('div', undefined, { class: 'modal-content' });
    content.appendChild(element('h2', 'Resultado da partida', {
      id: 'competitive-result-title', class: 'modal-title'
    }));
    participants.forEach(function(participant) {
      const row = element('p', undefined, { class: 'participant-result-row' });
      row.appendChild(participantMarker(participant));
      row.appendChild(element('span', participant.name + ': ' + result.scores[participant.id], {
        class: 'participant-name'
      }));
      content.appendChild(row);
    });
    if (result.isTie) {
      content.appendChild(element('p', 'Empate!'));
    } else {
      const winnerId = (result.winnerIds || [])[0];
      const winner = participants.find(function(participant) { return participant.id === winnerId; });
      content.appendChild(element('p', 'Vencedor: ' + (winner ? winner.name : winnerId || '')));
    }
    const actions = actionContainer('modal-actions');
    const again = element('button', 'Jogar novamente', {
      type: 'button', class: 'btn-action btn-primary', 'data-action': 'play-again'
    });
    const choose = element('button', 'Escolher modo', {
      type: 'button', class: 'btn-action', 'data-action': 'choose-mode'
    });
    again.addEventListener('click', function() {
      overlay.remove();
      (options.onPlayAgain || function() {})();
    });
    choose.addEventListener('click', function() {
      overlay.remove();
      (options.onChooseMode || function() {})();
    });
    overlay.addEventListener('keydown', function(event) {
      if (event.key !== 'Tab') return;
      const targetIsAction = event.target === again || event.target === choose;
      if (!targetIsAction) {
        event.preventDefault();
        (event.shiftKey ? choose : again).focus();
      } else if (event.shiftKey && event.target === again) {
        event.preventDefault();
        choose.focus();
      } else if (!event.shiftKey && event.target === choose) {
        event.preventDefault();
        again.focus();
      }
    });
    actions.appendChild(again);
    actions.appendChild(choose);
    content.appendChild(actions);
    overlay.appendChild(content);
    container.appendChild(overlay);
    again.focus();
  }

  window.DVC_SCREENS = {
    getConceptsByTheme,
    getPlayableLevels,
    showThemeSelection,
    showLevelSelection,
    showModeSelection,
    showModeSetup,
    showSettings,
    createHUD,
    showVictoryModal,
    showCompetitiveResultModal
  };
})();
