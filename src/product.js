import { store } from './state/store.js?v=2';
import { BRAND } from './data/brand.js';
import { SIZE_OPTIONS } from './data/catalog.js?v=2';
import { FILTER_CATEGORIES } from './data/navigation.js?v=3';
import {
  getMergedCatalog,
  getProductEffectivePrice,
  getSizeStock,
  findProductBySlug,
  getProductUrl,
  getProductSlug,
} from './data/liveCatalog.js?v=2';
import { renderNavbar, getCartTotalCount } from './components/Navbar.js?v=3';
import { renderFooter } from './components/Footer.js?v=6';
import { renderOverlays } from './components/Drawers.js?v=6';
import { renderPlaceholderMedia } from './components/ProductCard.js?v=5';
import { renderCtaButton } from './components/CtaButton.js';
import { computeImageAuditSummary, buildDownloadableHtmlReport } from './components/ImageReviewModal.js?v=2';
import {
  validateCustomerForm,
  fetchPaymentConfig,
  fetchCustomerOrders,
  createServerPaymentOrder,
  verifyServerPayment,
  createStoreReservation,
  loadRazorpayScript,
  fetchLiveProducts,
  fetchPublicStoreSettings,
  fetchVtonConfig,
} from './modules/payments.js';
import { escapeHtml } from './utils/html.js';

let currentSlug = '';
let activeImageIndex = 0;
let initializedProductId = null;
let liveCatalogLoaded = false;

// Remember which accordion sections the shopper opened/closed across state re-renders
const accordionState = new Map([
  ['details', true],
  ['size-fit', false],
  ['care', false],
  ['delivery', false],
  ['store', false],
]);

function toRootUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^(https?:|mailto:|tel:|data:|\/|#)/i.test(s)) return s;
  if (s.startsWith('./')) return `/${s.slice(2)}`;
  return `/${s}`;
}

function getSlugFromLocation() {
  const path = window.location.pathname || '';
  const match = path.match(/^\/products\/([^/]+)\/?$/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('slug') || params.get('product') || '';
}

function getCategoryMeta(product) {
  const catId = product.category || (Array.isArray(product.categories) && product.categories[0]) || 'all';
  const found = FILTER_CATEGORIES.find((c) => c.id === catId);
  if (found && found.id !== 'all') {
    return { label: found.label, href: `/shop?category=${encodeURIComponent(found.id)}` };
  }
  if (product.department) {
    return { label: product.department, href: `/shop?category=${encodeURIComponent(catId)}` };
  }
  const pretty = String(catId)
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return { label: pretty || 'Shop', href: `/shop` };
}

function getProductImages(product) {
  const list = [];
  const seen = new Set();
  const push = (src) => {
    if (!src || typeof src !== 'string') return;
    const normalized = toRootUrl(src);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      list.push(normalized);
    }
  };

  if (product.imageStatus === 'approved' && product.cleanImage) {
    push(product.cleanImage);
  }
  if (Array.isArray(product.images)) {
    product.images.forEach(push);
  }
  return list;
}

function hasValue(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  return true;
}

function isPriceMissing(product) {
  if (!product) return true;
  const eff = getProductEffectivePrice(product);
  if (typeof eff === 'number' && eff > 0) return false;
  if (
    product.isVerifiedPrice === true &&
    hasValue(product.priceLabel) &&
    !/in-store pricing|price on inquiry/i.test(product.priceLabel)
  ) {
    return false;
  }
  return true;
}

function renderKeyValueRows(rows) {
  const valid = rows.filter((r) => hasValue(r.value));
  if (!valid.length) return '';
  return `
    <dl class="pdp-kv-list">
      ${valid
        .map(
          (r) => `
        <div class="pdp-kv-row">
          <dt>${escapeHtml(r.label)}</dt>
          <dd>${r.raw ? r.value : escapeHtml(r.value)}</dd>
        </div>
      `
        )
        .join('')}
    </dl>
  `;
}

function renderAccordion({ id, title, content }) {
  if (!content) return '';
  const isOpen = accordionState.get(id) === true;
  return `
    <details class="pdp-accordion" data-accordion-id="${escapeHtml(id)}"${isOpen ? ' open' : ''}>
      <summary class="pdp-accordion__summary">
        <span>${escapeHtml(title)}</span>
        <span class="pdp-accordion__icon" aria-hidden="true"></span>
      </summary>
      <div class="pdp-accordion__panel">
        ${content}
      </div>
    </details>
  `;
}

