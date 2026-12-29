import { getMergedCatalog, hasRealPhoto } from '../data/liveCatalog.js?v=2';
import { renderProductCard } from './ProductCard.js?v=5';

export function renderNewArrivals(state) {
  const rawArrivals = getMergedCatalog(state)
    .filter((p) => hasRealPhoto(p) && p.isNewArrival && p.active !== false);
  const preferredOrder = [
    'bt-sweatshirt-cobalt',
    'bt-black-leather-blazer',
    'bt-knit-polkadot-cream',
    'bt-indigo-utility-denim',
    'bt-sweatshirt-dustyrose',
    'bt-ecru-denim-trucker',
    'bt-slate-leather-jacket',
    'bt-pearl-knit-sweater',
  ];
  const rank = (id) => {
    const idx = preferredOrder.indexOf(id);
    return idx === -1 ? 999 : idx;
  };
  const arrivals = [...rawArrivals].sort((a, b) => rank(a.id) - rank(b.id)).slice(0, 8);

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
