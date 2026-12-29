import { store } from './state/store.js';
import { BRAND } from './data/brand.js';
import { FILTER_CATEGORIES } from './data/navigation.js?v=3';
import { getMergedCatalog, getProductEffectivePrice, getSizeStock, hasRealPhoto } from './data/liveCatalog.js';
import { renderNavbar, getCartTotalCount } from './components/Navbar.js?v=3';
import { renderFooter } from './components/Footer.js?v=6';
import { renderOverlays } from './components/Drawers.js?v=4';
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

const CATEGORY_LABEL_OVERRIDES = {
  all: 'All',
  mens: 'Men',
  womens: 'Women',
};

let shopCategory = 'all';
let shopSort = 'featured';

function getShopProducts(state) {
  const seen = new Set();
  const catalog = getMergedCatalog(state).filter((p) => {
    if (!hasRealPhoto(p) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });

  let list =
    !shopCategory || shopCategory === 'all'
      ? [...catalog]
      : catalog.filter(
          (p) => p.category === shopCategory || (Array.isArray(p.categories) && p.categories.includes(shopCategory))
        );

  if (shopSort === 'price-asc') {
    list.sort((a, b) => {
      const pa = getProductEffectivePrice(a);
      const pb = getProductEffectivePrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pa - pb;
    });
  } else if (shopSort === 'price-desc') {
    list.sort((a, b) => {
      const pa = getProductEffectivePrice(a);
      const pb = getProductEffectivePrice(b);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pb - pa;
    });
  }

  return { catalog, list };
}

function getShopCategories(catalog) {
  const dataCats = new Set();
  catalog.forEach((p) => {
    if (p.category) dataCats.add(p.category);
    if (Array.isArray(p.categories)) p.categories.forEach((c) => dataCats.add(c));
  });

  const ordered = [];
  const added = new Set();

  for (const cat of FILTER_CATEGORIES) {
    if (cat.id === 'all' || cat.id === 'mens' || cat.id === 'womens' || dataCats.has(cat.id)) {
      if (!added.has(cat.id)) {
        ordered.push({
          id: cat.id,
          label: CATEGORY_LABEL_OVERRIDES[cat.id] || cat.label,
        });
        added.add(cat.id);
      }
    }
  }

  // Include any additional category slug present in live/admin product data
  for (const slug of dataCats) {
    if (!added.has(slug)) {
      const label = slug
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      ordered.push({ id: slug, label });
      added.add(slug);
    }
  }

  return ordered;
}

function renderShopCard(product) {
  const hasSale =
    typeof product.salePriceINR === 'number' &&
    typeof product.unitPrice === 'number' &&
    product.salePriceINR > 0 &&
    product.salePriceINR < product.unitPrice;
  const priceClass = product.isVerifiedPrice
    ? 'shop-card__price'
    : 'shop-card__price shop-card__price--inquiry';
  const detailUrl = `/?product=${encodeURIComponent(product.id)}`;
  const unavailable = product.active === false || product.stockStatus === 'out_of_stock';
  const hasCleanImage = product.imageStatus === 'approved' && Boolean(product.cleanImage);

  return `
    <article class="shop-card" data-product-id="${escapeHtml(product.id)}">
      <div class="shop-card__media">
        <a
          href="${escapeHtml(detailUrl)}"
          class="product-card__media-link"
          data-action="quick-view"
          data-product-id="${escapeHtml(product.id)}"
          aria-label="View ${escapeHtml(product.title)}"
        >
          <img
            src="${escapeHtml(product.cleanImage)}"
            alt="${escapeHtml(product.title)}"
            class="shop-card__img"
            loading="lazy"
            decoding="async"
          />
        </a>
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

      <div class="shop-card__body">
        <h2 class="shop-card__title">
          <a
            href="${escapeHtml(detailUrl)}"
            data-action="quick-view"
            data-product-id="${escapeHtml(product.id)}"
          >
            ${escapeHtml(product.title)}
          </a>
        </h2>
        <p class="${priceClass}">
          ${
            hasSale
              ? `<s style="opacity:0.55;margin-right:0.35rem;">₹${product.unitPrice.toLocaleString('en-IN')}</s>₹${product.salePriceINR.toLocaleString('en-IN')}`
              : escapeHtml(product.priceLabel)
          }
        </p>
        <div class="shop-card__action">
          ${renderCtaButton({
            tag: 'a',
            href: detailUrl,
            label: 'View',
            size: 'sm',
            block: true,
            attrs: `data-action="quick-view" data-product-id="${escapeHtml(product.id)}"`,
          })}
        </div>
      </div>
    </article>
  `;
}

function renderShopCatalogSection(state) {
  const { catalog, list } = getShopProducts(state);
  const categories = getShopCategories(catalog);

  return `
    <section class="section shop-section" aria-labelledby="shop-heading">
      <div class="container">
        <div class="section-header shop-header">
          <div>
            <span class="eyebrow">The Brand Town · Pune</span>
            <h1 class="section-title" id="shop-heading">Shop</h1>
          </div>
          <p class="section-subtitle">
            Browse verified in-store styles from ${escapeHtml(BRAND.instagramHandle)}. Click any piece to view sizes, availability, and details.
          </p>
        </div>

        <div class="filter-bar shop-filter-bar">
          <div class="filter-tabs" role="tablist" aria-label="Filter products by category">
            ${categories
              .map(
                (cat) => `
              <button
                type="button"
                role="tab"
                aria-selected="${shopCategory === cat.id ? 'true' : 'false'}"
                class="filter-tab ${shopCategory === cat.id ? 'is-active' : ''}"
                data-action="shop-category"
                data-category="${escapeHtml(cat.id)}"
              >
                ${escapeHtml(cat.label)}
              </button>
            `
              )
              .join('')}
          </div>

          <div class="catalog-tools">
            <label for="shop-sort" class="sr-only">Sort products by price</label>
            <select id="shop-sort" class="catalog-sort-select" aria-label="Sort products by price">
              <option value="featured" ${shopSort === 'featured' ? 'selected' : ''}>Sort: Featured</option>
              <option value="price-asc" ${shopSort === 'price-asc' ? 'selected' : ''}>Price: Low to High</option>
              <option value="price-desc" ${shopSort === 'price-desc' ? 'selected' : ''}>Price: High to Low</option>
            </select>
            <span class="catalog-count" id="shop-count">
              ${list.length} ${list.length === 1 ? 'Piece' : 'Pieces'}
            </span>
          </div>
        </div>

        <div class="shop-grid" id="shop-grid">
          ${
            list.length
              ? list.map(renderShopCard).join('')
              : `<p class="shop-empty">No pieces found in this category yet.</p>`
          }
        </div>
      </div>
    </section>
  `;
}

function normalizeNavLinksForShop(root) {
  // Rewrite in-page homepage hash links inside shared header, mobile drawer, and footer
  root.querySelectorAll('.site-header a[href^="#"], .drawer--left a[href^="#"], .site-footer a[href^="#"]').forEach((a) => {
    const href = a.getAttribute('href');
    if (href) {
      a.setAttribute('href', `/${href}`);
    }
  });

  // Ensure brand header stays solid/readable over light background and highlight Shop link
  const header = root.querySelector('#site-header');
  if (header) header.classList.add('is-scrolled');

  root.querySelectorAll('.nav-right-links a[href="/shop"], .drawer--left a[href="/shop"]').forEach((a) => {
    a.classList.add('is-active');
    a.setAttribute('aria-current', 'page');
  });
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
    state.activeDrawer ||
      state.quickViewProductId ||
      state.searchOpen ||
      state.reviewOpen ||
      state.checkoutOpen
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
  const root = document.getElementById('shop-root');
  if (!root) return;
  const state = store.getState();

  root.innerHTML = `
    ${renderNavbar(state)}
    <main id="main-content" class="shop-main">
      <div id="shop-catalog-mount">
        ${renderShopCatalogSection(state)}
      </div>
    </main>
    ${renderFooter()}
    <div id="overlays-mount">
      ${renderOverlays(state)}
    </div>
  `;

  normalizeNavLinksForShop(root);
  syncBadges(state);
  syncBodyScrollLock(state);
}

function refreshCatalog() {
  const mount = document.getElementById('shop-catalog-mount');
  if (mount) {
    mount.innerHTML = renderShopCatalogSection(store.getState());
  }
}

let prevLiveProducts = store.getState().liveProducts;

function handleStateUpdate(state) {
  if (state.liveProducts !== prevLiveProducts) {
    prevLiveProducts = state.liveProducts;
    refreshCatalog();
  }

  syncBadges(state);

  const wasSearchFocused = document.activeElement?.id === 'search-input';
  const overlaysMount = document.getElementById('overlays-mount');
  if (overlaysMount) {
    overlaysMount.innerHTML = renderOverlays(state);
    const root = document.getElementById('shop-root');
    if (root) normalizeNavLinksForShop(root);
  }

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
  if (live) store.setLiveProducts(live);
  if (pubSettings) store.setStoreSettings(pubSettings);
  if (vtonCfg) store.setVtonConfig(vtonCfg);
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
    if (target.id === 'shop-sort') {
      shopSort = target.value || 'featured';
      refreshCatalog();
      return;
    }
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

  // Track touch vs mouse so real touch phones reveal card actions on first tap and open details on second tap
  let lastPointerType = 'mouse';
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType) lastPointerType = e.pointerType;
    },
    { passive: true, capture: true }
  );
  document.addEventListener(
    'click',
    (e) => {
      const card = e.target.closest('.product-card, .shop-card');
      if (!card) {
        document.querySelectorAll('.is-touch-revealed').forEach((el) => el.classList.remove('is-touch-revealed'));
        return;
      }
      if (lastPointerType === 'touch' && e.target.closest('.product-card__media-link')) {
        if (!card.classList.contains('is-touch-revealed')) {
          e.preventDefault();
          e.stopPropagation();
          document.querySelectorAll('.is-touch-revealed').forEach((el) => {
            if (el !== card) el.classList.remove('is-touch-revealed');
          });
          card.classList.add('is-touch-revealed');
        }
      }
    },
    true
  );

  document.addEventListener('click', (e) => {
    const footerFilter = e.target.closest('.site-footer [data-filter-category]');
    if (footerFilter) {
      e.preventDefault();
      shopCategory = footerFilter.getAttribute('data-filter-category') || 'all';
      refreshCatalog();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    const productId = actionEl.getAttribute('data-product-id');

    switch (action) {
      case 'shop-category':
        shopCategory = actionEl.getAttribute('data-category') || 'all';
        refreshCatalog();
        break;
      case 'quick-view':
        if (productId && getMergedCatalog(store.getState()).some((p) => p.id === productId)) {
          e.preventDefault();
          store.openQuickView(productId);
        }
        break;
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
  const params = new URLSearchParams(window.location.search);
  const urlCat = params.get('category');
  if (urlCat) shopCategory = urlCat;

  renderShell();
  syncHeaderHeightVar();
  window.addEventListener('resize', syncHeaderHeightVar, { passive: true });
  bindEvents();
  store.subscribe(handleStateUpdate);

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => {
      ensurePaymentConfig();
      syncOrderHistory();
      syncCatalogAndSettings();
    });
  } else {
    setTimeout(() => {
      ensurePaymentConfig();
      syncOrderHistory();
      syncCatalogAndSettings();
    }, 300);
  }

  const urlProd = params.get('product');
  if (urlProd) {
    setTimeout(() => store.openQuickView(urlProd), 120);
  }
});
