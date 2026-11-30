/**
 * DVC — Ponto de Entrada Principal da Aplicação
 * Orquestra seleção de tema/nível, partidas, persistência e navegação acessível.
 */
document.addEventListener('DOMContentLoaded', function() {
  const appContainer = document.getElementById('app');
  if (!appContainer) return;

  const store = window.DVC_STORE;
  let settings = store ? store.getSettings() : { revealDelay: 2500, conceptTheme: 'computacao' };

  if (settings.contrast === 'alto') {
    document.documentElement.setAttribute('data-contrast', 'alto');
  }
  if (settings.theme === 'claro') {
    document.documentElement.setAttribute('data-theme', 'claro');
  }

  appContainer.innerHTML = `
    <div id="screen-container"></div>
    <div id="hud-container" hidden></div>
    <main class="board-container" hidden>
      <div id="board" class="board-grid" role="region" aria-label="Tabuleiro do Jogo da Memória"></div>
    </main>
    <div id="modal-root"></div>
  `;

  const screenContainer = document.getElementById('screen-container');
  const hudContainer = document.getElementById('hud-container');
  const boardContainer = appContainer.querySelector('.board-container');
  const boardEl = document.getElementById('board');
  const modalRoot = document.getElementById('modal-root');
  const themes = window.DVC_TEMAS || [];
  const availableThemes = themes.filter(theme =>
    window.DVC_SCREENS.getConceptsByTheme(window.DVC_CONCEITOS, theme.id).length >= 4
  );

  let currentTheme = availableThemes.some(theme => theme.id === settings.conceptTheme)
    ? settings.conceptTheme
    : (availableThemes[0] ? availableThemes[0].id : 'computacao');
  let currentLevel = 1;
  if (store && settings.conceptTheme !== currentTheme) {
    settings = store.saveSettings({ conceptTheme: currentTheme });
  }

  let activeGame = null;
  let cardComponents = new Map();
  let mismatchTimeout = null;
  let victoryTimeout = null;
  let mismatchStartTime = 0;
  let hintTimeouts = new Set();
  let hud = null;
  let roundTimer = null;
  let roundSeconds = 0;
  let videoModal = null;
  let mismatchPausedByModal = false;
  const timerApi = window.DVC_TIMER;

  // Modo da partida. Hoje só existe o Treino (sem cronômetro, RF-18).
  // TEMPORÁRIO até a issue dos modos Duelo/Equipes (#4): ?modo=duelo ou ?modo=equipes
  // força o modo competitivo para poder ver o anel funcionando. Remover quando os modos existirem.
  function getGameMode() {
    const search = window.location && window.location.search;
    const match = search && /[?&]modo=(duelo|equipes)(&|$)/.exec(search);
    return match ? match[1] : 'treino';
  }

  function hudCall(method, arg) {
    if (hud && typeof hud[method] === 'function') hud[method](arg);
  }

  function stopRoundTimer() {
    if (roundTimer) roundTimer.stop();
  }

  // Tempo esgotado: mesmo caminho do "não combinou", sem texto punitivo (RA-15).
  function handleRoundExpire() {
    if (!activeGame) return;
    const unrevealed = typeof activeGame.expirePending === 'function' ? activeGame.expirePending() : null;
    (unrevealed || []).forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) {
        component.setShake(false);
        component.flip(false);
      }
    });
    if (hud) hud.setFeedback('Quase! Tente de novo.', 'soft', settings.revealDelay || 2500);
  }

  function createRoundTimerForGame() {
    roundTimer = null;
    roundSeconds = 0;
    if (!timerApi || !timerApi.isTimerActive(settings.timeLimit, getGameMode())) return;
    roundSeconds = timerApi.normalizeTimeLimit(settings.timeLimit);
    roundTimer = timerApi.createRoundTimer({
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: handle => clearTimeout(handle),
      onStart: seconds => hudCall('showTimer', seconds),
      onTick: remaining => hudCall('setTimerCount', remaining),
      onMilestone: remaining => hudCall('setTimerLevel', remaining),
      onPause: () => hudCall('pauseTimer'),
      onResume: remaining => hudCall('resumeTimer', remaining),
      onStop: () => hudCall('hideTimer'),
      onExpire: () => {
        hudCall('hideTimer');
        handleRoundExpire();
      }
    });
  }

  function setView(view) {
    screenContainer.hidden = view !== 'selection';
    hudContainer.hidden = view !== 'game';
    boardContainer.hidden = view !== 'game';
  }

  function clearMismatchTimer() {
    if (mismatchTimeout) {
      clearTimeout(mismatchTimeout);
      mismatchTimeout = null;
    }
  }

  function clearHintTimers() {
    hintTimeouts.forEach(timeout => clearTimeout(timeout));
    hintTimeouts.clear();
  }

  function clearVictoryTimer() {
    if (victoryTimeout !== null) {
      clearTimeout(victoryTimeout);
      victoryTimeout = null;
    }
  }

  // Fecha o vídeo ampliado sem devolver o foco nem retomar nada (a partida está saindo de cena).
  function closeVideoModalSilently() {
    if (!videoModal) return;
    const modal = videoModal;
    videoModal = null;
    mismatchPausedByModal = false;
    modal.close({ silent: true });
  }

  function clearGameView() {
    closeVideoModalSilently();
    stopRoundTimer();
    roundTimer = null;
    clearMismatchTimer();
    clearVictoryTimer();
    clearHintTimers();
    activeGame = null;
    cardComponents.clear();
    boardEl.innerHTML = '';
    hudContainer.innerHTML = '';
    modalRoot.innerHTML = '';
    hud = null;
  }

  function showThemeSelection() {
    clearGameView();
    setView('selection');
    window.DVC_SCREENS.showThemeSelection(screenContainer, {
      themes,
      concepts: window.DVC_CONCEITOS,
      selectedTheme: currentTheme,
      progress: store ? store.getProgress() : { discovered: [], mastered: [] },
      onSelect: function(themeId) {
        if (!availableThemes.some(theme => theme.id === themeId)) return;
        currentTheme = themeId;
        if (store) settings = store.saveSettings({ conceptTheme: themeId });
      },
      onContinue: showLevelSelection
    });
  }

  function showLevelSelection() {
    clearGameView();
    setView('selection');
    const theme = themes.find(item => item.id === currentTheme) || availableThemes[0];
    window.DVC_SCREENS.showLevelSelection(screenContainer, {
      theme,
      concepts: window.DVC_CONCEITOS,
      levelConfigs: window.DVC_DECK.CONFIG_NIVEIS,
      selectedLevel: currentLevel,
      progress: store ? store.getProgress() : { discovered: [], mastered: [] },
      getLevelProgress: function(level) {
        return store ? store.getLevelProgress(currentTheme, level) : { bestStars: 0, history: [] };
      },
      onSelect: function(level) {
        currentLevel = level;
      },
      timeLimit: settings.timeLimit,
      onTimeLimitChange: function(seconds) {
        if (store) settings = store.saveSettings({ timeLimit: seconds });
        else settings = Object.assign({}, settings, { timeLimit: seconds });
      },
      onChangeTheme: showThemeSelection,
      onStart: function(level) {
        currentLevel = level;
        startNewGame();
      }
    });
  }

  function handleDismissMismatch() {
    if (!activeGame) return;
    clearMismatchTimer();
    const unrevealed = activeGame.dismissMismatch();
    if (unrevealed) {
      unrevealed.forEach(card => {
        const component = cardComponents.get(card.cardId);
        if (component) {
          component.setShake(false);
          component.flip(false);
        }
      });
    }
    if (hud) hud.setFeedback('', '');
  }

  function isOpenSignCard(cardData) {
    const state = activeGame.getState();
    const entry = (state.cards || []).find(item => item.data && item.data.cardId === cardData.cardId);
    return !!entry && entry.data.tipoFace === 'sinal' && (entry.isFlipped || entry.isMatched);
  }

  // Ao fechar: o foco já voltou para a carta; retoma o cronômetro e o desvirar automático.
  function handleVideoModalClosed() {
    videoModal = null;
    if (roundTimer) roundTimer.resume();
    if (mismatchPausedByModal && activeGame && activeGame.getState().status === 'checking') {
      mismatchTimeout = setTimeout(handleDismissMismatch, settings.revealDelay || 2500);
    }
    mismatchPausedByModal = false;
  }

  // Carta de sinal já virada: abre o vídeo ampliado sem virar carta nem contar tentativa.
  function openSignModal(cardData) {
    if (!window.DVC_VIDEO_MODAL) return false;
    if (videoModal) return true;

    const component = cardComponents.get(cardData.cardId);
    if (roundTimer) roundTimer.pause();
    mismatchPausedByModal = mismatchTimeout !== null;
    clearMismatchTimer();

    videoModal = window.DVC_VIDEO_MODAL.open(modalRoot, {
      videoSrc: cardData.conceito.video,
      palavra: cardData.conceito.palavra,
      playbackRate: settings.playbackRate,
      projector: !!settings.projector,
      returnFocusTo: component ? component.element : null,
      onRateChange: function(rate) {
        if (store) settings = store.saveSettings({ playbackRate: rate });
        else settings = Object.assign({}, settings, { playbackRate: rate });
      },
      onClose: handleVideoModalClosed
    });
    return true;
  }

  function onCardClick(cardData) {
    if (!activeGame) return;
    if (isOpenSignCard(cardData) && openSignModal(cardData)) return;

    const stateBefore = activeGame.getState();
    if (stateBefore.status === 'checking') {
      if (Date.now() - mismatchStartTime < 400) return;
      handleDismissMismatch();
    }

    const result = activeGame.flipCard(cardData.cardId);
    if (result.status === 'ignored') return;

    // A primeira carta de um par inicia (ou reinicia) a contagem; qualquer outro
    // resultado (acerto, "quase" ou fim de jogo) a encerra.
    if (roundTimer) {
      if (result.status === 'flipped') roundTimer.start(roundSeconds);
      else roundTimer.stop();
    }

    const component = cardComponents.get(cardData.cardId);
    if (component) component.flip(true);

    const state = activeGame.getState();
    if (hud) hud.updateStats(state.attempts, state.matchedPairs, state.totalPairs);

    if (result.status === 'match') {
      result.cards.forEach(card => {
        const matchedComponent = cardComponents.get(card.cardId);
        if (matchedComponent) matchedComponent.setMatched();
      });
      if (hud) hud.setFeedback('Par encontrado!', 'ok', 1800);
    } else if (result.status === 'mismatch') {
      mismatchStartTime = Date.now();
      result.cards.forEach(card => {
        const mismatchedComponent = cardComponents.get(card.cardId);
        if (mismatchedComponent) mismatchedComponent.setShake(true);
      });
      if (hud) hud.setFeedback('Quase! Tente de novo.', 'soft', settings.revealDelay || 2500);

      clearMismatchTimer();
      mismatchTimeout = setTimeout(handleDismissMismatch, settings.revealDelay || 2500);
    } else if (result.status === 'finished') {
      result.cards.forEach(card => {
        const matchedComponent = cardComponents.get(card.cardId);
        if (matchedComponent) matchedComponent.setMatched();
      });
      if (hud) hud.setFeedback('Parabéns! Todos os conceitos encontrados!', 'ok', 3000);

      const completedGame = activeGame;
      clearVictoryTimer();
      victoryTimeout = setTimeout(function() {
        victoryTimeout = null;
        if (activeGame !== completedGame) return;
        closeVideoModalSilently();
        window.DVC_SCREENS.showVictoryModal(modalRoot, {
          stars: result.stars,
          attempts: result.attempts,
          onPlayAgain: startNewGame,
          onChangeLevel: showLevelSelection,
          onChangeTheme: showThemeSelection
        });
      }, 700);
    }
  }

  function handleHint() {
    if (!activeGame) return;
    const pair = activeGame.getHint();
    if (!pair) return;

    pair.forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) component.setHint(true);
    });
    if (hud) hud.setFeedback('Observe as cartas iluminadas!', 'soft', 2000);

    const timeout = setTimeout(function() {
      hintTimeouts.delete(timeout);
      pair.forEach(card => {
        const component = cardComponents.get(card.cardId);
        if (component) component.setHint(false);
      });
    }, 2000);
    hintTimeouts.add(timeout);
  }

  function startNewGame() {
    clearGameView();
    const theme = themes.find(item => item.id === currentTheme);
    const seed = 'partida_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const rng = window.DVC_RNG.create(seed);
    const deck = window.DVC_DECK.buildLevel(currentLevel, window.DVC_CONCEITOS, rng, currentTheme);
    if (deck.length < 8) {
      showLevelSelection();
      return;
    }

    setView('game');
    createRoundTimerForGame();
    activeGame = window.DVC_GAME.createSession({
      deck,
      theme: currentTheme,
      level: currentLevel,
      revealTimeMs: settings.revealDelay || 2500
    });

    const levelConfig = window.DVC_DECK.CONFIG_NIVEIS[currentLevel];
    hud = window.DVC_SCREENS.createHUD(hudContainer, {
      totalPairs: Math.floor(deck.length / 2),
      themeName: theme ? theme.nome : currentTheme,
      level: currentLevel,
      levelName: levelConfig ? levelConfig.nome : 'Conhecer',
      onHint: handleHint,
      onRestart: startNewGame,
      onChangeTheme: showThemeSelection,
      onChangeLevel: showLevelSelection
    });

    deck.forEach(cardData => {
      const component = window.DVC_CARD.create(cardData, onCardClick);
      cardComponents.set(cardData.cardId, component);
      boardEl.appendChild(component.element);
    });

    setupKeyboardGridNavigation();
    const firstCard = boardEl.querySelector('.card');
    if (firstCard) firstCard.focus();
  }

  function setupKeyboardGridNavigation() {
    const cards = Array.from(boardEl.querySelectorAll('.card'));
    if (!cards.length) return;

    cards.forEach((card, index) => {
      card.addEventListener('keydown', function(event) {
        const columns = window.innerWidth <= 768 ? 3 : 4;
        let targetIndex = null;

        if (event.key === 'ArrowRight') {
          targetIndex = (index + 1) % cards.length;
        } else if (event.key === 'ArrowLeft') {
          targetIndex = (index - 1 + cards.length) % cards.length;
        } else if (event.key === 'ArrowDown') {
          targetIndex = index + columns < cards.length ? index + columns : index % columns;
        } else if (event.key === 'ArrowUp') {
          targetIndex = index - columns >= 0 ? index - columns : cards.length - columns + (index % columns);
          if (targetIndex >= cards.length) targetIndex = cards.length - 1;
        }

        if (targetIndex !== null && cards[targetIndex]) {
          event.preventDefault();
          cards[targetIndex].focus();
        }
      });
    });
  }

  showThemeSelection();
});
