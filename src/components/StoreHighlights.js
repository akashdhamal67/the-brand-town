import { PRODUCTS } from '../data/catalog.js';
import { hasRealPhoto } from '../data/liveCatalog.js';
import { escapeHtml } from '../utils/html.js';

export function renderStoreHighlights() {
  const highlights = PRODUCTS.filter(
    (p) => hasRealPhoto(p) && p.isHighlight
  ).slice(0, 4);

  if (!highlights.length) return '';

  return `
    <section class="section section--ink" id="highlights" aria-labelledby="highlights-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">07 / Store Highlights</span>
            <h2 class="section-title" id="highlights-heading">Signature Edits</h2>
          </div>
          <p class="section-subtitle">
            Recurring collections spotlighted across @thebrandtown.pune campaigns, presented with verified clean studio imagery.
          </p>
        </div>

        <div class="highlights-grid">
          ${highlights
            .map(
              (item) => `
            <article class="highlight-card reveal">
              <div class="highlight-card__media" style="background:#f4f4f4;">
                <img
                  src="${escapeHtml(item.cleanImage)}"
                  alt="${escapeHtml(item.title)}"
                  style="object-fit:contain;"
                  loading="lazy"
                  decoding="async"
                />
                <span class="highlight-card__tag">${escapeHtml(item.highlightLabel || 'Store Highlight')}</span>
              </div>
              <div class="highlight-card__body">
                <h3 class="highlight-card__title">${escapeHtml(item.title)}</h3>
                <p class="highlight-card__price">${escapeHtml(item.priceLabel)}</p>
                <div style="margin-top: 0.75rem;">
                  <button
                    type="button"
                    class="btn btn--ghost-light btn--sm"
                    data-action="quick-view"
                    data-product-id="${escapeHtml(item.id)}"
                  >
                    Inspect Piece
                  </button>
                </div>
              </div>
            </article>
          `
            )
            .join('')}
        </div>
      </div>
    </section>
  `;
}
