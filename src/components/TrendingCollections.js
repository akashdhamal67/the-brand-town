import { TRENDING_COLLECTIONS } from '../data/catalog.js?v=2';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

export function renderTrendingCollections() {
  return `
    <section class="section" id="collections" aria-labelledby="collections-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">01 / Editorial Focus</span>
            <h2 class="section-title" id="collections-heading">Trending Collections</h2>
          </div>
          <p class="section-subtitle">
            Key collections presented with verified studio photography and exact bundle or starting pricing.
          </p>
        </div>

        <div class="trending-grid">
          ${TRENDING_COLLECTIONS.map(
            (col) => `
            <article class="editorial-panel reveal">
              <div class="editorial-panel__media editorial-panel__media--studio">
                <img
                  src="${escapeHtml(col.image)}"
                  alt="${escapeHtml(col.title)}"
                  style="object-fit: contain;"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div class="editorial-panel__body">
                <div>
                  <span class="eyebrow">${escapeHtml(col.eyebrow)}</span>
                  <h3 class="editorial-panel__title">${escapeHtml(col.title)}</h3>
                  <p class="editorial-panel__desc">${escapeHtml(col.description)}</p>
                </div>
                <div>
                  <p class="editorial-panel__note">${escapeHtml(col.note)}</p>
                  <div style="margin-top: 1rem;">
                    ${renderCtaButton({
                      tag: 'a',
                      href: '#featured',
                      label: 'View Collection',
                      size: 'sm',
                      attrs: `data-filter-category="${escapeHtml(col.filterCategory)}"`,
                    })}
                  </div>
                </div>
              </div>
            </article>
          `
          ).join('')}
        </div>
      </div>
    </section>
  `;
}
