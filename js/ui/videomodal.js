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
    const signs = Array.isArray(opts.signs) && opts.signs.length ? opts.signs : null;
    const reviewing = Boolean(signs);
    let index = reviewing
      ? Math.min(Math.max(0, Number(opts.startIndex) || 0), signs.length - 1)
      : 0;
    const palavra = reviewing ? signs[index].palavra : (opts.palavra || '');
    const returnFocusTo = opts.returnFocusTo || (document && document.activeElement) || null;
    const onClose = opts.onClose || function() {};
    const onRateChange = opts.onRateChange || function() {};
    const dialogName = reviewing ? 'Resumo dos sinais da partida' : `Vídeo do sinal: ${palavra}`;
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
      videoSrc: reviewing ? signs[index].video : opts.videoSrc,
      palavra: reviewing ? signs[index].palavra : palavra,
      onFallback: syncControls
    });
    frame.appendChild(component.element);

    // Resumo dos sinais da partida: um sinal por vez, navegável pelas setas.
    let prevButton = null;
    let nextButton = null;
    let counter = null;
    let nav = null;
    if (reviewing) {
      nav = create('div', 'video-modal-nav');
      prevButton = createButton('btn-action video-modal-prev', '◀ Anterior', 'Sinal anterior');
      counter = create('span', 'video-modal-counter');
      nextButton = createButton('btn-action video-modal-next', 'Próximo ▶', 'Próximo sinal');
      word.setAttribute('aria-live', 'polite');
      prevButton.addEventListener('click', function() { showSign(index - 1); });
      nextButton.addEventListener('click', function() { showSign(index + 1); });
      nav.append(prevButton, counter, nextButton);
    }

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
      const navButtons = reviewing
        ? [prevButton, nextButton].filter(button => !button.disabled)
        : [];
      return [replayButton].concat(speedButtons, [closeButton], navButtons)
        .filter(button => !button.hidden && !button.disabled);
    }

    function onKeydown(event) {
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (reviewing) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          showSign(index + 1);
          return;
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          showSign(index - 1);
          return;
        }
      }
      if (event.key !== 'Tab') return;

      const items = focusables();
      const focusIndex = items.indexOf(document.activeElement);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && focusIndex <= 0) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && (focusIndex === -1 || focusIndex === items.length - 1)) {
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

    // Troca o sinal exibido: reconstrói o player e mantém a velocidade escolhida.
    function showSign(nextIndex) {
      if (!reviewing) return;
      const target = Math.min(Math.max(0, nextIndex), signs.length - 1);
      if (target === index) return; // já está nesse sinal: nada a recarregar
      index = target;
      if (component) component.pause();
      frame.replaceChildren();
      component = window.DVC_VIDEO.create({
        videoSrc: signs[index].video,
        palavra: signs[index].palavra,
        onFallback: syncControls
      });
      frame.appendChild(component.element);
      component.setPlaybackRate(rate);
      word.textContent = signs[index].palavra;
      counter.textContent = `${index + 1} de ${signs.length}`;
      prevButton.disabled = index === 0;
      nextButton.disabled = index === signs.length - 1;
      syncControls();
      component.play();
    }

    replayButton.addEventListener('click', function() { component.replay(); });
    closeButton.addEventListener('click', function() { close(); });
    overlay.addEventListener('click', function(event) {
      if (event.target === overlay) close(); // clique fora do conteúdo
    });
    document.addEventListener('keydown', onKeydown, true);

    controls.append(replayButton, speedGroup, closeButton);
    if (nav) content.append(counter ? word : word, frame, controls, nav);
    else content.append(word, frame, controls);
    overlay.appendChild(content);
    container.appendChild(overlay);

    applyRate(rate);
    if (reviewing) {
      counter.textContent = `${index + 1} de ${signs.length}`;
      prevButton.disabled = index === 0;
      nextButton.disabled = index === signs.length - 1;
    }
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
