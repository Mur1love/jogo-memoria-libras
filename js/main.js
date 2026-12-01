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
  let boardResizeObserver = null;
  let competitiveConfig = null;
  if (store && settings.conceptTheme !== currentTheme) {
    settings = store.saveSettings({ conceptTheme: currentTheme });
  }

  const MAX_HINTS = 2;
  let hintsLeft = MAX_HINTS;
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
  let boardColumns = 4;
  let boardPreferredColumns = 4;
  let layoutFrame = null;
  let seenSigns = []; // conceitos vistos na partida, na ordem em que apareceram

  // Reforço visual e tátil do tempo acabando (RA-01: nenhum som é emitido).
  function vibrate(pattern) {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try { navigator.vibrate(pattern); } catch (error) { /* vibração indisponível */ }
  }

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
    if (appContainer.classList) appContainer.classList.remove('selection-screen', 'menu-screen');
    if (appContainer.classList) appContainer.classList.add('game-screen');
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
    // O placar de equipes/duelo muda a altura do cabeçalho depois da primeira
    // medição: refaz a grade sempre que a área do tabuleiro muda de tamanho.
    if (typeof ResizeObserver === 'function' && boardEl.parentElement) {
      if (boardResizeObserver) boardResizeObserver.disconnect();
      boardResizeObserver = new ResizeObserver(scheduleBoardLayout);
      boardResizeObserver.observe(boardEl.parentElement);
    }
  }

  // Dimensiona a grade para caber na área disponível, sem rolagem.
  function updateBoardLayout() {
    if (!boardEl || !activeGame || !window.DVC_LAYOUT) return;
    const area = boardEl.parentElement;
    if (!area || typeof area.getBoundingClientRect !== 'function') return;
    const rect = area.getBoundingClientRect();
    const layout = window.DVC_LAYOUT.chooseBoardLayout(
      boardEl.children.length, rect.width, rect.height, boardPreferredColumns,
      true
    );
    if (!layout) return;

    boardColumns = layout.cols;
    boardEl.style.setProperty('--cols', String(layout.cols));
    boardEl.style.setProperty('--card-w', layout.cardWidth.toFixed(2) + 'px');
    boardEl.style.setProperty('--gap', layout.gap + 'px');
  }

  function scheduleBoardLayout() {
    if (layoutFrame || typeof requestAnimationFrame !== 'function') {
      updateBoardLayout();
      return;
    }
    layoutFrame = requestAnimationFrame(function() {
      layoutFrame = null;
      updateBoardLayout();
    });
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
    if (!timerApi || !timerApi.isTimerActive(settings.timeLimit)) return;

    roundSeconds = timerApi.normalizeTimeLimit(settings.timeLimit);
    const gameTimer = timerApi.createRoundTimer({
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: handle => clearTimeout(handle),
      onStart: seconds => hudCall('showTimer', seconds),
      onTick: remaining => hudCall('setTimerCount', remaining),
      onMilestone: remaining => {
        hudCall('setTimerLevel', remaining);
        // Últimos segundos: sinal tátil, já que o jogo não emite som (RA-01).
        if (remaining <= 5) vibrate([80, 60, 80]);
      },
      onPause: () => hudCall('pauseTimer'),
      onResume: remaining => hudCall('resumeTimer', remaining),
      onStop: () => hudCall('hideTimer'),
      onExpire: () => {
        if (activeGame !== game || roundTimer !== gameTimer) return;
        vibrate([160, 80, 160, 80, 240]);
        hudCall('expireTimer');
        handleRoundExpire(game);
      }
    });
    roundTimer = gameTimer;
  }

  function handleRoundExpire(game) {
    if (!game || activeGame !== game) return;
    hudCall('expireTimer');
    clearMismatchTimer();

    // O tempo é o prazo da partida inteira: quando acaba, a partida termina.
    const summary = typeof game.timeUp === 'function' ? game.timeUp() : null;
    const pending = (summary && summary.pending) || [];
    pending.forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) {
        component.setShake(false);
        component.flip(false);
      }
    });

    if (competitiveSession) {
      finishCompetitiveGame(activeGame, competitiveSession, { timedOut: true });
    } else {
      finishTimedOutGame(activeGame, summary);
    }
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
    if (appContainer.classList) appContainer.classList.remove('selection-screen', 'menu-screen');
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
      onBack: showModeSelection,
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
    if (appContainer.classList) appContainer.classList.remove('selection-screen', 'menu-screen');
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
    const completedSigns = seenSigns.slice();
    victoryTimeout = setTimeout(function() {
      victoryTimeout = null;
      if (activeGame !== completedGame) return;
      window.DVC_SCREENS.showVictoryModal(modalRoot, {
        stars: completedResult.stars,
        attempts: completedResult.attempts,
        signs: completedSigns,
        onPlayAgain: startNewGame,
        onChangeLevel: showLevelSelection,
        onChangeTheme: showThemeSelection,
        onReviewSigns: openSignReview
      });
    }, 700);
  }

  // Resumo dos sinais vistos na partida: um sinal por vez no vídeo ampliado.
  function openSignReview() {
    if (!window.DVC_VIDEO_MODAL || !seenSigns.length) return;
    window.DVC_VIDEO_MODAL.open(modalRoot, {
      signs: seenSigns.slice(),
      playbackRate: settings.playbackRate,
      onRateChange: function(rate) {
        if (store) settings = store.saveSettings({ playbackRate: rate });
        else settings = Object.assign({}, settings, { playbackRate: rate });
      }
    });
  }

  // Fim do tempo: a partida encerrou sem completar todos os pares (RF-22).
  function finishTimedOutGame(completedGame, summary) {
    clearVictoryTimer();
    const completedSummary = {
      matchedPairs: summary ? summary.matchedPairs : 0,
      totalPairs: summary ? summary.totalPairs : 0,
      attempts: summary ? summary.attempts : 0
    };
    const completedSigns = seenSigns.slice();
    victoryTimeout = setTimeout(function() {
      victoryTimeout = null;
      if (activeGame !== completedGame) return;
      window.DVC_SCREENS.showTimeoutModal(modalRoot, {
        matchedPairs: completedSummary.matchedPairs,
        totalPairs: completedSummary.totalPairs,
        attempts: completedSummary.attempts,
        signs: completedSigns,
        onPlayAgain: startNewGame,
        onChangeLevel: showLevelSelection,
        onChangeTheme: showThemeSelection,
        onReviewSigns: openSignReview
      });
    }, 700);
  }

  function registrarSinalVisto(conceito) {
    if (!conceito || !conceito.id) return;
    if (seenSigns.some(item => item.id === conceito.id)) return;
    seenSigns.push(conceito);
  }

  function finishCompetitiveGame(completedGame, completedSession, options) {
    clearVictoryTimer();
    const completedResult = completedSession.getResult();
    const completedParticipants = completedSession.getState().participants;
    const timedOut = Boolean(options && options.timedOut);
    victoryTimeout = setTimeout(function() {
      victoryTimeout = null;
      if (activeGame !== completedGame || competitiveSession !== completedSession) return;
      window.DVC_SCREENS.showCompetitiveResultModal(modalRoot, {
        result: completedResult,
        participants: completedParticipants,
        timedOut,
        signs: seenSigns.slice(),
        onPlayAgain: startNewGame,
        onChooseMode: showModeSelection,
        onReviewSigns: openSignReview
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
    if (competitiveSession && !competitiveSession.canFlip()) {
      // Equipes: a carta só vira depois que a equipe confirma o sinal.
      if (hud) hud.setFeedback('Primeiro a equipe sinaliza. Depois clique em "Sinalizamos ✔" e escolha a carta.', 'soft', 3500);
      const signalButton = typeof document.querySelector === 'function'
        ? document.querySelector('[data-action="confirm-signal"]') : null;
      if (signalButton && typeof signalButton.focus === 'function') signalButton.focus();
      return;
    }

    const stateBefore = activeGame.getState();
    if (stateBefore.status === 'checking') {
      if (Date.now() - mismatchStartTime < 400) return;
      handleDismissMismatch(false);
    }

    const result = activeGame.flipCard(cardData.cardId);
    if (result.status === 'ignored') return;

    registrarSinalVisto(cardData.conceito);

    // O tempo é o prazo da partida inteira: começa na primeira virada e não reinicia.
    if (roundTimer && !roundTimer.isRunning()) {
      roundTimer.start(roundSeconds);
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
    if (hintsLeft <= 0) return;
    if (competitiveSession && !competitiveSession.consumeHint()) return;
    hintsLeft -= 1;

    pair.forEach(card => {
      const component = cardComponents.get(card.cardId);
      if (component) component.setHint(true);
    });
    if (hud) {
      hud.setHintsRemaining(hintsLeft);
      const warning = hintsLeft === 1 ? ' Atenção: resta apenas 1 dica.'
        : hintsLeft === 0 ? ' Suas dicas acabaram.' : '';
      hud.setFeedback('Observe as cartas iluminadas!' + warning, 'soft', 2500);
    }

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
    updateBoardLayout();
  }

  function startNewGame() {
    clearGameView();
    seenSigns = []; // uma nova partida começa a lista de sinais vistos do zero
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
    boardPreferredColumns = (levelConfig && Number(levelConfig.colunas)) || 4;
    const hudOptions = {
      totalPairs: Math.floor(deck.length / 2),
      themeName: theme ? theme.nome : currentTheme,
      level: currentLevel,
      levelName: levelConfig ? levelConfig.nome : 'Conhecer',
      timeLimit: timerApi ? timerApi.normalizeTimeLimit(settings.timeLimit) : 0,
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
    hintsLeft = MAX_HINTS;
    if (hud) hud.setHintsRemaining(hintsLeft);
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
    const columns = boardColumns;

    cards.forEach((card, index) => {
      card.addEventListener('keydown', function(event) {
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

  let resizeFrame = null;
  window.addEventListener('resize', function() {
    if (typeof requestAnimationFrame !== 'function') {
      updateBoardLayout();
      return;
    }
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(function() {
      resizeFrame = null;
      updateBoardLayout();
    });
  });
});