function renderSizeChart(sizeChart) {
  if (!Array.isArray(sizeChart) || !sizeChart.length) return '';
  const validRows = sizeChart.filter((row) => row && typeof row === 'object' && hasValue(row.size));
  if (!validRows.length) return '';

  const cols = [
    { key: 'size', label: 'Size' },
    { key: 'chest', label: 'Chest' },
    { key: 'shoulder', label: 'Shoulder' },
    { key: 'length', label: 'Length' },
    { key: 'sleeve', label: 'Sleeve' },
  ].filter((col) => col.key === 'size' || validRows.some((r) => hasValue(r[col.key])));

  if (cols.length <= 1) return '';

  return `
    <div class="pdp-size-table-wrap">
      <table class="pdp-size-table">
        <thead>
          <tr>
            ${cols.map((c) => `<th scope="col">${escapeHtml(c.label)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${validRows
            .map(
              (row) => `
            <tr>
              ${cols
                .map((c) => `<td>${hasValue(row[c.key]) ? escapeHtml(row[c.key]) : '—'}</td>`)
                .join('')}
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderCollapsibleSections(product, state) {
  const details = product.details || {};
  const sizeAndFit = product.sizeAndFit || {};
  const care = product.careInstructions || {};
  const delivery = product.deliveryAndReturns || {};
  const storeInfo = product.storeInfo || {};

  // 1. Product Details (fabric intentionally kept hidden)
  const detailsHtml = renderKeyValueRows([
    { label: 'Fit', value: details.fit },
    { label: 'Sleeves', value: details.sleeve },
    { label: 'Neckline / Collar', value: details.neckline },
    { label: 'Closure', value: details.closure },
    { label: 'Pockets', value: details.pockets },
    { label: 'Length', value: details.length },
  ]);

  // 2. Size & Fit
  const chartHtml = renderSizeChart(sizeAndFit.sizeChart);
  const modelHtml = renderKeyValueRows([
    { label: "Model's Height", value: sizeAndFit.modelHeight },
    { label: 'Model Size', value: sizeAndFit.modelSize },
  ]);
  const sizeFitHtml = `${chartHtml}${modelHtml}`;

  // 3. Care Instructions
  const careHtml = renderKeyValueRows([
    { label: 'Washing', value: care.washing },
    { label: 'Drying', value: care.drying },
    { label: 'Ironing', value: care.ironing },
  ]);

  // 4. Delivery & Returns (hidden unless explicitly set on product)
  const deliveryHtml = renderKeyValueRows([
    { label: 'Delivery Time', value: delivery.deliveryTime },
    { label: 'Charges', value: delivery.charges },
    { label: 'Return & Exchange Policy', value: delivery.returnExchangePolicy },
  ]);

  // 5. Store Info (verified store data from product.storeInfo / BRAND)
  const availabilityVal = hasValue(storeInfo.availability)
    ? storeInfo.availability
    : `Available in-store at ${BRAND.name}, ${BRAND.city}`;
  const addressVal = hasValue(storeInfo.address) ? storeInfo.address : BRAND.address;
  const contactVal = hasValue(storeInfo.contact) ? storeInfo.contact : BRAND.phoneFormatted;
  const phoneDigits = String(contactVal || BRAND.phoneDisplay).replace(/[^0-9]/g, '');
  const contactMarkup = phoneDigits
    ? `<a href="tel:+${escapeHtml(phoneDigits)}" class="pdp-inline-link">${escapeHtml(contactVal)}</a> · <a href="${escapeHtml(BRAND.whatsappHref)}" target="_blank" rel="noopener noreferrer" class="pdp-inline-link">WhatsApp ↗</a>`
    : escapeHtml(contactVal);

  const storeHtml = renderKeyValueRows([
    { label: 'Availability', value: availabilityVal },
    { label: 'Address', value: addressVal },
    { label: 'Contact', value: contactMarkup, raw: true },
    {
      label: 'Instagram',
      value: `<a href="${escapeHtml(BRAND.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="pdp-inline-link">${escapeHtml(BRAND.instagramHandle)} ↗</a>`,
      raw: true,
    },
  ]);

  const sections = [
    renderAccordion({ id: 'details', title: 'Product Details', content: detailsHtml }),
    renderAccordion({ id: 'size-fit', title: 'Size & Fit', content: sizeFitHtml }),
    renderAccordion({ id: 'care', title: 'Care Instructions', content: careHtml }),
    renderAccordion({ id: 'delivery', title: 'Delivery & Returns', content: deliveryHtml }),
    renderAccordion({ id: 'store', title: 'Store Info', content: storeHtml }),
  ]
    .filter(Boolean)
    .join('');

  if (!sections) return '';
  return `<div class="pdp-accordions">${sections}</div>`;
}

