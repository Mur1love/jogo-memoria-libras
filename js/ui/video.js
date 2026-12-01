/**
 * DVC_VIDEO — Componente de controle do player de vídeo e fallback resiliente
 * Respeita requisitos de acessibilidade (RA-01: zero som) e resiliência (RF-16: placeholder).
 */
(function() {
  function createVideoComponent(options) {
    const videoSrc = typeof options.videoSrc === 'string' ? options.videoSrc.trim() : '';
    const palavra = options.palavra || '';
    const onReplay = options.onReplay || function() {};
    const onFallback = options.onFallback || function() {};
    const container = document.createElement('div');
    container.className = 'card-video-wrapper';

    let videoEl = null;
    let replayBtn = null;
    let hasFallback = false;
    let isPlayable = false;
    let isCardOpen = false;
    let triedAlternative = false;

    function renderFallback() {
      if (hasFallback) return;
      hasFallback = true;
      isPlayable = false;

      const placeholder = document.createElement('div');
      placeholder.className = 'video-placeholder';

      const icon = document.createElement('img');
      icon.src = 'assets/ui/hands-placeholder.svg';
      icon.alt = '';
      icon.setAttribute('aria-hidden', 'true');

      const word = document.createElement('span');
      word.className = 'video-placeholder-word';
      word.textContent = palavra;

      const badge = document.createElement('span');
      badge.className = 'video-placeholder-badge';
      badge.textContent = 'Vídeo pendente';
      placeholder.append(icon, word, badge);
      container.replaceChildren(placeholder);
      onFallback();
    }

    function updateReplayAvailability() {
      if (!replayBtn || hasFallback) return;
      const isAvailable = isPlayable && isCardOpen;
      replayBtn.hidden = !isAvailable;
      replayBtn.tabIndex = isAvailable ? 0 : -1;
      if (isAvailable) replayBtn.removeAttribute('aria-hidden');
      else replayBtn.setAttribute('aria-hidden', 'true');
    }

    function setReplayAriaState(isOpen) {
      isCardOpen = isOpen;
      updateReplayAvailability();
    }

    function play() {
      if (!hasFallback && videoEl) {
        videoEl.currentTime = 0;
        const playPromise = videoEl.play();
        if (playPromise && playPromise.catch) playPromise.catch(() => {});
      }
    }

    function pause() {
      if (!hasFallback && videoEl) videoEl.pause();
    }

    function setPlaybackRate(rate) {
      if (!hasFallback && videoEl) {
        videoEl.defaultPlaybackRate = rate; // load() volta ao padrão; mantém a escolha
        videoEl.playbackRate = rate;
      }
    }

    function hasVideo() {
      return !hasFallback && !!videoEl;
    }

    function replay() {
      if (!hasFallback && videoEl) {
        videoEl.currentTime = 0;
        const playPromise = videoEl.play();
        if (playPromise && playPromise.catch) playPromise.catch(() => {});
      }
    }

    if (!videoSrc) {
      renderFallback();
    } else {
      videoEl = document.createElement('video');
      videoEl.className = 'card-video';
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.playsInline = true;
      videoEl.setAttribute('muted', '');
      videoEl.setAttribute('playsinline', '');
      videoEl.setAttribute('loop', '');
      videoEl.setAttribute('preload', 'metadata');
      videoEl.addEventListener('canplay', function() {
        isPlayable = true;
        updateReplayAvailability();
      });
      videoEl.addEventListener('error', function() {
        isPlayable = false;
        updateReplayAvailability();
        if (!triedAlternative) {
          triedAlternative = true;
          if (videoSrc.endsWith('.mp4')) {
            videoEl.src = videoSrc.replace(/\.mp4$/, '.MP4');
            videoEl.load();
            return;
          }
          if (videoSrc.endsWith('.MP4')) {
            videoEl.src = videoSrc.replace(/\.MP4$/, '.mp4');
            videoEl.load();
            return;
          }
        }
        renderFallback();
      });

      container.appendChild(videoEl);
      if (options.showReplay !== false) {
        replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'btn-card-replay';
        replayBtn.hidden = true;
        replayBtn.tabIndex = -1;
        replayBtn.setAttribute('aria-hidden', 'true');
        replayBtn.setAttribute('aria-label', `Repetir sinal de ${palavra}`);
        replayBtn.innerHTML = `<img src="assets/ui/replay.svg" alt="" aria-hidden="true">`;
        replayBtn.addEventListener('click', function(event) {
          event.stopPropagation();
          replay();
          onReplay();
        });
        container.appendChild(replayBtn);
      }
      videoEl.src = videoSrc;
    }

    return {
      element: container,
      videoElement: videoEl,
      play,
      pause,
      replay,
      setPlaybackRate,
      hasVideo,
      setReplayAriaState
    };
  }

  window.DVC_VIDEO = {
    create: createVideoComponent
  };
})();
