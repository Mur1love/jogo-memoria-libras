/**
 * DVC_TIMER — "Tempo de combinar" (RF-22), opcional e desligado por padrão.
 * Lógica pura: não toca em DOM, não emite som e nunca bloqueia cliques (RA-01, RA-13).
 * Pode ser pausado e retomado (ex.: enquanto o vídeo ampliado está aberto).
 */
(function() {
  const TIME_LIMIT_MIN = 0;   // 0 = desligado
  const TIME_LIMIT_MAX = 90;  // 1min 30
  const TIME_LIMIT_STEP = 5;  // passos do slider
  const MILESTONES = [15, 10, 5]; // segundos restantes anunciados ao leitor de tela

  function normalizeTimeLimit(value) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds <= TIME_LIMIT_MIN) return TIME_LIMIT_MIN;
    const limited = Math.min(seconds, TIME_LIMIT_MAX);
    return Math.round(limited / TIME_LIMIT_STEP) * TIME_LIMIT_STEP;
  }

  function formatTimeLimit(value) {
    const seconds = normalizeTimeLimit(value);
    if (seconds <= 0) return 'desligado';
    if (seconds < 60) return seconds + 's';
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return rest === 0 ? minutes + 'min' : minutes + 'min ' + rest + 's';
  }

  // O cronômetro existe em qualquer modo: basta o tempo estar ligado nas configurações.
  function isTimerActive(timeLimit) {
    return normalizeTimeLimit(timeLimit) > 0;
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
    TIME_LIMIT_MIN,
    TIME_LIMIT_MAX,
    TIME_LIMIT_STEP,
    normalizeTimeLimit,
    formatTimeLimit,
    isTimerActive,
    createRoundTimer
  };
})();
