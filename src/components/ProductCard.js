import { Icons } from './Icons.js';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

export function renderPlaceholderMedia(title = 'Photo coming soon', compact = false) {
  return `
    <div class="photo-placeholder ${compact ? 'photo-placeholder--compact' : ''}" role="img" aria-label="${escapeHtml(title)} — Photo coming soon">
      <span class="photo-placeholder__eyebrow">The Brand Town</span>
      <span class="photo-placeholder__text">Photo coming soon</span>
    </div>
  `;
}

export function renderProductCard(product, state) {
  const isWishlisted = state.wishlist.includes(product.id);
  const priceClass = product.isVerifiedPrice
    ? 'product-card__price'
    : 'product-card__price product-card__price--inquiry';
  const hasCleanImage = product.imageStatus === 'approved' && Boolean(product.cleanImage);
  const sizesText = Array.isArray(product.sizes) ? product.sizes.join(' · ') : 'In-store';
  const unavailable = product.active === false || product.stockStatus === 'out_of_stock';
  const hasSale = typeof product.salePriceINR === 'number' && typeof product.unitPrice === 'number' && product.salePriceINR > 0 && product.salePriceINR < product.unitPrice;

  return `
    <article class="product-card reveal" data-product-id="${escapeHtml(product.id)}">
      <div class="product-card__media product-card__media--studio">
        <button
          type="button"
          class="product-card__media-link"
          aria-label="View details for ${escapeHtml(product.title)}"
          data-action="quick-view"
          data-product-id="${escapeHtml(product.id)}"
        >
          ${
            hasCleanImage
              ? `<img
                  src="${escapeHtml(product.cleanImage)}"
                  alt="${escapeHtml(product.title)}"
                  class="product-card__img product-card__img--studio"
                  loading="lazy" decoding="async"
                />`
              : renderPlaceholderMedia(product.title)
          }
        </button>

        ${
          unavailable
            ? `<span class="stock-corner-tag stock-corner-tag--out">Unavailable</span>`
            : product.stockStatus === 'low_stock'
            ? `<span class="stock-corner-tag">Low Stock</span>`
            : ''
        }

        <div class="product-card__actions">
          <button
            type="button"
            class="card-icon-btn ${isWishlisted ? 'is-active' : ''}"
            aria-label="${isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}"
            data-action="toggle-wishlist"
            data-product-id="${escapeHtml(product.id)}"
          >
            ${isWishlisted ? Icons.heartFilled : Icons.heart}
          </button>
        </div>

        <div class="product-card__quickbar">
          ${renderCtaButton({
            label: 'Quick View',
            size: 'xs',
            attrs: `data-action="quick-view" data-product-id="${escapeHtml(product.id)}"`,
          })}
          ${renderCtaButton({
            label: unavailable ? 'Out of Stock' : 'Add to Cart',
            size: 'xs',
            attrs: `data-action="add-bag" data-product-id="${escapeHtml(product.id)}"${unavailable ? ' disabled' : ''}`,
          })}
          ${
            hasCleanImage
              ? renderCtaButton({
                  tag: 'a',
                  href: `./virtual-tryon.html?product=${escapeHtml(product.id)}`,
                  label: 'Try It On',
                  size: 'xs',
                  attrs: `aria-label="AI Virtual Try-On for ${escapeHtml(product.title)}"`,
                })
              : ''
          }
        </div>
      </div>

      <div class="product-card__body">
        <div class="product-card__meta">
          <span>${escapeHtml(product.department)}</span>
          ${product.isNewArrival ? '<span>New</span>' : ''}
        </div>
        <h3 class="product-card__title">
          <button
            type="button"
            style="text-align:left;"
            data-action="quick-view"
            data-product-id="${escapeHtml(product.id)}"
          >
            ${escapeHtml(product.title)}
          </button>
        </h3>
        <p class="${priceClass}">
          ${
            hasSale
              ? `<s style="opacity:0.55;margin-right:0.35rem;">₹${product.unitPrice.toLocaleString('en-IN')}</s>₹${product.salePriceINR.toLocaleString('en-IN')}`
              : escapeHtml(product.priceLabel)
          }
        </p>
        <p class="product-card__sizes">Sizes: ${escapeHtml(sizesText)} <span style="opacity:0.7;">${
          unavailable ? '· Out of stock' : '(In-store)'
        }</span></p>
      </div>
    </article>
  `;
}
