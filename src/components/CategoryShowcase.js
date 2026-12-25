import { CATEGORY_TILES } from '../data/navigation.js';
import { escapeHtml } from '../utils/html.js';

export function renderCategoryShowcase() {
  return `
    <section class="section section--ivory" id="categories" aria-labelledby="categories-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">02 / Curated Departments</span>
            <h2 class="section-title" id="categories-heading">Shop by Category</h2>
          </div>
          <p class="section-subtitle">
            Departments verified from The Brand Town, Pune — Men's Wear, Women's Wear, Crop Hoodies, Denim Jackets, Leather Jackets, and Knitwear.
          </p>
        </div>

        <div class="category-grid">
          ${CATEGORY_TILES.map(
            (tile) => `
            <a
              href="#featured"
              class="category-tile category-tile--studio ${escapeHtml(tile.spanClass)} reveal"
              data-filter-category="${escapeHtml(tile.id)}"
            >
              <img
                src="${escapeHtml(tile.image)}"
                alt="${escapeHtml(tile.title)}"
                class="category-tile__img category-tile__img--studio"
                loading="lazy"
                  decoding="async"
              />
              <div class="category-tile__scrim category-tile__scrim--studio" aria-hidden="true"></div>
              <div class="category-tile__content">
                <div>
                  <p class="category-tile__label">${escapeHtml(tile.eyebrow)}</p>
                  <h3 class="category-tile__title">${escapeHtml(tile.title)}</h3>
                </div>
                <span class="category-tile__cta">${escapeHtml(tile.cta)}</span>
              </div>
            </a>
          `
          ).join('')}
        </div>
      </div>
    </section>
  `;
}
