import { BRAND } from '../data/brand.js';
import { SIZE_OPTIONS } from '../data/catalog.js';
import { getMergedCatalog, getSizeStock, getProductEffectivePrice } from '../data/liveCatalog.js';
import { NAV_LINKS } from '../data/navigation.js';
import { Icons } from './Icons.js';
import { renderPlaceholderMedia } from './ProductCard.js';
import { renderImageReviewModal } from './ImageReviewModal.js';
import { getCartTotalCount } from './Navbar.js';
import { renderCheckoutModalContent, renderOrderHistorySection } from './CheckoutAndOrders.js';
import { escapeHtml } from '../utils/html.js';

function renderThumbOrPlaceholder(product) {
  if (product.imageStatus === 'approved' && product.cleanImage) {
    return `<img src="${escapeHtml(product.cleanImage)}" alt="${escapeHtml(product.title)}" class="drawer-item__img" style="object-fit:contain;background:#f4f4f4;" />`;
  }
  return `<div class="drawer-item__img" style="background:#f4f4f4;display:flex;align-items:center;justify-content:center;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;text-align:center;color:#666;padding:6px;">Photo coming soon</div>`;
}

export function computeBagSummary(bag, state = null) {
  const catalog = getMergedCatalog(state);
  const productById = new Map(catalog.map((p) => [p.id, p]));
  let pricedSubtotal = 0;
  let unpricedOrBundleCount = 0;
  const lines = [];

  for (const entry of bag || []) {
    const product = productById.get(entry.productId);
    if (!product) continue;
    const qty = Math.max(1, Number(entry.quantity) || 1);
    const effUnit = getProductEffectivePrice(product);
    const lineTotal = typeof effUnit === 'number' ? effUnit * qty : null;
    if (lineTotal !== null) {
      pricedSubtotal += lineTotal;
    } else {
      unpricedOrBundleCount += qty;
    }
    lines.push({ product, size: entry.size || 'M', quantity: qty, unitPrice: effUnit, lineTotal });
  }

  return { lines, pricedSubtotal, unpricedOrBundleCount, totalItems: getCartTotalCount(bag) };
}