function getRelatedProducts(catalog, currentProduct) {
  let related = catalog
    .filter(
      (p) =>
        p.id !== currentProduct.id &&
        p.imageStatus === 'approved' &&
        p.active !== false &&
        (p.category === currentProduct.category ||
          (Array.isArray(p.categories) &&
            Array.isArray(currentProduct.categories) &&
            p.categories.some((c) => currentProduct.categories.includes(c))))
    )
    .slice(0, 4);

  if (related.length < 4) {
    const seen = new Set([currentProduct.id, ...related.map((r) => r.id)]);
    for (const p of catalog) {
      if (p.imageStatus === 'approved' && p.active !== false && !seen.has(p.id)) {
        related.push(p);
        seen.add(p.id);
        if (related.length === 4) break;
      }
    }
  }
  return related;
}

function updateDocumentMeta(product) {
  if (!product) {
    document.title = `Product Not Found — ${BRAND.shortName} | ${BRAND.city}`;
    return;
  }
  document.title = `${product.title} — ${BRAND.shortName} | ${BRAND.city}`;
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl && product.description) {
    descEl.setAttribute('content', `${product.title}. ${product.description}`);
  }
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) {
    ogTitle.setAttribute('content', `${product.title} — ${BRAND.shortName}`);
  }
  const ogImg = document.querySelector('meta[property="og:image"]');
  if (ogImg && product.imageStatus === 'approved' && product.cleanImage) {
    ogImg.setAttribute('content', toRootUrl(product.cleanImage));
  }
}

