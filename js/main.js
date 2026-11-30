/**
 * DVC — Ponto de Entrada Principal da Aplicação
 * Orquestra modos, seleção de tema/nível, partidas, persistência e navegação acessível.
 */
document.addEventListener('DOMContentLoaded', function() {
  const appContainer = document.getElementById('app');
  if (!appContainer) return;

  const store = window.DVC_STORE;
  let settings = store
    ? store.getSettings()
    : { revealDelay: 2500, conceptTheme: 'computacao', projectorMode: false };
  const themes = window.DVC_TEMAS || [];
  const availableThemes = themes.filter(theme =>
    window.DVC_SCREENS.getConceptsByTheme(window.DVC_CONCEITOS, theme.id).length >= 4
  );

  let currentTheme = availableThemes.some(theme => theme.id === settings.conceptTheme)
    ? settings.conceptTheme
    : (availableThemes[0] ? availableThemes[0].id : 'computacao');
  let currentLevel = 1;
  let currentMode = null;
  let competitiveConfig = null;
  if (store && settings.conceptTheme !== currentTheme) {
    settings = store.saveSettings({ conceptTheme: currentTheme });
  }

  let activeGame = null;
  let competitiveSession = null;
  let cardComponents = new Map();
  let mismatchTimeout = null;
  let mismatchDeadline = null;
  let mismatchRemainingMs = null;
  let victoryTimeout = null;
  let mismatchStartTime = 0;
  let hintTimeouts = new Set();
  let hud = null;
  let roundTimer = null;
  let roundSeconds = 0;
  let videoModal = null;
  let mismatchPausedByModal = false;
  const timerApi = window.DVC_TIMER;
  let hudContainer = null;
  let boardEl = null;
  let modalRoot = null;

  function applySettings() {
    if (settings.contrast === 'alto') document.documentElement.setAttribute('data-contrast', 'alto');
    if (settings.theme === 'claro') document.documentElement.setAttribute('data-theme', 'claro');
    document.documentElement.setAttribute('data-projector', String(Boolean(settings.projectorMode)));
  }

  function saveProjectorMode(enabled) {
    const projectorMode = Boolean(enabled);
    settings = store && store.saveSettings
      ? store.saveSettings({ projectorMode })
      : Object.assign({}, settings, { projectorMode });
    applySettings();
  }

  applySettings();

  function renderGameShell() {
    if (appContainer.classList) appContainer.classList.remove('selection-screen');
    appContainer.innerHTML = `
      <div id="hud-container"></div>
      <main class="board-container">
        <div id="board" class="board-grid" role="region" aria-label="Tabuleiro do Jogo da Memória"></div>
      </main>
      <div id="modal-root"></div>
    `;
    hudContainer = document.getElementById('hud-container');
    boardEl = document.getElementById('board');
    modalRoot = document.getElementById('modal-root');
  }

  function hudCall(method, argument) {
    if (hud && typeof hud[method] === 'function') hud[method](argument);
  }

  function stopRoundTimer() {
    if (roundTimer) roundTimer.stop();
  }

  function createRoundTimerForGame(game) {
    roundTimer = null;
    roundSeconds = 0;
    if (!timerApi || !timerApi.isTimerActive(settings.timeLimit, currentMode)) return;

    roundSeconds = timerApi.normalizeTimeLimit(settings.timeLimit);
    const gameTimer = timerApi.createRoundTimer({
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: handle => clearTimeout(handle),
      onStart: seconds => hudCall('showTimer', seconds),
      onTick: remaining => hudCall('setTimerCount', remaining),
      onMilestone: remaining => hudCall('setTimerLevel', remaining),
      onPause: () => hudCall('pauseTimer'),
      onResume: remaining => hudCall('resumeTimer', remaining),
      onStop: () => hudCall('hideTimer'),
      onExpire: () => {
        if (activeGame !== game || roundTimer !== gameTimer) return;
        hudCall('hideTimer');
        handleRoundExpire(game);
      }
    });
    roundTimer = gameTimer;
  }

  function handleRoundExpire(game) {
    if (!game || activeGame !== game) return;
    const unrevealed = typeof game.expirePending === 'function' ? game.expirePending() : null;
    (unrevealed || []).forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) {
        component.setShake(false);
        component.flip(false);
      }
    });
    if (hud) hud.setFeedback('Quase! Tente de novo.', 'soft', settings.revealDelay || 2500);
  }


  function clearMismatchTimer() {
    if (mismatchTimeout !== null) {
      clearTimeout(mismatchTimeout);
      mismatchTimeout = null;
    }
    mismatchDeadline = null;
    mismatchRemainingMs = null;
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
    mismatchRemainingMs = null;
    modal.close({ silent: true });
  }

  function clearGameView() {
    closeVideoModalSilently();
    stopRoundTimer();
    roundTimer = null;
    roundSeconds = 0;
    clearMismatchTimer();
    clearVictoryTimer();
    clearHintTimers();
    activeGame = null;
    competitiveSession = null;
    cardComponents.clear();
    if (boardEl) boardEl.innerHTML = '';
    if (hudContainer) hudContainer.innerHTML = '';
    if (modalRoot) modalRoot.innerHTML = '';
    hud = null;
  }

  function showThemeSelection() {
    clearGameView();
    if (appContainer.classList) appContainer.classList.remove('selection-screen');
    window.DVC_SCREENS.showThemeSelection(appContainer, {
      themes,
      concepts: window.DVC_CONCEITOS,
      selectedTheme: currentTheme,
      progress: store ? store.getProgress() : { discovered: [], mastered: [] },
      onSelect: function(themeId) {
        if (!availableThemes.some(theme => theme.id === themeId)) return;
        currentTheme = themeId;
        if (store) settings = store.saveSettings({ conceptTheme: themeId });
      },
      onContinue: function(themeId) {
        if (availableThemes.some(theme => theme.id === themeId) && currentTheme !== themeId) {
          currentTheme = themeId;
          if (store) settings = store.saveSettings({ conceptTheme: themeId });
        }
        showLevelSelection();
      }
    });
  }

  function saveTimeLimit(seconds) {
    if (store) settings = store.saveSettings({ timeLimit: seconds });
    else settings = Object.assign({}, settings, { timeLimit: seconds });
  }

  function showLevelSelection() {
    clearGameView();
    if (appContainer.classList) appContainer.classList.remove('selection-screen');
    const theme = themes.find(item => item.id === currentTheme) || availableThemes[0];
    if (!theme) {
      showThemeSelection();
      return;
    }
    window.DVC_SCREENS.showLevelSelection(appContainer, {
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
      onTimeLimitChange: saveTimeLimit,
      onChangeTheme: showThemeSelection,
      onStart: function(level) {
        currentLevel = level;
        startNewGame();
      }
    });
  }

  function updateCompetitiveHud() {
    if (!hud || !competitiveSession || !hud.updateModeState) return;
    hud.updateModeState(competitiveSession.getState());
  }

  function handleDismissMismatch(isAutomatic) {
    if (!activeGame) return;
    if (!isAutomatic && competitiveSession && !competitiveSession.canFlip()) return;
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

  function finishTrainingGame(completedGame, result) {
    clearVictoryTimer();
    const completedResult = { stars: result.stars, attempts: result.attempts };
    victoryTimeout = setTimeout(function() {
      victoryTimeout = null;
      if (activeGame !== completedGame) return;
      window.DVC_SCREENS.showVictoryModal(modalRoot, {
        stars: completedResult.stars,
        attempts: completedResult.attempts,
        onPlayAgain: startNewGame,
        onChangeLevel: showLevelSelection,
        onChangeTheme: showThemeSelection
      });
    }, 700);
  }

  function finishCompetitiveGame(completedGame, completedSession) {
    clearVictoryTimer();
    const completedResult = completedSession.getResult();
    const completedParticipants = completedSession.getState().participants;
    victoryTimeout = setTimeout(function() {
      victoryTimeout = null;
      if (activeGame !== completedGame || competitiveSession !== completedSession) return;
      window.DVC_SCREENS.showCompetitiveResultModal(modalRoot, {
        result: completedResult,
        participants: completedParticipants,
        onPlayAgain: startNewGame,
        onChooseMode: showModeSelection
      });
    }, 700);
  }

  function isOpenSignCard(cardData) {
    const state = activeGame.getState();
    if (state.status === 'finished') return false;
    const entry = (state.cards || []).find(item => item.data && item.data.cardId === cardData.cardId);
    return !!entry && entry.data.tipoFace === 'sinal' && (entry.isFlipped || entry.isMatched);
  }

  // Ao fechar: o foco já voltou para a carta; retoma o cronômetro e o desvirar automático.
  function handleVideoModalClosed() {
    videoModal = null;
    if (roundTimer) roundTimer.resume();
    if (mismatchPausedByModal && activeGame && activeGame.getState().status === 'checking') {
      const mismatchedGame = activeGame;
      const delay = mismatchRemainingMs === null ? (settings.revealDelay || 2500) : mismatchRemainingMs;
      mismatchDeadline = Date.now() + delay;
      mismatchTimeout = setTimeout(function() {
        if (activeGame === mismatchedGame) handleDismissMismatch(true);
      }, delay);
    }
    mismatchRemainingMs = null;
    mismatchPausedByModal = false;
  }

  // Carta de sinal já virada: abre o vídeo ampliado sem virar carta nem contar tentativa.
  function openSignModal(cardData) {
    if (!window.DVC_VIDEO_MODAL) return false;
    if (videoModal) return true;

    const component = cardComponents.get(cardData.cardId);
    if (roundTimer) roundTimer.pause();
    mismatchPausedByModal = mismatchTimeout !== null;
    const remainingMismatchMs = mismatchPausedByModal && mismatchDeadline !== null
      ? Math.max(0, mismatchDeadline - Date.now())
      : null;
    clearMismatchTimer();
    mismatchRemainingMs = remainingMismatchMs;

    videoModal = window.DVC_VIDEO_MODAL.open(modalRoot, {
      videoSrc: cardData.conceito.video,
      palavra: cardData.conceito.palavra,
      playbackRate: settings.playbackRate,
      projector: Boolean(settings.projectorMode),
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
    if (competitiveSession && !competitiveSession.canFlip()) return;

    const stateBefore = activeGame.getState();
    if (stateBefore.status === 'checking') {
      if (Date.now() - mismatchStartTime < 400) return;
      handleDismissMismatch(false);
    }

    const result = activeGame.flipCard(cardData.cardId);
    if (result.status === 'ignored') return;

    if (roundTimer) {
      if (result.status === 'flipped') roundTimer.start(roundSeconds);
      else roundTimer.stop();
    }

    if (competitiveSession) competitiveSession.consumeSignal();

    const component = cardComponents.get(cardData.cardId);
    if (component) component.flip(true);

    const state = activeGame.getState();
    if (hud) hud.updateStats(state.attempts, state.matchedPairs, state.totalPairs);

    if (result.status === 'match' || result.status === 'finished') {
      result.cards.forEach(card => {
        const matchedComponent = cardComponents.get(card.cardId);
        if (matchedComponent) matchedComponent.setMatched();
      });
      if (competitiveSession) {
        competitiveSession.resolvePair(true);
        updateCompetitiveHud();
      }
      if (hud) hud.setFeedback('Par encontrado!', 'ok', 1800);
      if (result.status === 'finished') {
        if (competitiveSession) finishCompetitiveGame(activeGame, competitiveSession);
        else finishTrainingGame(activeGame, result);
      }
    } else if (result.status === 'mismatch') {
      if (competitiveSession) {
        competitiveSession.resolvePair(false);
        updateCompetitiveHud();
      }
      mismatchStartTime = Date.now();
      result.cards.forEach(card => {
        const mismatchedComponent = cardComponents.get(card.cardId);
        if (mismatchedComponent) mismatchedComponent.setShake(true);
      });
      if (hud) hud.setFeedback('Quase! Tente de novo.', 'soft', settings.revealDelay || 2500);

      clearMismatchTimer();
      const mismatchedGame = activeGame;
      const mismatchDelay = settings.revealDelay || 2500;
      mismatchDeadline = Date.now() + mismatchDelay;
      mismatchTimeout = setTimeout(function() {
        if (activeGame === mismatchedGame) handleDismissMismatch(true);
      }, mismatchDelay);
    } else {
      updateCompetitiveHud();
    }
  }

  function handleHint() {
    if (!activeGame) return;
    const pair = activeGame.getHint();
    if (!pair) return;
    if (competitiveSession && !competitiveSession.consumeHint()) return;

    pair.forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) component.setHint(true);
    });
    if (competitiveSession && hud) {
      const state = competitiveSession.getState();
      hud.setHintDisabled(state.hintsRemaining === 0);
    }
    if (hud) hud.setFeedback('Observe as cartas iluminadas!', 'soft', 2000);

    const hintedGame = activeGame;
    const timeout = setTimeout(function() {
      hintTimeouts.delete(timeout);
      if (activeGame !== hintedGame) return;
      pair.forEach(card => {
        const component = cardComponents.get(card.cardId);
        if (component) component.setHint(false);
      });
    }, 2000);
    hintTimeouts.add(timeout);
  }

  function renderDeck(deck) {
    deck.forEach(cardData => {
      const component = window.DVC_CARD.create(cardData, onCardClick);
      cardComponents.set(cardData.cardId, component);
      boardEl.appendChild(component.element);
    });
    setupKeyboardGridNavigation();
    const firstCard = boardEl.querySelector('.card');
    if (firstCard) firstCard.focus();
  }

  function startNewGame() {
    clearGameView();
    const isCompetitive = currentMode === 'duelo' || currentMode === 'equipes';
    if (isCompetitive && !competitiveConfig) {
      showModeSelection();
      return;
    }

    const theme = themes.find(item => item.id === currentTheme);
    const seed = 'partida_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const rng = window.DVC_RNG.create(seed);
    const deck = window.DVC_DECK.buildLevel(currentLevel, window.DVC_CONCEITOS, rng, currentTheme);
    if (deck.length < 8) {
      showLevelSelection();
      return;
    }

    renderGameShell();
    if (isCompetitive) {
      competitiveSession = window.DVC_MODES.createSession({
        mode: competitiveConfig.mode,
        participants: competitiveConfig.participants,
        requireSignal: competitiveConfig.requireSignal
      });
    }
    activeGame = window.DVC_GAME.createSession({
      deck,
      theme: currentTheme,
      level: currentLevel,
      revealTimeMs: settings.revealDelay || 2500
    });

    const levelConfig = window.DVC_DECK.CONFIG_NIVEIS[currentLevel];
    const hudOptions = {
      totalPairs: Math.floor(deck.length / 2),
      themeName: theme ? theme.nome : currentTheme,
      level: currentLevel,
      levelName: levelConfig ? levelConfig.nome : 'Conhecer',
      onHint: handleHint,
      onRestart: startNewGame,
      onChangeTheme: showThemeSelection,
      onChangeLevel: showLevelSelection
    };
    if (isCompetitive) {
      hudOptions.mode = currentMode;
      hudOptions.modeState = competitiveSession.getState();
      hudOptions.onConfirmSignal = function() {
        if (!competitiveSession) return;
        competitiveSession.confirmSignal();
        updateCompetitiveHud();
      };
    }
    hud = window.DVC_SCREENS.createHUD(hudContainer, hudOptions);
    createRoundTimerForGame(activeGame);
    renderDeck(deck);
  }

  function startCompetitiveSetup(config) {
    if (!config || (config.mode !== 'duelo' && config.mode !== 'equipes')) return;
    currentMode = config.mode;
    competitiveConfig = Object.assign({}, config, {
      participants: (config.participants || []).map(participant => Object.assign({}, participant))
    });
    if (config.projectorMode !== undefined && Boolean(settings.projectorMode) !== Boolean(config.projectorMode)) {
      saveProjectorMode(config.projectorMode);
    }
    showThemeSelection();
  }

  function showModeSelection() {
    clearGameView();
    currentMode = null;
    competitiveConfig = null;
    window.DVC_SCREENS.showModeSelection(appContainer, {
      onSelectMode: function(mode) {
        if (mode === 'treino') {
          currentMode = 'treino';
          competitiveConfig = null;
          showThemeSelection();
          return;
        }
        if (mode !== 'duelo' && mode !== 'equipes') return;
        window.DVC_SCREENS.showModeSetup(appContainer, {
          mode,
          projectorMode: Boolean(settings.projectorMode),
          onProjectorChange: saveProjectorMode,
          onBack: showModeSelection,
          onStart: startCompetitiveSetup
        });
      },
      onOpenSettings: function() {
        window.DVC_SCREENS.showSettings(appContainer, {
          projectorMode: Boolean(settings.projectorMode),
          onProjectorChange: saveProjectorMode,
          timeLimit: settings.timeLimit,
          onTimeLimitChange: saveTimeLimit,
          onBack: showModeSelection
        });
      }
    });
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

  showModeSelection();
});
