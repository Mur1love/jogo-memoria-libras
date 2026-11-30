/**
 * DVC_STORE — Gerenciamento de configurações e progresso
 * Resiliente a bloqueio de cookies / modo anônimo (cai em memória caso localStorage lance erro).
 */
(function() {
  const SETTINGS_KEY = 'dvc.v1.settings';
  const PROGRESS_KEY = 'dvc.v1.progress';

  const DEFAULT_SETTINGS = {
    revealDelay: 2500,
    playbackRate: 1.0,
    contrast: 'padrao',
    theme: 'escuro',
    reducedMotion: false,
    conceptTheme: 'computacao',
    projectorMode: false
  };

  const DEFAULT_PROGRESS = {
    discovered: [],
    mastered: [],
    starsByLevel: {},
    starsByThemeLevel: {},
    historyByThemeLevel: {}
  };

  // Fallback em memória
  const memoryStorage = {};

  function isLocalStorageAvailable() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return false;
      }
      const testKey = '__dvc_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  const hasStorage = isLocalStorageAvailable();

  function getItem(key) {
    if (hasStorage) {
      try {
        return window.localStorage.getItem(key);
      } catch (e) {}
    }
    return memoryStorage[key] || null;
  }

  function setItem(key, value) {
    if (hasStorage) {
      try {
        window.localStorage.setItem(key, value);
        return;
      } catch (e) {}
    }
    memoryStorage[key] = String(value);
  }

  function getSettings() {
    try {
      const data = getItem(SETTINGS_KEY);
      return data ? Object.assign({}, DEFAULT_SETTINGS, JSON.parse(data)) : Object.assign({}, DEFAULT_SETTINGS);
    } catch (e) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings(newSettings) {
    const current = getSettings();
    const merged = Object.assign({}, current, newSettings);
    try {
      setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch (e) {}
    return merged;
  }

  function getProgress() {
    try {
      const data = getItem(PROGRESS_KEY);
      const parsed = data ? JSON.parse(data) : {};
      const progress = Object.assign({}, DEFAULT_PROGRESS, parsed || {});
      progress.discovered = Array.isArray(progress.discovered) ? progress.discovered.slice() : [];
      progress.mastered = Array.isArray(progress.mastered) ? progress.mastered.slice() : [];
      progress.starsByLevel = Object.assign({}, progress.starsByLevel || {});
      progress.starsByThemeLevel = Object.assign({}, progress.starsByThemeLevel || {});
      progress.historyByThemeLevel = Object.assign({}, progress.historyByThemeLevel || {});

      for (const theme of Object.keys(progress.starsByThemeLevel)) {
        progress.starsByThemeLevel[theme] = Object.assign({}, progress.starsByThemeLevel[theme] || {});
      }
      for (const theme of Object.keys(progress.historyByThemeLevel)) {
        const levels = Object.assign({}, progress.historyByThemeLevel[theme] || {});
        for (const level of Object.keys(levels)) {
          levels[level] = Array.isArray(levels[level]) ? levels[level].slice() : [];
        }
        progress.historyByThemeLevel[theme] = levels;
      }

      const computingStars = Object.assign(
        {},
        progress.starsByLevel,
        progress.starsByThemeLevel.computacao || {}
      );
      progress.starsByThemeLevel.computacao = computingStars;
      progress.starsByLevel = computingStars;
      return progress;
    } catch (e) {
      return {
        discovered: [],
        mastered: [],
        starsByLevel: {},
        starsByThemeLevel: { computacao: {} },
        historyByThemeLevel: {}
      };
    }
  }

  function saveProgress(progress) {
    try {
      setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch (e) {}
    return progress;
  }

  function markConceptState(stateKey, conceitoId) {
    const progress = getProgress();
    if (conceitoId && !progress[stateKey].includes(conceitoId)) {
      progress[stateKey].push(conceitoId);
      saveProgress(progress);
    }
    return progress;
  }

  function markDiscovered(conceitoId) {
    return markConceptState('discovered', conceitoId);
  }

  function markMastered(conceitoId) {
    return markConceptState('mastered', conceitoId);
  }

  function isDiscovered(conceitoId) {
    const progress = getProgress();
    return progress.discovered.includes(conceitoId);
  }

  function getThemeLevelMap(progress, mapName, theme) {
    const themeKey = theme || 'computacao';
    if (!progress[mapName][themeKey]) {
      progress[mapName][themeKey] = {};
    }
    return progress[mapName][themeKey];
  }

  function saveLevelStars(levelNumber, stars, theme) {
    const progress = getProgress();
    const themeKey = theme || 'computacao';
    const starsByLevel = getThemeLevelMap(progress, 'starsByThemeLevel', themeKey);
    const levelKey = String(levelNumber);
    const current = starsByLevel[levelKey] || 0;

    if (stars > current) {
      starsByLevel[levelKey] = stars;
      if (themeKey === 'computacao') progress.starsByLevel = starsByLevel;
      saveProgress(progress);
    }
    return progress;
  }

  function recordLevelResult(theme, levelNumber, attempts, stars) {
    const progress = getProgress();
    const themeKey = theme || 'computacao';
    const levelKey = String(levelNumber);
    const starsByLevel = getThemeLevelMap(progress, 'starsByThemeLevel', themeKey);
    const historyByLevel = getThemeLevelMap(progress, 'historyByThemeLevel', themeKey);

    historyByLevel[levelKey] = Array.isArray(historyByLevel[levelKey]) ? historyByLevel[levelKey] : [];
    historyByLevel[levelKey].push({
      attempts: Math.max(0, Number(attempts) || 0),
      stars: Math.max(1, Math.min(3, Number(stars) || 1)),
      playedAt: new Date().toISOString()
    });
    starsByLevel[levelKey] = Math.max(starsByLevel[levelKey] || 0, Number(stars) || 1);
    if (themeKey === 'computacao') progress.starsByLevel = starsByLevel;
    return saveProgress(progress);
  }

  function getLevelProgress(theme, levelNumber) {
    const progress = getProgress();
    const themeKey = theme || 'computacao';
    const levelKey = String(levelNumber);
    const starsByLevel = progress.starsByThemeLevel[themeKey] || {};
    const historyByLevel = (progress.historyByThemeLevel[themeKey] || {})[levelKey] || [];
    return {
      bestStars: starsByLevel[levelKey] || 0,
      history: historyByLevel.slice()
    };
  }

  window.DVC_STORE = {
    getSettings,
    saveSettings,
    getProgress,
    markDiscovered,
    markMastered,
    isDiscovered,
    saveLevelStars,
    recordLevelResult,
    getLevelProgress
  };
})();
