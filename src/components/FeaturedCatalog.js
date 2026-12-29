import { FILTER_CATEGORIES } from '../data/navigation.js?v=3';
import { getMergedCatalog, getProductEffectivePrice, hasRealPhoto } from '../data/liveCatalog.js?v=2';
import { renderProductCard } from './ProductCard.js?v=5';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

const NEW_ARRIVALS_ORDER = [
  'bt-sweatshirt-cobalt',
  'bt-black-leather-blazer',
  'bt-knit-polkadot-cream',
  'bt-indigo-utility-denim',
  'bt-sweatshirt-dustyrose',
  'bt-ecru-denim-trucker',
  'bt-slate-leather-jacket',
  'bt-pearl-knit-sweater',
];

export function getFilteredProducts(activeCategory, sortBy = 'featured', state = null) {
  const seen = new Set();
  const catalog = getMergedCatalog(state).filter((p) => {
    if (!hasRealPhoto(p) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
  let list =
    !activeCategory || activeCategory === 'all'
      ? [...catalog]
      : catalog.filter(
          (p) => p.category === activeCategory || (p.categories && p.categories.includes(activeCategory))
        );

  if (sortBy === 'price-asc') {
    list.sort((a, b) => {
      const pa = getProductEffectivePrice(a);
      const pb = getProductEffectivePrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pa - pb;
    });
  } else if (sortBy === 'price-desc') {
    list.sort((a, b) => {
      const pa = getProductEffectivePrice(a);
      const pb = getProductEffectivePrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pb - pa;
    });
  } else if (sortBy === 'newest') {
    const rank = (id) => {
      const idx = NEW_ARRIVALS_ORDER.indexOf(id);
      return idx === -1 ? 999 : idx;
    };
    list = list
      .filter((p) => p.isNewArrival && p.active !== false)
      .sort((a, b) => rank(a.id) - rank(b.id));
  } else if (sortBy === 'featured' && list.length > 4) {
    list = [...list.slice(4), ...list.slice(0, 4)];
  }

  return list;
}

export const MOBILE_CATALOG_BREAKPOINT = '(max-width: 768px)';
export const MOBILE_CATALOG_INITIAL_COUNT = 4;
export const MOBILE_CATALOG_BATCH_SIZE = 4;
export const DESKTOP_CATALOG_INITIAL_COUNT = 8;
export const DESKTOP_CATALOG_BATCH_SIZE = 8;

export function isMobileCatalogViewport() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MOBILE_CATALOG_BREAKPOINT).matches
    : false;
}

export function getCatalogInitialCount() {
  return isMobileCatalogViewport() ? MOBILE_CATALOG_INITIAL_COUNT : DESKTOP_CATALOG_INITIAL_COUNT;
}

export function getCatalogBatchSize() {
  return isMobileCatalogViewport() ? MOBILE_CATALOG_BATCH_SIZE : DESKTOP_CATALOG_BATCH_SIZE;
}

export function renderCatalogActions(totalCount, visibleCount) {
  if (isMobileCatalogViewport()) {
    return '';
  }
  const initialCount = getCatalogInitialCount();
  if (totalCount <= initialCount) {
    return '';
  }
  const shownCount = Math.min(visibleCount, totalCount);
  const allVisible = shownCount >= totalCount;

  return `
    <div class="catalog-actions" id="catalog-actions">
      <p class="catalog-actions__status">Showing ${shownCount} of ${totalCount} pieces</p>
      ${renderCtaButton({
        label: allVisible ? 'Show Less' : 'Show More',
        className: 'catalog-toggle-btn',
        attrs: `data-action="${allVisible ? 'catalog-show-less' : 'catalog-show-more'}"`,
      })}
    </div>
  `;
}

export function renderFeaturedCatalog(state) {
  const allVisible = getMergedCatalog(state).filter(hasRealPhoto);
  if (!allVisible.length) return '';
  const items = getFilteredProducts(state.activeCategory, state.sortBy, state);
  const sortBy = state.sortBy || 'featured';
  const initialCount = getCatalogInitialCount();
  const limit = Math.max(initialCount, state.featuredVisibleCount || initialCount);
  const visibleItems = isMobileCatalogViewport() ? items : items.slice(0, limit);
  const visibleCategories = FILTER_CATEGORIES.filter(
    (cat) =>
      cat.id === 'all' ||
      allVisible.some((p) => p.category === cat.id || (p.categories && p.categories.includes(cat.id)))
  );

  return `
    <section class="section section--ivory" id="featured" aria-labelledby="featured-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">02 / Complete Catalog</span>
            <h2 class="section-title" id="featured-heading">Featured Products</h2>
          </div>
          <p class="section-subtitle">
            Every photograph is captured from authentic @thebrandtown.pune stock. Only verified prices from captions and store signage are listed; unpriced items show in-store inquiry status.
          </p>
        </div>

        <div class="filter-bar">
          <div class="filter-tabs" role="tablist" aria-label="Filter products by category">
            ${visibleCategories.map(
              (cat) => `
              <button
                type="button"
                role="tab"
                aria-selected="${state.activeCategory === cat.id ? 'true' : 'false'}"
                class="filter-tab ${state.activeCategory === cat.id ? 'is-active' : ''}"
                data-action="set-category"
                data-category="${escapeHtml(cat.id)}"
              >
                ${escapeHtml(cat.label)}
              </button>
            `
            ).join('')}
          </div>
          <div class="catalog-tools">
            <label for="catalog-sort" class="sr-only">Sort products</label>
            <select id="catalog-sort" class="catalog-sort-select" aria-label="Sort products">
              <option value="featured" ${sortBy === 'featured' ? 'selected' : ''}>Sort: Featured</option>
              <option value="newest" ${sortBy === 'newest' ? 'selected' : ''}>Newest Arrivals</option>
              <option value="price-asc" ${sortBy === 'price-asc' ? 'selected' : ''}>Price: Low to High</option>
              <option value="price-desc" ${sortBy === 'price-desc' ? 'selected' : ''}>Price: High to Low</option>
            </select>
            <span class="catalog-count" id="catalog-count">
              ${items.length} ${items.length === 1 ? 'Piece' : 'Pieces'}
            </span>
          </div>
        </div>

        <div class="catalog-grid" id="catalog-grid">
          ${
            visibleItems.length
              ? visibleItems.map((product) => renderProductCard(product, state)).join('')
              : `<p style="grid-column: 1 / -1; color: var(--color-text-muted); padding: 2rem 0;">No new arrivals in this category yet.</p>`
          }
        </div>

        ${renderCatalogActions(items.length, visibleItems.length)}
      </div>
    </section>
  `;
}
