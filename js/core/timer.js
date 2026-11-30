/**
 * DVC_TIMER — "Tempo de combinar" (RF-22), opcional e só para modos competitivos.
 * Lógica pura: não toca em DOM, não emite som e nunca bloqueia cliques (RA-01, RA-13, RF-18).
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
    const onStart = opts.onStart || function() {};
    const onMilestone = opts.onMilestone || function() {};
    const onTick = opts.onTick || function() {};
    const onExpire = opts.onExpire || function() {};
    const onStop = opts.onStop || function() {};

    let handles = [];
    let running = false;

    function clearHandles() {
      handles.forEach(handle => cancel(handle));
      handles = [];
    }

    function start(seconds) {
      clearHandles(); // iniciar de novo reinicia a contagem (terceira carta)
      running = true;
      onStart(seconds);

      handles.push(schedule(function() {
        clearHandles();
        running = false;
        onExpire();
      }, seconds * 1000));

      // Contagem visível: um tick por segundo com os segundos restantes.
      for (let elapsed = 1; elapsed < seconds; elapsed++) {
        handles.push(schedule(function() {
          if (running) onTick(seconds - elapsed);
        }, elapsed * 1000));
      }

      MILESTONES.filter(m => m < seconds).forEach(function(m) {
        handles.push(schedule(function() {
          if (running) onMilestone(m);
        }, (seconds - m) * 1000));
      });
    }

    function stop() {
      if (!running) return;
      clearHandles();
      running = false;
      onStop();
    }

    return {
      start,
      stop,
      isRunning: function() { return running; }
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