export function renderOverlays(state) {
  const anyBackdrop = Boolean(
    state.activeDrawer ||
      state.quickViewProductId ||
      state.searchOpen ||
      state.reviewOpen ||
      state.checkoutOpen
  );
  const catalog = getMergedCatalog(state);
  const productById = new Map(catalog.map((p) => [p.id, p]));
  const qvProduct = state.quickViewProductId
    ? productById.get(state.quickViewProductId)
    : null;

  const q = state.searchQuery.trim().toLowerCase();
  const searchMatches = q
    ? catalog.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.department.toLowerCase().includes(q) ||
          (p.color && p.color.toLowerCase().includes(q)) ||
          p.description.toLowerCase().includes(q) ||
          p.priceLabel.toLowerCase().includes(q)
      ).slice(0, 8)
    : catalog.filter((p) => p.imageStatus === 'approved' && p.active !== false).slice(0, 4);

  const wishlistItems = state.wishlist.map((id) => productById.get(id)).filter(Boolean);
  const bagSummary = computeBagSummary(state.bag, state);
  const shipCfg = state.paymentConfig?.shipping;
  const freeAbove = shipCfg?.freeAboveINR || 0;
  let calcShipFee = 0;
  let calcShipLabel = shipCfg ? shipCfg.label : 'Confirmed in store / Local Pune pickup free';
  if (shipCfg && shipCfg.configured && bagSummary.pricedSubtotal > 0) {
    if (freeAbove > 0 && bagSummary.pricedSubtotal >= freeAbove) {
      calcShipFee = 0;
      calcShipLabel = `Free (Order above ₹${freeAbove.toLocaleString('en-IN')})`;
    } else {
      calcShipFee = shipCfg.feeINR || 0;
      calcShipLabel = `₹${calcShipFee.toLocaleString('en-IN')}`;
    }
  }
  const taxRate = Number(state.paymentConfig?.taxRatePercent || 0);
  const taxAmount = taxRate > 0 && bagSummary.pricedSubtotal > 0 ? Math.round((bagSummary.pricedSubtotal * taxRate) / 100) : 0;
  const shippingInfo = {
    configured: Boolean(shipCfg && shipCfg.configured),
    shippingFeeINR: calcShipFee,
    label: calcShipLabel,
    taxRatePercent: taxRate,
    taxAmountINR: taxAmount,
  };
  const bagFinalTotal = bagSummary.pricedSubtotal + calcShipFee + taxAmount;

  let relatedProducts = [];
  if (qvProduct) {
    relatedProducts = catalog.filter(
      (p) =>
        p.id !== qvProduct.id &&
        p.imageStatus === 'approved' &&
        p.active !== false &&
        (p.category === qvProduct.category ||
          (p.categories && p.categories.some((c) => qvProduct.categories?.includes(c))))
    ).slice(0, 4);
    if (relatedProducts.length < 4) {
      const seen = new Set([qvProduct.id, ...relatedProducts.map((r) => r.id)]);
      for (const p of catalog) {
        if (p.imageStatus === 'approved' && p.active !== false && !seen.has(p.id)) {
          relatedProducts.push(p);
          seen.add(p.id);
          if (relatedProducts.length === 4) break;
        }
      }
    }
  }

  const qvSizes = qvProduct?.sizes || SIZE_OPTIONS;
  const activeQvSize = qvSizes.includes(state.detailSize) ? state.detailSize : qvSizes[0];
  const qvSizeStock = qvProduct ? getSizeStock(qvProduct, activeQvSize) : 0;

  const whatsappOrderText = bagSummary.lines
    .map(
      (l) =>
        `• ${l.product.title} (Size: ${l.size}, Qty: ${l.quantity}) — ${l.product.priceLabel}`
    )
    .join('\n');
  const whatsappOrderUrl = `${BRAND.whatsappHref}?text=${encodeURIComponent(
    `Hello The Brand Town, Pune! I would like to reserve/inquire about:\n${whatsappOrderText}`
  )}`;

  return `
    <div
      class="backdrop ${anyBackdrop ? 'is-open' : ''}"
      data-action="close-overlays"
      aria-hidden="${anyBackdrop ? 'false' : 'true'}"
    ></div>

    <!-- Search Overlay -->
    <section
      class="search-overlay ${state.searchOpen ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Search catalog"
    >
      <div class="container">
        <div class="search-input-wrap">
          ${Icons.search}
          <input
            type="search"
            id="search-input"
            class="search-input"
            placeholder="Search leather jackets, denim, sweatshirts, knitwear..."
            value="${escapeHtml(state.searchQuery)}"
            aria-label="Search products"
          />
          <button type="button" class="icon-btn" aria-label="Close search" data-action="close-overlays">
            ${Icons.close}
          </button>
        </div>

        <div class="search-results">
          ${
            searchMatches.length
              ? searchMatches
                  .map(
                    (p) => `
                  <button
                    type="button"
                    style="text-align:left;"
                    data-action="quick-view"
                    data-product-id="${escapeHtml(p.id)}"
                  >
                    <div class="product-card__media product-card__media--studio">
                      ${
                        p.imageStatus === 'approved' && p.cleanImage
                          ? `<img src="${escapeHtml(p.cleanImage)}" alt="${escapeHtml(p.title)}" class="product-card__img product-card__img--studio" />`
                          : renderPlaceholderMedia(p.title, true)
                      }
                    </div>
                    <div class="product-card__body">
                      <div class="product-card__meta"><span>${escapeHtml(p.department)}</span></div>
                      <div class="product-card__title">${escapeHtml(p.title)}</div>
                      <div class="product-card__price">${escapeHtml(p.priceLabel)}</div>
                    </div>
                  </button>
                `
                  )
                  .join('')
              : `<p style="grid-column:1/-1;color:var(--color-text-muted);font-size:var(--text-sm);">No matching items found in the current @thebrandtown.pune catalog.</p>`
          }
        </div>
      </div>
    </section>

    <!-- Mobile Navigation Drawer -->
    <aside
      class="drawer drawer--left ${state.activeDrawer === 'mobile-nav' ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile menu"
    >
      <div class="drawer__header">
        <span class="drawer__title">${escapeHtml(BRAND.shortName)}</span>
        <button type="button" class="icon-btn" aria-label="Close menu" data-action="close-overlays">
          ${Icons.close}
        </button>
      </div>
      <div class="drawer__body">
        <nav style="display:flex;flex-direction:column;gap:1.05rem;" aria-label="Mobile navigation">
          ${NAV_LINKS.map(
            (link) => `
            <a
              href="${escapeHtml(link.href)}"
              style="font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
              data-action="mobile-nav-link"
              ${link.filter ? `data-filter-category="${escapeHtml(link.filter)}"` : ''}
            >
              ${escapeHtml(link.label)}
            </a>
          `
          ).join('')}
          <a
            href="#visit-store"
            style="font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="mobile-nav-link"
          >
            Visit Our Store
          </a>
          <button
            type="button"
            style="text-align:left;font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="open-drawer"
            data-drawer="wishlist"
          >
            Wishlist (${wishlistItems.length})
          </button>
          <button
            type="button"
            style="text-align:left;font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="open-drawer"
            data-drawer="bag"
          >
            Bag (${bagSummary.totalItems})
          </button>
          <button
            type="button"
            style="text-align:left;font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="open-search"
          >
            Search
          </button>
          <button
            type="button"
            style="text-align:left;font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="open-drawer"
            data-drawer="account"
          >
            Account & Store Audit
          </button>
          <button
            type="button"
            style="text-align:left;font-family:var(--font-display);font-size:1.65rem;border-bottom:1px solid var(--color-border);padding-bottom:0.55rem;"
            data-action="open-review"
          >
            Image Review Gallery
          </button>
        </nav>
        <div class="notice-box" style="margin-top:2rem;">
          <strong>Viman Nagar Store</strong><br />
          ${escapeHtml(BRAND.address)}<br />
          Phone: ${escapeHtml(BRAND.phoneDisplay)}
        </div>
      </div>
    </aside>

    <!-- Wishlist Drawer -->
    <aside
      class="drawer ${state.activeDrawer === 'wishlist' ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Saved Wishlist"
    >
      <div class="drawer__header">
        <span class="drawer__title">Wishlist (${wishlistItems.length})</span>
        <button type="button" class="icon-btn" aria-label="Close wishlist" data-action="close-overlays">
          ${Icons.close}
        </button>
      </div>
      <div class="drawer__body">
        ${
          wishlistItems.length
            ? wishlistItems
                .map(
                  (item) => `
                <div class="drawer-item">
                  ${renderThumbOrPlaceholder(item)}
                  <div>
                    <div class="drawer-item__title">${escapeHtml(item.title)}</div>
                    <div class="drawer-item__meta">${escapeHtml(item.priceLabel)}</div>
                    <div style="margin-top:0.6rem;display:flex;gap:0.75rem;">
                      <button type="button" class="quickbar-btn" data-action="add-bag" data-product-id="${escapeHtml(item.id)}">Add to Cart</button>
                      <button type="button" class="quickbar-btn" data-action="quick-view" data-product-id="${escapeHtml(item.id)}">View Details</button>
                    </div>
                  </div>
                  <button type="button" class="icon-btn" aria-label="Remove from wishlist" data-action="toggle-wishlist" data-product-id="${escapeHtml(item.id)}">
                    ${Icons.close}
                  </button>
                </div>
              `
                )
                .join('')
            : `<p class="drawer-empty">Your saved pieces will appear here for easy reference.</p>`
        }
      </div>
      <div class="drawer__footer">
        <p class="notice-box">
          Saved locally in your browser. Visit ${escapeHtml(BRAND.addressShort)} or message ${escapeHtml(BRAND.instagramHandle)} to confirm in-store stock.
        </p>
      </div>
    </aside>

    <!-- Shopping Bag Drawer -->
    <aside
      class="drawer ${state.activeDrawer === 'bag' ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
    >
      <div class="drawer__header">
        <span class="drawer__title">Shopping Bag (${bagSummary.totalItems})</span>
        <button type="button" class="icon-btn" aria-label="Close bag" data-action="close-overlays">
          ${Icons.close}
        </button>
      </div>
      <div class="drawer__body">
        ${
          bagSummary.lines.length
            ? bagSummary.lines
                .map(
                  (line) => `
                <div class="drawer-item">
                  ${renderThumbOrPlaceholder(line.product)}
                  <div>
                    <div class="drawer-item__title">${escapeHtml(line.product.title)}</div>
                    <div class="drawer-item__meta">Size: <strong>${escapeHtml(line.size)}</strong> · ${escapeHtml(line.product.color || line.product.department)}</div>
                    <div class="drawer-item__meta">${escapeHtml(line.product.priceLabel)}${line.lineTotal ? ` · Line: ₹${line.lineTotal.toLocaleString('en-IN')}` : ''}</div>
                    <div class="qty-row" style="margin-top:0.65rem;">
                      <button type="button" class="qty-btn" aria-label="Decrease quantity" data-action="cart-dec" data-product-id="${escapeHtml(line.product.id)}" data-size="${escapeHtml(line.size)}">−</button>
                      <span class="qty-val">${line.quantity}</span>
                      <button type="button" class="qty-btn" aria-label="Increase quantity" data-action="cart-inc" data-product-id="${escapeHtml(line.product.id)}" data-size="${escapeHtml(line.size)}">+</button>
                    </div>
                  </div>
                  <button type="button" class="icon-btn" aria-label="Remove item" data-action="remove-bag" data-product-id="${escapeHtml(line.product.id)}" data-size="${escapeHtml(line.size)}">
                    ${Icons.close}
                  </button>
                </div>
              `
                )
                .join('')
            : `<p class="drawer-empty">Your shopping bag is empty. Select any garment to add it to your bag.</p>`
        }
      </div>
      <div class="drawer__footer">
        ${
          bagSummary.lines.length
            ? `
          <div class="cart-subtotal-row" style="margin-bottom:0.45rem;padding-bottom:0.45rem;">
            <span>Subtotal</span>
            <span>${bagSummary.pricedSubtotal > 0 ? `₹${bagSummary.pricedSubtotal.toLocaleString('en-IN')}` : 'Bundle / In-store'}</span>
          </div>
          <div class="cart-subtotal-row" style="margin-bottom:0.45rem;padding-bottom:0.45rem;">
            <span>Shipping</span>
            <span>${escapeHtml(shippingInfo.label)}</span>
          </div>
          ${
            shippingInfo.taxAmountINR > 0
              ? `<div class="cart-subtotal-row" style="margin-bottom:0.45rem;padding-bottom:0.45rem;">
                  <span>Estimated Tax (${shippingInfo.taxRatePercent}%)</span>
                  <span>₹${shippingInfo.taxAmountINR.toLocaleString('en-IN')}</span>
                </div>`
              : ''
          }
          <div class="cart-subtotal-row">
            <strong>Final Order Total</strong>
            <strong>${bagFinalTotal > 0 ? `₹${bagFinalTotal.toLocaleString('en-IN')}` : 'Bundle / In-store'}</strong>
          </div>
          ${
            bagSummary.unpricedOrBundleCount > 0
              ? `<p style="font-size:0.75rem;color:var(--color-text-muted);margin-bottom:0.85rem;">Includes ${bagSummary.unpricedOrBundleCount} bundle/in-store-priced item(s) confirmed at checkout.</p>`
              : ''
          }
          <div style="display:flex;flex-direction:column;gap:0.6rem;">
            <button type="button" class="btn btn--primary" style="width:100%;" data-action="open-checkout">
              Proceed to Checkout
            </button>
            <button type="button" class="btn btn--outline" style="width:100%;" data-action="close-overlays">
              Continue Shopping
            </button>
          </div>
        `
            : `
          <button type="button" class="btn btn--outline" style="width:100%;" data-action="close-overlays">
            Continue Shopping
          </button>
        `
        }
      </div>
    </aside>

    <!-- Account & Admin Preview Drawer -->
    <aside
      class="drawer ${state.activeDrawer === 'account' ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Account and Admin Image Review"
    >
      <div class="drawer__header">
        <span class="drawer__title">Member & Admin Preview</span>
        <button type="button" class="icon-btn" aria-label="Close account" data-action="close-overlays">
          ${Icons.close}
        </button>
      </div>
      <div class="drawer__body">
        <h3 style="font-family:var(--font-display);font-size:1.75rem;font-weight:400;">Admin Image Audit</h3>
        <p style="font-size:var(--text-sm);color:var(--color-text-muted);margin-top:0.65rem;line-height:1.7;">
          Inspect side-by-side before-and-after product photography, rejection notes, and export the full image processing report.
        </p>
        <div style="display:flex;flex-direction:column;gap:0.65rem;margin-top:1.1rem;">
          <a href="./admin.html" class="btn btn--primary" style="width:100%;">
            Open Admin Dashboard
          </a>
          ${
            state.vtonConfig?.configured
              ? `<a href="./virtual-tryon.html" class="btn btn--outline" style="width:100%;">
                  Open Virtual Fitting Room (AI)
                </a>`
              : ''
          }
          <button type="button" class="btn btn--outline" style="width:100%;" data-action="open-review">
            Open Image Review Gallery
          </button>
        </div>

        <hr style="border:0;border-top:1px solid var(--color-border);margin-block:1.75rem;" />
        ${renderOrderHistorySection(state)}

        <div class="notice-box" style="margin-top:1.75rem;">
          <strong>Store Contact</strong><br />
          ${escapeHtml(BRAND.address)}<br />
          ${escapeHtml(BRAND.phoneDisplay)}
        </div>
      </div>
    </aside>

    <!-- Product Detail Experience Modal -->
    <div
      class="modal modal--detail ${qvProduct ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="${qvProduct ? escapeHtml(qvProduct.title) : 'Product Detail'}"
    >
      ${
        qvProduct
          ? `
        <div class="modal-grid">
          <div class="modal-media" style="background:#f4f4f4;">
            ${
              qvProduct.imageStatus === 'approved' && qvProduct.cleanImage
                ? `<img src="${escapeHtml(qvProduct.cleanImage)}" alt="${escapeHtml(qvProduct.title)}" style="object-fit:contain;" />`
                : renderPlaceholderMedia(qvProduct.title)
            }
          </div>
          <div class="modal-body">
            <div>
              <div class="modal-close-row">
                <span class="eyebrow">${escapeHtml(qvProduct.department)}</span>
                <button type="button" class="icon-btn" aria-label="Close product view" data-action="close-overlays">
                  ${Icons.close}
                </button>
              </div>
              <h3 class="modal-title">${escapeHtml(qvProduct.title)}</h3>
              <p class="modal-price">${escapeHtml(qvProduct.priceLabel)}</p>
              <p class="modal-desc">${escapeHtml(qvProduct.description)}</p>

              <div class="detail-controls">
                <div class="detail-control-block">
                  <div class="detail-label">
                    <span>Size Selection</span>
                    <span style="color:var(--color-text-subtle);">${
                      qvProduct.stockBySize
                        ? qvSizeStock <= 0
                          ? `Size ${escapeHtml(activeQvSize)} out of stock`
                          : `${qvSizeStock} available in size ${escapeHtml(activeQvSize)}`
                        : escapeHtml(qvProduct.sizeNote || 'Confirmed in store')
                    }</span>
                  </div>
                  <div class="size-pills">
                    ${qvSizes
                      .map(
                        (sz) => `
                      <button
                        type="button"
                        class="size-pill ${activeQvSize === sz ? 'is-active' : ''}"
                        data-action="set-detail-size"
                        data-size="${escapeHtml(sz)}"
                      >
                        ${escapeHtml(sz)}
                      </button>
                    `
                      )
                      .join('')}
                  </div>
                </div>

                <div class="detail-control-block">
                  <div class="detail-label">
                    <span>Quantity</span>
                  </div>
                  <div class="qty-row">
                    <button type="button" class="qty-btn" aria-label="Decrease quantity" data-action="detail-qty-dec">−</button>
                    <span class="qty-val">${state.detailQty}</span>
                    <button type="button" class="qty-btn" aria-label="Increase quantity" data-action="detail-qty-inc">+</button>
                  </div>
                </div>
              </div>

              <div class="modal-facts">
                <div class="modal-fact-row">
                  <span>Colour</span>
                  <span style="text-align:right;">${escapeHtml(qvProduct.color || 'As photographed')}</span>
                </div>
                <div class="modal-fact-row">
                  <span>Price Source</span>
                  <span style="text-align:right;">${escapeHtml(qvProduct.priceSource)}</span>
                </div>
                <div class="modal-fact-row">
                  <span>Instagram Post</span>
                  <a href="${escapeHtml(qvProduct.sourcePostUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;text-underline-offset:3px;">
                    View Original Reel ↗
                  </a>
                </div>
              </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:0.65rem;">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;">
                <button
                  type="button"
                  class="btn btn--primary"
                  data-action="detail-add-cart"
                  data-product-id="${escapeHtml(qvProduct.id)}"
                  ${qvSizeStock <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}
                >
                  ${qvSizeStock <= 0 ? 'Out of Stock' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  class="btn btn--neon"
                  data-action="buy-now"
                  data-product-id="${escapeHtml(qvProduct.id)}"
                  ${qvSizeStock <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}
                >
                  Buy Now
                </button>
              </div>
              <button
                type="button"
                class="btn btn--outline"
                style="width:100%;"
                data-action="toggle-wishlist"
                data-product-id="${escapeHtml(qvProduct.id)}"
              >
                ${state.wishlist.includes(qvProduct.id) ? 'Saved in Wishlist' : 'Save to Wishlist'}
              </button>
              ${
                state.vtonConfig?.configured && qvProduct.imageStatus === 'approved' && qvProduct.cleanImage
                  ? `<a href="./virtual-tryon.html?product=${escapeHtml(qvProduct.id)}" class="btn btn--outline" style="width:100%;">
                      Try On in Virtual Fitting Room
                    </a>`
                  : ''
              }
            </div>
          </div>
        </div>

        ${
          relatedProducts.length
            ? `
          <div class="related-strip">
            <span class="eyebrow">Related From The Brand Town Catalogue</span>
            <div class="related-grid">
              ${relatedProducts
                .map(
                  (rp) => `
                <button
                  type="button"
                  class="related-card"
                  data-action="quick-view"
                  data-product-id="${escapeHtml(rp.id)}"
                >
                  <div class="related-card__media">
                    <img src="${escapeHtml(rp.cleanImage)}" alt="${escapeHtml(rp.title)}" loading="lazy" />
                  </div>
                  <div class="related-card__title">${escapeHtml(rp.title)}</div>
                  <div class="related-card__price">${escapeHtml(rp.priceLabel)}</div>
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      `
          : ''
      }
    </div>

    <!-- Checkout & Order Confirmation Modal -->
    <div
      class="modal modal--checkout ${state.checkoutOpen ? 'is-open' : ''}"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout and Order Confirmation"
    >
      ${state.checkoutOpen ? renderCheckoutModalContent(state, bagSummary, shippingInfo) : ''}
    </div>

    ${renderImageReviewModal(state)}
  `;
}
