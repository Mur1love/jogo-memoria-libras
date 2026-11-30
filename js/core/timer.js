/**
 * DVC_TIMER — "Tempo de combinar" (RF-22), opcional e só para modos competitivos.
 * Lógica pura: não toca em DOM, não emite som e nunca bloqueia cliques (RA-01, RA-13, RF-18).
 * Pode ser pausado e retomado (ex.: enquanto o vídeo ampliado está aberto).
 */
(function() {
  const TIME_LIMIT_OPTIONS = [0, 15, 20, 25, 30]; // 0 = desligado (padrão)
  const MILESTONES = [15, 10, 5];                 // segundos restantes anunciados ao leitor de tela
  const COMPETITIVE_MODES = ['duelo', 'equipes']; // Treino nunca tem cronômetro (RF-18)

  function normalizeTimeLimit(value) {
    const seconds = Number(value);
    return TIME_LIMIT_OPTIONS.indexOf(seconds) !== -1 ? seconds : 0;
  }

  function nextTimeLimit(value) {
    const index = TIME_LIMIT_OPTIONS.indexOf(normalizeTimeLimit(value));
    return TIME_LIMIT_OPTIONS[(index + 1) % TIME_LIMIT_OPTIONS.length];
  }

  function formatTimeLimit(value) {
    const seconds = normalizeTimeLimit(value);
    return seconds > 0 ? seconds + 's' : 'desligado';
  }

  function isCompetitiveMode(mode) {
    return COMPETITIVE_MODES.indexOf(mode) !== -1;
  }

  // O cronômetro só existe se estiver ligado nas configurações E o modo for competitivo.
  function isTimerActive(timeLimit, mode) {
    return normalizeTimeLimit(timeLimit) > 0 && isCompetitiveMode(mode);
  }

  function createRoundTimer(options) {
    const opts = options || {};
    const schedule = opts.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null);
    const cancel = opts.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null);
    const now = opts.now || Date.now;
    const onStart = opts.onStart || function() {};
    const onTick = opts.onTick || function() {};
    const onMilestone = opts.onMilestone || function() {};
    const onExpire = opts.onExpire || function() {};
    const onStop = opts.onStop || function() {};
    const onPause = opts.onPause || function() {};
    const onResume = opts.onResume || function() {};

    let handles = [];
    let running = false;
    let paused = false;
    let endAt = 0;
    let remainingMs = 0;

    function clearHandles() {
      handles.forEach(handle => cancel(handle));
      handles = [];
    }

    // Agenda expiração, ticks (1 por segundo restante) e marcos a partir do tempo que falta.
    function arm(ms) {
      clearHandles();
      endAt = now() + ms;

      handles.push(schedule(function() {
        clearHandles();
        running = false;
        paused = false;
        onExpire();
      }, ms));

      for (let m = Math.ceil(ms / 1000) - 1; m >= 1; m--) {
        handles.push(schedule(function() {
          if (running && !paused) onTick(m);
        }, ms - m * 1000));
      }

      MILESTONES.forEach(function(m) {
        const delay = ms - m * 1000;
        if (delay > 0) {
          handles.push(schedule(function() {
            if (running && !paused) onMilestone(m);
          }, delay));
        }
      });
    }

    function start(seconds) {
      running = true;
      paused = false;
      onStart(seconds); // iniciar de novo reinicia a contagem (terceira carta)
      arm(seconds * 1000);
    }

    function stop() {
      if (!running) return;
      clearHandles();
      running = false;
      paused = false;
      onStop();
    }

    function pause() {
      if (!running || paused) return;
      remainingMs = Math.max(0, endAt - now());
      clearHandles();
      paused = true;
      onPause(Math.ceil(remainingMs / 1000));
    }

    function resume() {
      if (!running || !paused) return;
      paused = false;
      arm(remainingMs);
      onResume(Math.ceil(remainingMs / 1000));
    }

    return {
      start,
      stop,
      pause,
      resume,
      isRunning: function() { return running; },
      isPaused: function() { return paused; }
    };
  }

  window.DVC_TIMER = {
    TIME_LIMIT_OPTIONS,
    normalizeTimeLimit,
    nextTimeLimit,
    formatTimeLimit,
    isCompetitiveMode,
    isTimerActive,
    createRoundTimer
  };
})();