function renderNotFoundSection() {
  return `
    <section class="section pdp-section">
      <div class="container">
        <nav class="pdp-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a></li>
            <li aria-hidden="true">/</li>
            <li><a href="/shop">Shop</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">Not Found</li>
          </ol>
        </nav>

        <div class="pdp-not-found">
          <span class="eyebrow">${escapeHtml(BRAND.shortName)} · ${escapeHtml(BRAND.city)}</span>
          <h1 class="pdp-title">${liveCatalogLoaded ? 'Piece Not Found' : 'Loading Piece…'}</h1>
          <p class="pdp-desc">
            ${
              liveCatalogLoaded
                ? 'We could not find this product in our current catalog. It may have been moved or sold out.'
                : 'Checking our live catalog for this piece.'
            }
          </p>
          <div style="margin-top:1.5rem;display:flex;flex-wrap:wrap;gap:0.75rem;justify-content:center;">
            ${renderCtaButton({ tag: 'a', href: '/shop', label: 'Browse Shop' })}
            ${renderCtaButton({ tag: 'a', href: '/', label: 'Back to Home' })}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderProductSection(state) {
  const catalog = getMergedCatalog(state);
  const product = findProductBySlug(catalog, currentSlug);

  updateDocumentMeta(product);

  if (!product) {
    return renderNotFoundSection();
  }

  const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : SIZE_OPTIONS;
  if (initializedProductId !== product.id) {
    initializedProductId = product.id;
    activeImageIndex = 0;
    const defaultSize = sizes.includes('M') ? 'M' : sizes[0];
    state.detailSize = defaultSize;
    state.detailQty = 1;
  }

  const activeSize = sizes.includes(state.detailSize) ? state.detailSize : sizes[0];
  const sizeStock = getSizeStock(product, activeSize);
  const unavailable = product.active === false || sizeStock <= 0;
  const isWishlisted = state.wishlist.includes(product.id);
  const images = getProductImages(product);
  const safeImgIdx = images.length ? Math.min(activeImageIndex, images.length - 1) : 0;
  const mainImage = images[safeImgIdx] || null;
  const categoryMeta = getCategoryMeta(product);
  const relatedProducts = getRelatedProducts(catalog, product);

  const hasSale =
    typeof product.salePriceINR === 'number' &&
    typeof product.unitPrice === 'number' &&
    product.salePriceINR > 0 &&
    product.salePriceINR < product.unitPrice;

  const stockText = product.active === false
    ? 'Currently unavailable'
    : product.stockBySize
    ? sizeStock <= 0
      ? `Size ${escapeHtml(activeSize)} out of stock`
      : `${sizeStock} available in size ${escapeHtml(activeSize)}`
    : escapeHtml(product.sizeNote || 'Confirmed in store');

  const priceMissing = isPriceMissing(product);
  const displayPrice = priceMissing
    ? 'In-store pricing'
    : product.priceLabel;

  const keyFacts = [
    { label: 'Colour', value: product.color || 'As photographed' },
  ].filter(Boolean);

  const productSlug = getProductSlug(product);

  return `
    <section class="section pdp-section" aria-labelledby="pdp-product-title">
      <div class="container">
        <nav class="pdp-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a></li>
            <li aria-hidden="true">/</li>
            <li><a href="${escapeHtml(categoryMeta.href)}">${escapeHtml(categoryMeta.label)}</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">${escapeHtml(product.title)}</li>
          </ol>
        </nav>

        <div class="pdp-grid">
          <!-- Left: Large product image(s) -->
          <div class="pdp-gallery">
            <div class="pdp-media">
              ${
                mainImage
                  ? `<img
                      src="${escapeHtml(mainImage)}"
                      alt="${escapeHtml(product.title)}"
                      class="pdp-media__img"
                      decoding="async"
                    />`
                  : renderPlaceholderMedia(product.title)
              }
              ${
                product.active === false || product.stockStatus === 'out_of_stock'
                  ? `<span class="stock-corner-tag stock-corner-tag--out">Unavailable</span>`
                  : product.stockStatus === 'low_stock'
                  ? `<span class="stock-corner-tag">Low Stock</span>`
                  : ''
              }
            </div>

            ${
              images.length > 1
                ? `<div class="pdp-thumbs" role="list" aria-label="Product image gallery">
                    ${images
                      .map(
                        (imgUrl, idx) => `
                      <button
                        type="button"
                        class="pdp-thumb ${idx === safeImgIdx ? 'is-active' : ''}"
                        data-action="pdp-select-image"
                        data-image-index="${idx}"
                        aria-label="View image ${idx + 1} of ${escapeHtml(product.title)}"
                      >
                        <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(product.title)} view ${idx + 1}" loading="lazy" />
                      </button>
                    `
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>

          <!-- Right: Product details & purchase actions -->
          <div class="pdp-info">
            <div class="pdp-info__top">
              <a href="${escapeHtml(categoryMeta.href)}" class="eyebrow pdp-category-link">${escapeHtml(product.department || categoryMeta.label)}</a>
              <h1 class="pdp-title" id="pdp-product-title">${escapeHtml(product.title)}</h1>
              <p class="pdp-price">
                ${
                  !priceMissing && hasSale
                    ? `<s class="pdp-price__compare">₹${product.unitPrice.toLocaleString('en-IN')}</s>₹${product.salePriceINR.toLocaleString('en-IN')}`
                    : escapeHtml(displayPrice)
                }
              </p>
              ${
                hasValue(product.description)
                  ? `<p class="pdp-desc">${escapeHtml(product.description)}</p>`
                  : ''
              }
            </div>

            <div class="detail-controls pdp-controls">
              <div class="detail-control-block">
                <div class="detail-label">
                  <span>Size Selection</span>
                  <span style="color:var(--color-text-subtle);">${stockText}</span>
                </div>
                <div class="size-pills">
                  ${sizes
                    .map((sz) => {
                      const sAvail = getSizeStock(product, sz);
                      return `
                        <button
                          type="button"
                          class="size-pill ${activeSize === sz ? 'is-active' : ''}"
                          data-action="set-detail-size"
                          data-size="${escapeHtml(sz)}"
                          ${product.stockBySize && sAvail <= 0 ? 'style="opacity:0.45;"' : ''}
                        >
                          ${escapeHtml(sz)}
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>

              ${
                priceMissing
                  ? ''
                  : `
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
              `
              }
            </div>

            <div class="pdp-actions">
              ${
                priceMissing
                  ? renderCtaButton({
                      tag: 'a',
                      href: BRAND.instagramUrl,
                      target: '_blank',
                      rel: 'noopener noreferrer',
                      label: 'Enquire on Instagram',
                      block: true,
                    })
                  : `
              <div class="pdp-actions__row">
                ${renderCtaButton({
                  label: unavailable ? 'Out of Stock' : 'Add to Cart',
                  block: true,
                  attrs: `data-action="detail-add-cart" data-product-id="${escapeHtml(product.id)}"${unavailable ? ' disabled' : ''}`,
                })}
                ${renderCtaButton({
                  label: 'Buy Now',
                  block: true,
                  attrs: `data-action="buy-now" data-product-id="${escapeHtml(product.id)}"${unavailable ? ' disabled' : ''}`,
                })}
              </div>
              `
              }
              ${renderCtaButton({
                label: isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist',
                block: true,
                attrs: `data-action="toggle-wishlist" data-product-id="${escapeHtml(product.id)}"`,
              })}
              ${renderCtaButton({
                tag: 'a',
                href: `/virtual-tryon.html?product=${encodeURIComponent(productSlug)}&size=${encodeURIComponent(activeSize)}`,
                label: '✨ AI Virtual Try-On',
                block: true,
              })}
            </div>

            <div class="modal-facts pdp-facts">
              ${keyFacts
                .map(
                  (fact) => `
                <div class="modal-fact-row">
                  <span>${escapeHtml(fact.label)}</span>
                  <span style="text-align:right;">${escapeHtml(fact.value)}</span>
                </div>
              `
                )
                .join('')}
              ${
                hasValue(product.sourcePostUrl)
                  ? `
                <div class="modal-fact-row">
                  <span>Instagram Post</span>
                  <a href="${escapeHtml(product.sourcePostUrl)}" target="_blank" rel="noopener noreferrer" class="pdp-inline-link">
                    View Original Reel ↗
                  </a>
                </div>
              `
                  : ''
              }
            </div>

            ${renderCollapsibleSections(product, state)}
          </div>
        </div>
      </div>
    </section>

    ${
      relatedProducts.length
        ? `
      <section class="section pdp-related" aria-labelledby="pdp-related-heading">
        <div class="container">
          <div class="section-header pdp-related__header">
            <div>
              <span class="eyebrow">From ${escapeHtml(BRAND.shortName)}</span>
              <h2 class="section-title" id="pdp-related-heading">You may also like</h2>
            </div>
            ${renderCtaButton({
              tag: 'a',
              href: '/shop',
              label: 'View All Pieces',
              size: 'sm',
            })}
          </div>
          <div class="related-grid pdp-related__grid">
            ${relatedProducts
              .map(
                (rp) => `
              <a
                href="${escapeHtml(getProductUrl(rp))}"
                class="related-card pdp-related-card"
              >
                <div class="related-card__media">
                  <img src="${escapeHtml(toRootUrl(rp.cleanImage))}" alt="${escapeHtml(rp.title)}" loading="lazy" decoding="async" />
                </div>
                <div class="related-card__dept">${escapeHtml(rp.department)}</div>
                <div class="related-card__title">${escapeHtml(rp.title)}</div>
                <div class="related-card__price">${escapeHtml(rp.priceLabel)}</div>
              </a>
            `
              )
              .join('')}
          </div>
        </div>
      </section>
    `
        : ''
    }
  `;
}

function normalizeUrlsForProductPage(root) {
  // Rewrite homepage hash links inside shared header, mobile drawer, and footer
  root
    .querySelectorAll('.site-header a[href^="#"], .drawer--left a[href^="#"], .site-footer a[href^="#"]')
    .forEach((a) => {
      const href = a.getAttribute('href');
      if (href) a.setAttribute('href', `/${href}`);
    });

  // Footer category links should navigate to the Shop page filtered by that category
  root.querySelectorAll('.site-footer a[data-filter-category]').forEach((a) => {
    const cat = a.getAttribute('data-filter-category');
    if (cat) a.setAttribute('href', `/shop?category=${encodeURIComponent(cat)}`);
  });

  // Normalize any relative "./..." asset or page URLs because this page lives at /products/[slug]
  root.querySelectorAll('img[src^="./"]').forEach((img) => {
    const src = img.getAttribute('src');
    if (src) img.setAttribute('src', toRootUrl(src));
  });
  root.querySelectorAll('a[href^="./"]').forEach((a) => {
    const href = a.getAttribute('href');
    if (href) a.setAttribute('href', toRootUrl(href));
  });

  // Keep header solid over light product background
  const header = root.querySelector('#site-header');
  if (header) header.classList.add('is-scrolled');
}

function syncBadges(state) {
  const bagCount = getCartTotalCount(state.bag);
  const bagBadge = document.getElementById('bag-badge');
  if (bagBadge) {
    bagBadge.textContent = String(bagCount);
    bagBadge.classList.toggle('is-visible', bagCount > 0);
  }
  document.querySelectorAll('.nav-link--action[data-drawer="wishlist"]').forEach((el) => {
    el.textContent = state.wishlist.length ? `Wishlist (${state.wishlist.length})` : 'Wishlist';
  });
  document.querySelectorAll('.nav-link--action[data-drawer="bag"]').forEach((el) => {
    el.textContent = bagCount ? `Bag (${bagCount})` : 'Bag';
  });
}

function syncBodyScrollLock(state) {
  const anyModal = Boolean(
    state.activeDrawer || state.searchOpen || state.reviewOpen || state.checkoutOpen
  );
  document.body.classList.toggle('no-scroll', anyModal);
}

function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderShell() {
  const root = document.getElementById('product-root');
  if (!root) return;
  const state = store.getState();

  root.innerHTML = `
    ${renderNavbar(state)}
    <main id="main-content" class="pdp-main">
      <div id="pdp-mount">
        ${renderProductSection(state)}
      </div>
    </main>
    ${renderFooter()}
    <div id="overlays-mount">
      ${renderOverlays(state)}
    </div>
  `;

  normalizeUrlsForProductPage(root);
  syncBadges(state);
  syncBodyScrollLock(state);
}

function handleStateUpdate(state) {
  const pdpMount = document.getElementById('pdp-mount');
  if (pdpMount) {
    pdpMount.innerHTML = renderProductSection(state);
  }

  const overlaysMount = document.getElementById('overlays-mount');
  const wasSearchFocused = document.activeElement?.id === 'search-input';
  if (overlaysMount) {
    overlaysMount.innerHTML = renderOverlays(state);
  }

  const root = document.getElementById('product-root');
  if (root) normalizeUrlsForProductPage(root);

  syncBadges(state);
  syncBodyScrollLock(state);

  if (state.searchOpen) {
    const input = document.getElementById('search-input');
    if (input && (wasSearchFocused || !state.searchQuery)) {
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  }
}

async function ensurePaymentConfig(forceRefresh = false) {
  if (!forceRefresh && store.getState().paymentConfig) return store.getState().paymentConfig;
  const cfg = await fetchPaymentConfig();
  if (cfg) store.setPaymentConfig(cfg);
  return cfg;
}

async function syncCatalogAndSettings() {
  const [live, pubSettings, vtonCfg] = await Promise.all([
    fetchLiveProducts(),
    fetchPublicStoreSettings(),
    fetchVtonConfig(),
  ]);
  liveCatalogLoaded = true;
  if (live) store.setLiveProducts(live);
  if (pubSettings) store.setStoreSettings(pubSettings);
  if (vtonCfg) store.setVtonConfig(vtonCfg);
  if (!live) {
    const pdpMount = document.getElementById('pdp-mount');
    if (pdpMount) pdpMount.innerHTML = renderProductSection(store.getState());
  }
}

async function syncOrderHistory() {
  const { orderIds } = store.getState();
  if (!orderIds || !orderIds.length) {
    store.setOrders([], false);
    return;
  }
  store.setOrdersLoading(true);
  const orders = await fetchCustomerOrders(orderIds);
  store.setOrders(orders, false);
}

function tryAddToCart(productId, size = 'M', qty = 1, openBag = true) {
  const state = store.getState();
  const product = getMergedCatalog(state).find((p) => p.id === productId);
  if (!product || product.active === false) return;
  const avail = getSizeStock(product, size);
  const existingQty = state.bag.find((i) => i.productId === productId && i.size === size)?.quantity || 0;
  if (avail <= 0 || existingQty + qty > avail) {
    alert(
      avail <= 0
        ? `${product.title} (Size ${size}) is currently out of stock.`
        : `Only ${avail} unit(s) available for ${product.title} (Size ${size}).`
    );
    return;
  }
  store.addToCart(productId, size, qty, openBag);
}

function readCheckoutFormDraft() {
  const form = document.getElementById('checkout-form');
  if (!form) return store.getState().customerDraft;
  const fd = new FormData(form);
  const draft = {
    fullName: String(fd.get('fullName') || ''),
    phone: String(fd.get('phone') || ''),
    email: String(fd.get('email') || ''),
    address: String(fd.get('address') || ''),
    city: String(fd.get('city') || ''),
    state: String(fd.get('state') || 'Maharashtra'),
    pinCode: String(fd.get('pinCode') || ''),
  };
  store.updateCustomerDraft(draft);
  return draft;
}

async function handleStoreReservationSubmit() {
  const draft = readCheckoutFormDraft();
  const v = validateCustomerForm(draft);
  if (!v.valid) {
    store.setCheckoutState('error', 'Please review the highlighted customer and address fields.', v.errors);
    return;
  }
  const s = store.getState();
  if (!s.bag.length) {
    store.setCheckoutState('error', 'Your shopping bag is empty.');
    return;
  }
  store.setCheckoutState('creating_order', null, {});
  const res = await createStoreReservation({
    customer: v.clean,
    items: s.bag,
    idempotencyKey: s.checkoutIdempotencyKey,
  });
  if (!res.ok || !res.data.order) {
    store.setCheckoutState('error', res.data.error || 'Could not submit store reservation.', res.data.fieldErrors || {});
    return;
  }
  store.confirmOrder(res.data.order, true);
  syncCatalogAndSettings();
}

async function handleRazorpayPayment() {
  const draft = readCheckoutFormDraft();
  const v = validateCustomerForm(draft);
  if (!v.valid) {
    store.setCheckoutState('error', 'Please fill in all required delivery fields accurately.', v.errors);
    return;
  }
  const s = store.getState();
  if (!s.bag.length) {
    store.setCheckoutState('error', 'Your shopping bag is empty.');
    return;
  }

  store.setCheckoutState('creating_order', null, {});
  const created = await createServerPaymentOrder({
    customer: v.clean,
    items: s.bag,
    idempotencyKey: s.checkoutIdempotencyKey,
  });

  if (!created.ok || !created.data.razorpayOrderId) {
    store.setCheckoutState(
      'error',
      created.data.error || 'Unable to initiate online payment order.',
      created.data.fieldErrors || {}
    );
    return;
  }

  if (created.data.alreadyPaid && created.data.order) {
    store.confirmOrder(created.data.order, true);
    return;
  }

  const orderData = created.data;
  if (!orderData.keyId || String(orderData.razorpayOrderId).startsWith('order_test_')) {
    store.setCheckoutState(
      'error',
      'Online Razorpay checkout script only runs with live/test Razorpay merchant credentials configured on the server.'
    );
    return;
  }

  try {
    await loadRazorpayScript();
  } catch (err) {
    store.setCheckoutState('error', err.message || 'Could not load Razorpay checkout.');
    return;
  }

  store.setCheckoutState('awaiting_payment', null, {});

  const rzp = new window.Razorpay({
    key: orderData.keyId,
    amount: orderData.amountPaise,
    currency: orderData.currency || 'INR',
    name: BRAND.shortName,
    description: `${BRAND.city} Order ${orderData.orderId}`,
    order_id: orderData.razorpayOrderId,
    prefill: {
      name: v.clean.fullName,
      email: v.clean.email,
      contact: v.clean.phone,
    },
    notes: {
      orderId: orderData.orderId,
      city: v.clean.city,
    },
    theme: { color: '#111110' },
    modal: {
      ondismiss: () => {
        if (store.getState().checkoutStatus === 'awaiting_payment') {
          store.setCheckoutState('idle', 'Payment was cancelled before completion. Your cart remains saved.');
        }
      },
    },
    handler: async (rzpResponse) => {
      store.setCheckoutState('verifying', null, {});
      const ver = await verifyServerPayment({
        orderId: orderData.orderId,
        razorpay_order_id: rzpResponse.razorpay_order_id,
        razorpay_payment_id: rzpResponse.razorpay_payment_id,
        razorpay_signature: rzpResponse.razorpay_signature,
      });
      if (!ver.ok || !ver.data.verified || !ver.data.order) {
        store.setCheckoutState(
          'error',
          ver.data.error || 'Payment verification failed on server. Order was not confirmed.'
        );
        return;
      }
      store.confirmOrder(ver.data.order, true);
      syncCatalogAndSettings();
    },
  });

  rzp.on('payment.failed', (resp) => {
    const desc = resp?.error?.description || 'Payment failed. Please retry or choose another payment method.';
    store.setCheckoutState('error', desc);
  });
  rzp.open();
}

function bindEvents() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      store.closeOverlays();
    }
  });

  document.addEventListener(
    'toggle',
    (e) => {
      const target = e.target;
      if (target && target.matches && target.matches('details.pdp-accordion')) {
        const id = target.getAttribute('data-accordion-id');
        if (id) accordionState.set(id, target.open);
      }
    },
    true
  );

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!target) return;
    if (target.id === 'search-input') {
      store.setSearchQuery(target.value);
      return;
    }
    if (target.closest('#checkout-form') && target.name) {
      store.updateCustomerDraft({ [target.name]: target.value });
    }
  });

  document.addEventListener('change', (e) => {
    const target = e.target;
    if (!target) return;
    if (target.closest('#checkout-form') && target.name) {
      store.updateCustomerDraft({ [target.name]: target.value });
    }
  });

  document.addEventListener('submit', (e) => {
    if (e.target && e.target.id === 'checkout-form') {
      e.preventDefault();
      handleStoreReservationSubmit();
    }
  });

  document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    const productId = actionEl.getAttribute('data-product-id');

    switch (action) {
      case 'pdp-select-image': {
        const idx = Number(actionEl.getAttribute('data-image-index'));
        if (!Number.isNaN(idx)) {
          activeImageIndex = idx;
          const pdpMount = document.getElementById('pdp-mount');
          if (pdpMount) pdpMount.innerHTML = renderProductSection(store.getState());
        }
        break;
      }
      case 'toggle-wishlist':
        if (productId) store.toggleWishlist(productId);
        break;
      case 'add-bag':
        if (productId) tryAddToCart(productId, 'M', 1, true);
        break;
      case 'detail-add-cart':
        if (productId) {
          const s = store.getState();
          tryAddToCart(productId, s.detailSize, s.detailQty, true);
        }
        break;
      case 'buy-now':
        if (productId) {
          const s = store.getState();
          tryAddToCart(productId, s.detailSize, s.detailQty, false);
          if (store.getState().bag.length) {
            store.openCheckout();
            ensurePaymentConfig(true);
          }
        }
        break;
      case 'set-detail-size':
        store.setDetailSize(actionEl.getAttribute('data-size') || 'M');
        break;
      case 'detail-qty-inc':
        store.setDetailQty(store.getState().detailQty + 1);
        break;
      case 'detail-qty-dec':
        store.setDetailQty(store.getState().detailQty - 1);
        break;
      case 'cart-inc':
        if (productId) {
          tryAddToCart(productId, actionEl.getAttribute('data-size') || 'M', 1, false);
        }
        break;
      case 'cart-dec':
        if (productId) {
          store.updateCartQty(productId, actionEl.getAttribute('data-size') || 'M', -1);
        }
        break;
      case 'remove-bag':
        if (productId) {
          store.removeFromCart(productId, actionEl.getAttribute('data-size') || 'M');
        }
        break;
      case 'open-checkout':
        store.openCheckout();
        ensurePaymentConfig();
        break;
      case 'pay-razorpay':
        handleRazorpayPayment();
        break;
      case 'refresh-orders':
        syncOrderHistory();
        break;
      case 'open-review':
        store.openReview('all');
        break;
      case 'set-review-filter':
        store.setReviewFilter(actionEl.getAttribute('data-filter') || 'all');
        break;
      case 'download-review-json': {
        const summary = computeImageAuditSummary();
        triggerFileDownload(
          'thebrandtown-image-audit-report.json',
          JSON.stringify(summary, null, 2),
          'application/json'
        );
        break;
      }
      case 'download-review-html':
        triggerFileDownload(
          'thebrandtown-before-after-review.html',
          buildDownloadableHtmlReport(),
          'text/html'
        );
        break;
      case 'open-drawer': {
        const dr = actionEl.getAttribute('data-drawer');
        store.openDrawer(dr);
        if (dr === 'bag') ensurePaymentConfig();
        if (dr === 'account') syncOrderHistory();
        break;
      }
      case 'open-search':
        store.openSearch();
        break;
      case 'close-overlays':
      case 'mobile-nav-link':
        store.closeOverlays();
        break;
      default:
        break;
    }
  });
}

let _hdrObserver = null;
function syncHeaderHeightVar() {
  const hdr = document.querySelector('.site-header');
  if (!hdr) return;
  const update = () => {
    const h = Math.round(hdr.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--tbt-header-height', `${h}px`);
  };
  update();
  if (!_hdrObserver && typeof ResizeObserver !== 'undefined') {
    _hdrObserver = new ResizeObserver(update);
    _hdrObserver.observe(hdr);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  currentSlug = getSlugFromLocation();

  renderShell();
  syncHeaderHeightVar();
  window.addEventListener('resize', syncHeaderHeightVar, { passive: true });
  bindEvents();
  store.subscribe(handleStateUpdate);

  ensurePaymentConfig();
  syncOrderHistory();
  syncCatalogAndSettings();
});
