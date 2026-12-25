import { BRAND } from '../data/brand.js';
import { SHOP_THE_LOOKS } from '../data/looks.js';
import { PRODUCTS } from '../data/catalog.js';
import { hasRealPhoto } from '../data/liveCatalog.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function renderShopTheLook() {
  const productById = new Map(PRODUCTS.filter(hasRealPhoto).map((p) => [p.id, p]));
  const visibleLooks = SHOP_THE_LOOKS.map((look) => ({
    ...look,
    linkedProducts: look.productIds.map((id) => productById.get(id)).filter(Boolean),
  })).filter((look) => look.linkedProducts.length > 0);
  if (!visibleLooks.length) return '';

  return `
    <section class="section section--ivory" id="shop-the-look" aria-labelledby="shop-look-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">05 / Styled Ensembles</span>
            <h2 class="section-title" id="shop-look-heading">Shop the Look</h2>
            <a
              href="${escapeHtml(BRAND.instagramUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="shop-look-ig-link"
            >
              ${Icons.instagram}
              <span>${escapeHtml(BRAND.instagramHandle)}</span>
            </a>
          </div>
          <p class="section-subtitle">
            Complete silhouettes worn on campaign & store models. Select any marker or piece below to inspect its verified studio garment card.
          </p>
        </div>

        <div class="looks-layout">
          ${visibleLooks.map((look) => {
            const linkedProducts = look.linkedProducts;

            return `
              <article class="look-card reveal">
                <div class="look-card__stage">
                  ${
                    look.videoUrl
                      ? `<video
                          src="${escapeHtml(look.videoUrl)}"
                          poster="${escapeHtml(look.image)}"
                          class="look-card__img"
                          style="object-position: ${escapeHtml(look.focalPoint)};"
                          autoplay
                          muted
                          loop
                          playsinline
                          preload="metadata"
                          aria-label="${escapeHtml(look.title)}"
                        ></video>`
                      : look.embedUrl
                        ? `<iframe
                            src="${escapeHtml(look.embedUrl)}"
                            class="look-card__embed"
                            title="${escapeHtml(look.title)}"
                            loading="lazy"
                            allow="autoplay; encrypted-media"
                            allowfullscreen
                          ></iframe>`
                        : `<img
                            src="${escapeHtml(look.image)}"
                            alt="${escapeHtml(look.title)}"
                            class="look-card__img"
                            style="object-position: ${escapeHtml(look.focalPoint)};"
                            loading="lazy"
                            decoding="async"
                          />`
                  }
                </div>

                <div class="look-card__body">
                  <div>
                    <span class="eyebrow">${escapeHtml(look.number)}</span>
                    <h3 class="look-card__title" style="margin-top: 0.3rem;">${escapeHtml(look.title)}</h3>
                    <p style="font-size: 0.75rem; color: var(--color-text-muted); margin-top: 0.25rem;">
                      ${escapeHtml(look.subtitle)}
                    </p>
                  </div>

                  <div class="look-items">
                    ${linkedProducts
                      .map(
                        (item) => `
                      <button
                        type="button"
                        class="look-item-row"
                        data-action="quick-view"
                        data-product-id="${escapeHtml(item.id)}"
                      >
                        ${
                          item.imageStatus === 'approved' && item.cleanImage
                            ? `<img
                                src="${escapeHtml(item.cleanImage)}"
                                alt="${escapeHtml(item.title)}"
                                class="look-item-row__thumb"
                                style="object-fit:contain;background:#f4f4f4;"
                                loading="lazy"
                  decoding="async"
                              />`
                            : `<div class="look-item-row__thumb" style="background:#f4f4f4;display:flex;align-items:center;justify-content:center;font-size:7px;letter-spacing:0.06em;text-transform:uppercase;text-align:center;color:#777;padding:2px;">Soon</div>`
                        }
                        <div class="look-item-row__info">
                          <div class="look-item-row__name">${escapeHtml(item.title)}</div>
                          <div class="look-item-row__price">${escapeHtml(item.priceLabel)}</div>
                        </div>
                        <span class="look-item-row__action">View</span>
                      </button>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    </section>
  `;
}
