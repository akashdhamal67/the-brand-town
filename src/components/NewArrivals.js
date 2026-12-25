import { getMergedCatalog, hasRealPhoto } from '../data/liveCatalog.js';
import { renderProductCard } from './ProductCard.js';

export function renderNewArrivals(state) {
  const rawArrivals = getMergedCatalog(state)
    .filter((p) => hasRealPhoto(p) && p.isNewArrival && p.active !== false);
  const arrivals = (rawArrivals.length > 3
    ? [...rawArrivals.slice(3), ...rawArrivals.slice(0, 3)]
    : rawArrivals
  ).slice(0, 8);

  if (!arrivals.length) return '';

  return `
    <section class="section" id="new-arrivals" aria-labelledby="new-arrivals-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">01 / Studio-Cleaned Arrivals</span>
            <h2 class="section-title" id="new-arrivals-heading">New Arrivals</h2>
          </div>
          <p class="section-subtitle">
            Verified garments isolated onto uniform #F4F4F4 3:4 studio backgrounds while preserving every original seam, print, label, and colour.
          </p>
        </div>

        <div class="arrivals-grid">
          ${arrivals.map((product) => renderProductCard(product, state)).join('')}
        </div>
      </div>
    </section>
  `;
}
