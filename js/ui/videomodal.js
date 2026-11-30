/**
 * DVC_VIDEO_MODAL — Vídeo de Libras ampliado e centralizado (issue #3, RF-13/14/15/16/35/39/41).
 * Não mexe no estado da partida: quem chama decide o que pausar e o que retomar (onClose).
 * Sem áudio (RA-01); foco preso dentro do modal; Esc, botão "Fechar" e clique fora fecham.
 */
(function() {
  const RATES = [0.5, 0.75, 1]; // RF-14

  function normalizeRate(value) {
    const rate = Number(value);
    return RATES.indexOf(rate) !== -1 ? rate : 1;
  }

  function formatRate(rate) {
    return String(rate).replace('.', ',') + '×';
  }

  function open(container, options) {
    const opts = options || {};
    const palavra = opts.palavra || '';
    const returnFocusTo = opts.returnFocusTo || null;
    const onClose = opts.onClose || function() {};
    const onRateChange = opts.onRateChange || function() {};
    const dialogName = `Vídeo do sinal: ${palavra}`;
    let rate = normalizeRate(opts.playbackRate);
    let closed = false;

    function create(tagName, className) {
      const element = document.createElement(tagName);
      if (className) element.className = className;
      return element;
    }

    function createButton(className, text, ariaLabel) {
      const button = create('button', className);
      button.type = 'button';
      button.textContent = text;
      if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
      return button;
    }

    const overlay = create('div', 'modal-overlay video-modal-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', dialogName);

    const content = create('div', opts.projector ? 'video-modal-content is-projector' : 'video-modal-content');

    const word = create('h2', 'video-modal-word');
    word.textContent = palavra;

    const frame = create('div', 'video-modal-frame');
    frame.setAttribute('role', 'group');
    frame.setAttribute('aria-label', dialogName);
    frame.tabIndex = -1;

    const controls = create('div', 'video-modal-controls');
    const replayButton = createButton('btn-action video-modal-replay', 'Replay', `Replay do sinal de ${palavra}`);
    const speedGroup = create('div', 'video-speed');
    speedGroup.setAttribute('role', 'group');
    speedGroup.setAttribute('aria-label', 'Velocidade do vídeo');
    const closeButton = createButton('btn-action btn-primary video-modal-close', 'Fechar', `Fechar vídeo de ${palavra}`);

    let component = null;
    component = window.DVC_VIDEO.create({
      videoSrc: opts.videoSrc,
      palavra: palavra,
      onFallback: syncControls
    });
    frame.appendChild(component.element);

    const rateButtons = RATES.map(function(value) {
      const button = createButton('btn-action video-speed-btn', formatRate(value), `Velocidade ${formatRate(value)}`);
      button.addEventListener('click', function() {
        applyRate(value);
        onRateChange(value);
      });
      speedGroup.appendChild(button);
      return { value, button };
    });

    function applyRate(value) {
      rate = value;
      component.setPlaybackRate(rate);
      rateButtons.forEach(function(entry) {
        const selected = entry.value === rate;
        entry.button.setAttribute('aria-pressed', String(selected));
        entry.button.classList.toggle('is-selected', selected);
      });
    }

    // Sem vídeo carregável, mostra só o placeholder (RF-16): sem replay nem velocidade inúteis.
    function syncControls() {
      if (!component) return;
      const hasVideo = component.hasVideo();
      replayButton.hidden = !hasVideo;
      speedGroup.hidden = !hasVideo;
    }

    function focusables() {
      const speedButtons = speedGroup.hidden ? [] : rateButtons.map(entry => entry.button);
      return [replayButton].concat(speedButtons, [closeButton])
        .filter(button => !button.hidden && !button.disabled);
    }

    function onKeydown(event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab') return;

      const items = focusables();
      const index = items.indexOf(document.activeElement);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && (index === -1 || index === items.length - 1)) {
        event.preventDefault();
        items[0].focus();
      }
    }

    function close(closeOptions) {
      if (closed) return;
      closed = true;
      const silent = !!(closeOptions && closeOptions.silent);
      document.removeEventListener('keydown', onKeydown, true);
      component.pause();
      overlay.remove();
      if (silent) return;
      if (returnFocusTo && typeof returnFocusTo.focus === 'function') returnFocusTo.focus();
      onClose();
    }

    replayButton.addEventListener('click', function() { component.replay(); });
    closeButton.addEventListener('click', function() { close(); });
    overlay.addEventListener('click', function(event) {
      if (event.target === overlay) close(); // clique fora do conteúdo
    });
    document.addEventListener('keydown', onKeydown, true);

    controls.append(replayButton, speedGroup, closeButton);
    content.append(word, frame, controls);
    overlay.appendChild(content);
    container.appendChild(overlay);

    applyRate(rate);
    syncControls();
    component.play();
    frame.focus(); // foco no vídeo (não no botão: um Espaço solto fecharia o modal sem querer)

    return {
      element: overlay,
      close,
      isOpen: function() { return !closed; }
    };
  }

  window.DVC_VIDEO_MODAL = {
    RATES,
    normalizeRate,
    formatRate,
    open
  };
})();
