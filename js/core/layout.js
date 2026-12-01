/**
 * DVC_LAYOUT — Escolha da grade do tabuleiro
 * Calcula colunas, linhas e o tamanho da carta que melhor aproveita a área
 * disponível da tela, sem exigir rolagem para ver o tabuleiro inteiro.
 */
(function() {
  const CARD_RATIO = 4 / 5; // largura / altura da carta
  const MIN_COLUMNS = 2;
  const MAX_COLUMNS = 8;
  const MAX_ROWS = 6;
  const MIN_CARD = 64;      // menor carta aceitável, em px
  const GAP_WIDE = 14;
  const GAP_NARROW = 8;

  // A grade preferida do nível vem primeiro; se não couber, reduz as colunas
  // em vez de exigir rolagem. Entre as que cabem, vale a carta maior.
  function chooseBoardLayout(cardCount, availableWidth, availableHeight, preferredColumns, preferLargest) {
    cardCount = Math.max(0, Number(cardCount) || 0);
    availableWidth = Number(availableWidth) || 0;
    availableHeight = Number(availableHeight) || 0;
    if (!cardCount || availableWidth <= 0 || availableHeight <= 0) return null;

    const preferred = Math.max(1, Math.min(MAX_COLUMNS, Number(preferredColumns) || 0));
    const gap = availableWidth < 700 ? GAP_NARROW : GAP_WIDE;
    const options = [];

    for (let cols = MIN_COLUMNS; cols <= Math.min(cardCount, MAX_COLUMNS); cols++) {
      const rows = Math.ceil(cardCount / cols);
      if (rows > MAX_ROWS) continue;

      const widthPerCard = (availableWidth - (cols - 1) * gap) / cols;
      const heightPerCard = (availableHeight - (rows - 1) * gap) / rows;
      const cardWidth = Math.min(widthPerCard, heightPerCard * CARD_RATIO);
      if (cardWidth < MIN_CARD) continue;

      options.push({ cols, rows, cardWidth, gap, preferred: cols === preferred });
    }

    if (!options.length) {
      const cols = Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, cardCount));
      return { cols, rows: Math.ceil(cardCount / cols), cardWidth: MIN_CARD, gap, compact: true };
    }

    // Com preferLargest (usado em todos os modos), vale a grade que gera a maior
    // carta, mesmo que fuja da grade preferida do nível: o vídeo precisa ser grande.
    return (!preferLargest && options.find(option => option.preferred)) ||
      options.reduce(function(best, option) {
        if (!best) return option;
        if (option.cardWidth > best.cardWidth + 1e-9) return option;
        if (Math.abs(option.cardWidth - best.cardWidth) <= 1e-9 && option.cols < best.cols) return option;
        return best;
      }, null);
  }

  window.DVC_LAYOUT = { chooseBoardLayout };
})();
