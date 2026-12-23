import { SIZE_OPTIONS } from '../data/catalog.js';
import { getMergedCatalog, getSizeStock } from '../data/liveCatalog.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function getApprovedShowroomProducts(state = null) {
  return getMergedCatalog(state).filter((p) => p.imageStatus === 'approved' && Boolean(p.cleanImage) && p.active !== false);
}

export function renderShowroom3D(state) {
  const items = getApprovedShowroomProducts(state);
  if (!items.length) return '';

  const total = items.length;
  const activeIdx = ((state.showroomIndex % total) + total) % total;
  const activeItem = items[activeIdx];
  const sizes = activeItem.sizes || SIZE_OPTIONS;
  const selectedSize = sizes.includes(state.showroomSize) ? state.showroomSize : sizes[0];
  const sizeStock = getSizeStock(activeItem, selectedSize);
  const useFallback = Boolean(state.showroomFallback);

  return `
    <section class="section showroom-section" id="showroom-3d" aria-labelledby="showroom-heading">
      <div class="container">
        <div class="explore-3d-banner reveal">
          <div>
            <span class="eyebrow showroom-eyebrow">04 / Interactive 3D Experience</span>
            <h2 class="explore-3d-banner__title" id="showroom-heading">
              Explore the 3D Store
            </h2>
          </div>
          <div class="explore-3d-banner__right">
            <p class="section-subtitle" style="color:rgba(255,255,255,0.72);">
              Inspect ${total} verified Brand Town garments in an architectural dark-room 3D gallery. Glide the camera between pieces, select your size, and add directly to bag.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
              <a href="#showroom-stage" class="btn btn--neon btn--sm">
                Enter 3D Gallery ${Icons.arrowRight}
              </a>
              <button type="button" class="btn btn--ghost-light btn--sm" data-action="toggle-showroom-fallback">
                ${useFallback ? 'Switch to 3D Stage' : 'Simple Grid View'}
              </button>
            </div>
          </div>
        </div>

        <div class="showroom-layout">
          <div class="showroom-stage showroom-stage--dark" id="showroom-stage" role="region" aria-label="3D Garment Display">
            <div class="showroom-grid-bg" aria-hidden="true"></div>
            ${
              useFallback
                ? `<div class="showroom-fallback-grid">
                    ${items
                      .map(
                        (item, idx) => `
                      <button
                        type="button"
                        class="showroom-fallback-card ${idx === activeIdx ? 'is-active' : ''}"
                        data-action="showroom-goto"
                        data-index="${idx}"
                      >
                        <img src="${escapeHtml(item.cleanImage)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" />
                        <span>${escapeHtml(item.title)}</span>
                      </button>
                    `
                      )
                      .join('')}
                  </div>`
                : `<div class="showroom-track">
                    ${items
                      .map((item, idx) => {
                        let offset = idx - activeIdx;
                        if (offset > total / 2) offset -= total;
                        if (offset < -total / 2) offset += total;
                        const abs = Math.abs(offset);
                        const visible = abs <= 2;
                        const tx = offset * 210;
                        const tz = -abs * 165;
                        const ry = offset * -26;
                        const scale = offset === 0 ? 1.03 : Math.max(0.66, 1 - abs * 0.15);
                        const opacity = visible ? Math.max(0.24, 1 - abs * 0.36) : 0;
                        const zIndex = 10 - abs;
                        const floatDelay = ((idx % 5) * -0.9).toFixed(1);

                        return `
                          <button
                            type="button"
                            class="showroom-card showroom-card--dark ${offset === 0 ? 'is-center' : ''}"
                            style="transform: translate3d(calc(-50% + ${tx}px), -50%, ${tz}px) rotateY(${ry}deg) scale(${scale}); opacity: ${opacity}; z-index: ${zIndex}; pointer-events: ${visible ? 'auto' : 'none'};"
                            data-action="${offset === 0 ? 'quick-view' : 'showroom-goto'}"
                            data-index="${idx}"
                            data-product-id="${escapeHtml(item.id)}"
                            aria-label="${escapeHtml(item.title)}"
                          >
                            <span class="showroom-float-wrap" style="animation-delay:${floatDelay}s;">
                              <img
                                src="${escapeHtml(item.cleanImage)}"
                                alt="${escapeHtml(item.title)}"
                                loading="lazy" decoding="async"
                              />
                            </span>
                            <span class="showroom-card__tag">${escapeHtml(item.department)}</span>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>`
            }

            <div class="showroom-nav-overlay">
              <button
                type="button"
                class="showroom-arrow-btn"
                data-action="showroom-prev"
                aria-label="Previous garment"
              >
                ←
              </button>
              <span class="showroom-counter">${String(activeIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
              <button
                type="button"
                class="showroom-arrow-btn"
                data-action="showroom-next"
                aria-label="Next garment"
              >
                →
              </button>
            </div>
          </div>

          <aside class="showroom-inspector" aria-label="Selected Garment Details">
            <div>
              <span class="showroom-neon-pill">Live Showroom Piece</span>
              <p class="showroom-inspector__dept">${escapeHtml(activeItem.department)} · ${escapeHtml(activeItem.color)}</p>
              <h3 class="showroom-inspector__title">${escapeHtml(activeItem.title)}</h3>
              <p class="showroom-inspector__price">${escapeHtml(activeItem.priceLabel)}</p>
              <p class="showroom-inspector__desc">${escapeHtml(activeItem.description)}</p>

              <div class="showroom-sizes">
                <div class="showroom-sizes__label">
                  <span>Size Preference</span>
                  <span style="opacity:0.65;">${
                    activeItem.stockBySize ? (sizeStock > 0 ? `${sizeStock} in stock (Size ${escapeHtml(selectedSize)})` : `Size ${escapeHtml(selectedSize)} out of stock`) : 'Confirmed in store'
                  }</span>
                </div>
                <div class="size-pills">
                  ${sizes
                    .map((sz) => {
                      const sAvail = getSizeStock(activeItem, sz);
                      return `
                    <button
                      type="button"
                      class="size-pill size-pill--dark ${selectedSize === sz ? 'is-active' : ''}"
                      data-action="set-showroom-size"
                      data-size="${escapeHtml(sz)}"
                      ${sAvail <= 0 ? 'style="opacity:0.4;"' : ''}
                    >
                      ${escapeHtml(sz)}
                    </button>
                  `;
                    })
                    .join('')}
                </div>
              </div>
            </div>

            <div class="showroom-inspector__actions">
              <button
                type="button"
                class="btn btn--neon"
                style="width:100%;"
                data-action="showroom-add-cart"
                data-product-id="${escapeHtml(activeItem.id)}"
                ${sizeStock <= 0 ? 'disabled' : ''}
              >
                ${sizeStock <= 0 ? `Size ${escapeHtml(selectedSize)} Out of Stock` : `Add to Cart · Size ${escapeHtml(selectedSize)}`}
              </button>
              <button
                type="button"
                class="btn btn--ghost-light"
                style="width:100%;"
                data-action="quick-view"
                data-product-id="${escapeHtml(activeItem.id)}"
              >
                Full Product Details ${Icons.arrowRight}
              </button>
              <a
                href="./virtual-tryon.html?product=${escapeHtml(activeItem.id)}&amp;size=${encodeURIComponent(selectedSize)}"
                class="btn btn--ghost-light"
                style="width:100%;"
              >
                ✨ AI VIRTUAL TRY-ON
              </a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  `;
}
