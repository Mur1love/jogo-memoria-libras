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

    const timerApi = window.DVC_TIMER;
    const timeToggle = container.querySelector('#time-limit-toggle');
    const timeStatus = container.querySelector('#time-limit-status');
    if (timeToggle && timerApi && options.onTimeLimitChange) {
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

  function createHUD(container, options) {
    const onHint = options.onHint || function() {};
    const onRestart = options.onRestart || function() {};

    container.innerHTML = `
      <header class="hud" role="region" aria-label="Painel de controle do jogo">
        <div class="hud-title">
          <span aria-hidden="true">🎬</span>
          <span>Dicionário Vivo — ${options.themeName || 'Computação'} · Nível ${options.level || 1}: ${options.levelName || 'Conhecer'}</span>
        </div>
        <div class="hud-stats">
          <div class="hud-stat">
            <span class="hud-stat-label">Tentativas</span>
            <span class="hud-stat-value" id="hud-attempts">0</span>
          </div>
          <div class="hud-stat">
            <span class="hud-stat-label">Pares</span>
            <span class="hud-stat-value" id="hud-matches">0 / ${options.totalPairs || 6}</span>
          </div>
          <div class="hud-stat hud-timer" id="hud-timer" hidden>
            <span class="hud-stat-label">Tempo</span>
            <span class="timer-visual" aria-hidden="true">
              <svg class="timer-ring" viewBox="0 0 36 36" width="36" height="36" focusable="false">
                <circle class="timer-ring-bg" cx="18" cy="18" r="16"></circle>
                <circle class="timer-ring-fg" cx="18" cy="18" r="16"></circle>
              </svg>
              <span class="timer-bar"><span class="timer-bar-fill"></span></span>
              <span class="timer-count" id="timer-count">0</span>
            </span>
          </div>
        </div>
        <div class="hud-actions">
          <button type="button" class="btn-action" id="btn-change-theme">Trocar tema</button>
          <button type="button" class="btn-action" id="btn-change-level">Trocar nível</button>
          <button type="button" class="btn-action" id="btn-hint" aria-label="Pedir dica de um par">
            <img src="assets/ui/lampada.svg" alt="" aria-hidden="true" style="width:20px;height:20px;">
            <span>Dica</span>
          </button>
          <button type="button" class="btn-action" id="btn-restart" aria-label="Reiniciar partida">
            <span>Reiniciar</span>
          </button>
        </div>
      </header>
      <div id="feedback-region" class="feedback-banner" role="status" aria-live="polite"></div>
      <span id="timer-sr" class="sr-only" aria-live="polite"></span>
    `;

    const attemptsEl = container.querySelector('#hud-attempts');
    const matchesEl = container.querySelector('#hud-matches');
    const feedbackEl = container.querySelector('#feedback-region');
    const hintBtn = container.querySelector('#btn-hint');
    const restartBtn = container.querySelector('#btn-restart');
    const timerEl = container.querySelector('#hud-timer');
    const timerSr = container.querySelector('#timer-sr');
    const timerCount = container.querySelector('#timer-count');
    container.querySelector('#btn-change-theme').addEventListener('click', options.onChangeTheme || function() {});
    container.querySelector('#btn-change-level').addEventListener('click', options.onChangeLevel || function() {});
    hintBtn.addEventListener('click', onHint);
    restartBtn.addEventListener('click', onRestart);

    let feedbackTimeout = null;

    function updateStats(attempts, matches, totalPairs) {
      if (attemptsEl) attemptsEl.textContent = String(attempts);
      if (matchesEl) matchesEl.textContent = `${matches} / ${totalPairs}`;
    }

    function setFeedback(message, type, durationMs = 2500) {
      if (!feedbackEl) return;
      if (feedbackTimeout) clearTimeout(feedbackTimeout);

      feedbackEl.textContent = message;
      feedbackEl.className = 'feedback-banner';

      if (type === 'ok') {
        feedbackEl.classList.add('feedback-ok');
      } else if (type === 'soft') {
        feedbackEl.classList.add('feedback-soft');
      }

      if (durationMs > 0) {
        feedbackTimeout = setTimeout(() => {
          feedbackEl.textContent = '';
          feedbackEl.className = 'feedback-banner';
        }, durationMs);
      }
    }

    function setHintDisabled(disabled) {
      if (hintBtn) hintBtn.disabled = disabled;
    }

    // Anel regressivo: preenchimento contínuo por CSS (sem piscar, RF-07); sem som (RA-01).
    function showTimer(seconds) {
      if (!timerEl) return;
      timerEl.classList.remove('is-warn', 'is-low', 'is-running');
      timerEl.style.setProperty('--timer-dur', `${seconds}s`);
      if (timerCount) timerCount.textContent = String(seconds);
      timerEl.hidden = false;
      void timerEl.offsetWidth; // força reflow para reiniciar a animação
      timerEl.classList.add('is-running');
      if (timerSr) timerSr.textContent = '';
    }

    // Número visível a cada segundo (aria-hidden: o leitor de tela só ouve os marcos) e cor por faixa.
    function setTimerCount(remainingSeconds) {
      if (!timerEl) return;
      if (timerCount) timerCount.textContent = String(remainingSeconds);
      timerEl.classList.toggle('is-warn', remainingSeconds <= 10);
      timerEl.classList.toggle('is-low', remainingSeconds <= 5);
    }

    // Só nos marcos (15, 10, 5 s) para não poluir o leitor de tela.
    function setTimerLevel(remainingSeconds) {
      if (!timerEl) return;
      if (timerSr) timerSr.textContent = `Restam ${remainingSeconds} segundos.`;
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
      if (timerSr) timerSr.textContent = '';
    }

    return { updateStats, setFeedback, setHintDisabled, showTimer, setTimerCount, setTimerLevel, pauseTimer, resumeTimer, hideTimer };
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

  window.DVC_SCREENS = {
    getConceptsByTheme,
    getPlayableLevels,
    showThemeSelection,
    showLevelSelection,
    createHUD,
    showVictoryModal
  };
})();
