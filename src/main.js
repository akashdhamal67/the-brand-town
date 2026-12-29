import { store } from './state/store.js';
import { BRAND } from './data/brand.js';
import { getMergedCatalog, getSizeStock } from './data/liveCatalog.js';
import { renderCinematicIntro } from './components/CinematicIntro.js?v=2';
import { renderNavbar, renderCampaignRibbon, getCartTotalCount } from './components/Navbar.js?v=3';
import { renderHero } from './components/Hero.js?v=4';
import { renderTrendingCollections } from './components/TrendingCollections.js?v=4';
import {
  renderFeaturedCatalog,
  getFilteredProducts,
  renderCatalogActions,
  getCatalogInitialCount,
  getCatalogBatchSize,
  MOBILE_CATALOG_BREAKPOINT,
} from './components/FeaturedCatalog.js?v=6';
import { renderProductCard } from './components/ProductCard.js?v=3';
import { renderShowroom3D, getApprovedShowroomProducts } from './components/Showroom3D.js?v=4';
import { renderShopTheLook, initShopTheLookVideos } from './components/ShopTheLook.js?v=5';
import { renderBrandStory } from './components/BrandStory.js?v=5';
import { renderVisitStore } from './components/VisitStore.js?v=5';
import { renderFooter } from './components/Footer.js?v=6';
import { renderOverlays, computeBagSummary } from './components/Drawers.js?v=4';
import { computeImageAuditSummary, buildDownloadableHtmlReport } from './components/ImageReviewModal.js?v=2';
import { Icons } from './components/Icons.js';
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
import {
  initParticles,
  animateIntroEntrance,
  animateIntroExit,
  initScrollAnimations,
} from './modules/motion.js';
import { initMobileSliders } from './modules/mobileSliders.js?v=2';

let revealObserver = null;
let cleanupParticles = () => {};

function observeReveals(root = document) {
  const els = root.querySelectorAll('.reveal:not(.is-visible)');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.05, rootMargin: '0px 0px -20px 0px' }
    );
  }
  els.forEach((el) => revealObserver.observe(el));
}

function attachHeroVideoFallback() {
  const video = document.getElementById('hero-video');
  if (!video) return;

  const showPosterFallback = () => {
    video.style.display = 'none';
    const media = document.getElementById('hero-media');
    if (media && !media.querySelector('.hero__fallback-img')) {
      const img = document.createElement('img');
      img.src = './assets/images/hero-poster.jpg';
      img.alt = 'THE BRAND TOWN — Fashion campaign outerwear';
      img.className = 'hero__fallback-img';
      media.prepend(img);
    }
  };

  video.addEventListener('error', showPosterFallback);

  const playPromise = video.play?.();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      // Keep video poster / fallback image clean if autoplay blocked
    });
  }
}

function revealVisibleOrAbove() {
  const vh = window.innerHeight || 900;
  document.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top <= vh * 0.98) {
      el.classList.add('is-visible');
    }
  });
}

function updateHeaderScrollState() {
  const header = document.getElementById('site-header');
  if (!header) return;
  header.classList.toggle('is-scrolled', window.scrollY > 40);
  revealVisibleOrAbove();
}

function syncBadgesAndHearts(state) {
  const set = new Set(state.wishlist);
  document.querySelectorAll('[data-action="toggle-wishlist"]').forEach((btn) => {
    const id = btn.getAttribute('data-product-id');
    const active = set.has(id);
    if (btn.classList.contains('card-icon-btn')) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-label', active ? 'Remove from wishlist' : 'Save to wishlist');
      btn.innerHTML = active ? Icons.heartFilled : Icons.heart;
    }
  });

  const wishBadge = document.getElementById('wishlist-badge');
  if (wishBadge) {
    wishBadge.textContent = String(state.wishlist.length);
    wishBadge.classList.toggle('is-visible', state.wishlist.length > 0);
  }

  const bagCount = getCartTotalCount(state.bag);
  const bagBadge = document.getElementById('bag-badge');
  if (bagBadge) {
    bagBadge.textContent = String(bagCount);
    bagBadge.classList.toggle('is-visible', bagCount > 0);
  }

  // Keep desktop nav action button counts synchronized without full shell re-render
  document.querySelectorAll('.nav-link--action[data-drawer="wishlist"]').forEach((el) => {
    el.textContent = state.wishlist.length ? `Wishlist (${state.wishlist.length})` : 'Wishlist';
  });
  document.querySelectorAll('.nav-link--action[data-drawer="bag"]').forEach((el) => {
    el.textContent = bagCount ? `Bag (${bagCount})` : 'Bag';
  });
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

function syncBodyScrollLock(state) {
  const anyModal = Boolean(
    state.introOpen ||
      state.activeDrawer ||
      state.quickViewProductId ||
      state.searchOpen ||
      state.reviewOpen ||
      state.checkoutOpen
  );
  document.body.classList.toggle('no-scroll', anyModal);
}

function mountIntro(state) {
  const introMount = document.getElementById('intro-mount');
  if (!introMount) return;
  cleanupParticles();
  introMount.innerHTML = renderCinematicIntro(state.introOpen);
  if (state.introOpen) {
    cleanupParticles = initParticles('intro-particles');
    animateIntroEntrance();
  }
}

function renderStaticShell() {
  const state = store.getState();
  const app = document.getElementById('app-root');
  if (!app) return;

  app.innerHTML = `
    <div id="intro-mount">${renderCinematicIntro(state.introOpen)}</div>
    ${renderNavbar(state)}
    <main id="main-content">
      ${renderHero()}
      ${renderCampaignRibbon()}
      ${renderTrendingCollections()}
      <div id="featured-mount">
        ${renderFeaturedCatalog(state)}
      </div>
      <div id="showroom-mount">
        ${renderShowroom3D(state)}
      </div>
      ${renderShopTheLook()}
      ${renderBrandStory()}
      ${renderVisitStore()}
    </main>
    ${renderFooter()}
    <div id="overlays-mount">
      ${renderOverlays(state)}
    </div>
  `;

  if (state.introOpen) {
    cleanupParticles = initParticles('intro-particles');
    animateIntroEntrance();
  }
  attachHeroVideoFallback();
  initShopTheLookVideos(app);
  initScrollAnimations();
  observeReveals(app);
  initMobileSliders(app);
  updateHeaderScrollState();
  syncBodyScrollLock(state);
}

let prevIntroOpen = store.getState().introOpen;
let prevCategory = store.getState().activeCategory;
let prevSortBy = store.getState().sortBy;
let prevFeaturedVisibleCount = store.getState().featuredVisibleCount;
let prevLiveProducts = store.getState().liveProducts;
let prevShowroomIndex = store.getState().showroomIndex;
let prevShowroomSize = store.getState().showroomSize;
let prevShowroomFallback = store.getState().showroomFallback;

function handleStateUpdate(state) {
  if (state.introOpen !== prevIntroOpen) {
    prevIntroOpen = state.introOpen;
    mountIntro(state);
    if (!state.introOpen && window.ScrollTrigger) {
      setTimeout(() => window.ScrollTrigger.refresh(), 60);
    }
  }

  const catalogDirty =
    state.activeCategory !== prevCategory ||
    state.sortBy !== prevSortBy ||
    state.liveProducts !== prevLiveProducts;

  if (catalogDirty) {
    prevCategory = state.activeCategory;
    prevSortBy = state.sortBy;
    prevFeaturedVisibleCount = state.featuredVisibleCount;
    const featuredMount = document.getElementById('featured-mount');
    if (featuredMount) {
      featuredMount.innerHTML = renderFeaturedCatalog(state);
      observeReveals(featuredMount);
      initMobileSliders(featuredMount);
      featuredMount.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
      if (window.ScrollTrigger) {
        setTimeout(() => window.ScrollTrigger.refresh(), 40);
      }
    }
  } else if (state.featuredVisibleCount !== prevFeaturedVisibleCount) {
    prevFeaturedVisibleCount = state.featuredVisibleCount;
    const featuredMount = document.getElementById('featured-mount');
    const grid = document.getElementById('catalog-grid');

    if (state.featuredVisibleCount !== null && grid) {
      const items = getFilteredProducts(state.activeCategory, state.sortBy, state);
      const startIdx = grid.querySelectorAll('.product-card').length;
      const newItems = items.slice(startIdx, state.featuredVisibleCount);

      if (newItems.length) {
        const temp = document.createElement('div');
        temp.innerHTML = newItems.map((product) => renderProductCard(product, state)).join('');
        Array.from(temp.children).forEach((card, idx) => {
          card.classList.add('is-visible', 'catalog-card--entering');
          card.style.animationDelay = `${idx * 45}ms`;
          grid.appendChild(card);
        });
      }

      const actionsEl = document.getElementById('catalog-actions');
      const nextActionsHtml = renderCatalogActions(items.length, startIdx + newItems.length);
      if (actionsEl) {
        actionsEl.outerHTML = nextActionsHtml;
      } else if (nextActionsHtml) {
        grid.insertAdjacentHTML('afterend', nextActionsHtml);
      }

      if (window.ScrollTrigger) {
        setTimeout(() => window.ScrollTrigger.refresh(), 60);
      }
    } else if (featuredMount) {
      featuredMount.innerHTML = renderFeaturedCatalog(state);
      observeReveals(featuredMount);
      initMobileSliders(featuredMount);
      featuredMount.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
      const featuredSection = document.getElementById('featured');
      if (featuredSection) {
        featuredSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (window.ScrollTrigger) {
        setTimeout(() => window.ScrollTrigger.refresh(), 60);
      }
    }
  }

  if (
    state.showroomIndex !== prevShowroomIndex ||
    state.showroomSize !== prevShowroomSize ||
    state.showroomFallback !== prevShowroomFallback ||
    state.liveProducts !== prevLiveProducts
  ) {
    prevShowroomIndex = state.showroomIndex;
    prevShowroomSize = state.showroomSize;
    prevShowroomFallback = state.showroomFallback;
    prevLiveProducts = state.liveProducts;
    const showroomMount = document.getElementById('showroom-mount');
    if (showroomMount) {
      showroomMount.innerHTML = renderShowroom3D(state);
      observeReveals(showroomMount);
      showroomMount.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
    }
  }

  syncBadgesAndHearts(state);

  const wasSearchFocused = document.activeElement?.id === 'search-input';
  const overlaysMount = document.getElementById('overlays-mount');
  if (overlaysMount) {
    overlaysMount.innerHTML = renderOverlays(state);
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

function dismissIntroWithMotion() {
  if (!store.getState().introOpen) return;
  animateIntroExit(() => {
    cleanupParticles();
    store.dismissIntro();
    revealVisibleOrAbove();
  });
}

async function ensurePaymentConfig(forceRefresh = false) {
  if (!forceRefresh && store.getState().paymentConfig) return store.getState().paymentConfig;
  const cfg = await fetchPaymentConfig();
  if (cfg) store.setPaymentConfig(cfg);
  return cfg;
}

async function syncCatalogAndSettings() {
  const [live, pubSettings, vtonCfg] = await Promise.all([fetchLiveProducts(), fetchPublicStoreSettings(), fetchVtonConfig()]);
  if (live) store.setLiveProducts(live);
  if (pubSettings) store.setStoreSettings(pubSettings);
  if (vtonCfg) store.setVtonConfig(vtonCfg);
}

function tryAddToCart(productId, size = 'M', qty = 1, openBag = true) {
  const state = store.getState();
  const product = getMergedCatalog(state).find((p) => p.id === productId);
  if (!product || product.active === false) return;
  const avail = getSizeStock(product, size);
  const existingQty = state.bag.find((i) => i.productId === productId && i.size === size)?.quantity || 0;
  if (avail <= 0 || existingQty + qty > avail) {
    alert(avail <= 0 ? `${product.title} (Size ${size}) is currently out of stock.` : `Only ${avail} unit(s) available for ${product.title} (Size ${size}).`);
    return;
  }
  store.addToCart(productId, size, qty, openBag);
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
    // Non-live sandbox fallback: never mark unpaid order as paid automatically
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
  window.addEventListener('scroll', updateHeaderScrollState, { passive: true });
  document.addEventListener('scroll', updateHeaderScrollState, { passive: true, capture: true });

  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#review-gallery') {
      dismissIntroWithMotion();
      store.openReview('all');
    }
    setTimeout(revealVisibleOrAbove, 60);
  });

  document.addEventListener('keydown', (e) => {
    const s = store.getState();
    if (s.introOpen && (e.key === 'Escape' || e.key === 'Enter')) {
      dismissIntroWithMotion();
      return;
    }
    if (e.key === 'Escape') {
      store.closeOverlays();
      return;
    }
    const noModalOpen = !(s.activeDrawer || s.quickViewProductId || s.searchOpen || s.reviewOpen || s.checkoutOpen);
    if (noModalOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const showroom = document.getElementById('showroom-3d');
      if (showroom) {
        const rect = showroom.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          const total = getApprovedShowroomProducts(store.getState()).length;
          store.setShowroomIndex(s.showroomIndex + (e.key === 'ArrowRight' ? 1 : -1), total);
        }
      }
    }
  });

  // Pointer swipe/drag support inside 3D Showroom stage
  let dragStartX = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#showroom-stage')) {
      dragStartX = e.clientX;
    }
  });
  document.addEventListener('pointerup', (e) => {
    if (dragStartX === null) return;
    const dx = e.clientX - dragStartX;
    dragStartX = null;
    if (Math.abs(dx) > 48) {
      const total = getApprovedShowroomProducts(store.getState()).length;
      store.setShowroomIndex(store.getState().showroomIndex + (dx < 0 ? 1 : -1), total);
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
    if (target.id === 'catalog-sort') {
      store.setSortBy(target.value);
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
    if (e.target.closest('a[href^="#"]')) {
      setTimeout(revealVisibleOrAbove, 80);
      setTimeout(revealVisibleOrAbove, 420);
    }

    const filterLink = e.target.closest('[data-filter-category], [data-sort-by]');
    if (filterLink) {
      const category = filterLink.getAttribute('data-filter-category');
      const sortBy = filterLink.getAttribute('data-sort-by');
      if (category) {
        store.setCategory(category);
      }
      if (sortBy) {
        store.setSortBy(sortBy);
      }
      if (filterLink.getAttribute('data-action') === 'mobile-nav-link') {
        store.closeOverlays();
      }
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    const productId = actionEl.getAttribute('data-product-id');
    const showroomTotal = getApprovedShowroomProducts(store.getState()).length;

    switch (action) {
      case 'enter-store':
        dismissIntroWithMotion();
        break;
      case 'replay-intro':
        window.scrollTo({ top: 0, behavior: 'smooth' });
        store.reopenIntro();
        break;
      case 'set-category':
        store.setCategory(actionEl.getAttribute('data-category') || 'all');
        break;
      case 'catalog-show-more': {
        const currentCount =
          document.querySelectorAll('#catalog-grid .product-card').length || getCatalogInitialCount();
        store.showMoreCatalog(currentCount, getCatalogBatchSize());
        break;
      }
      case 'catalog-show-less':
        store.showLessCatalog();
        break;
      case 'toggle-wishlist':
        if (productId) store.toggleWishlist(productId);
        break;
      case 'toggle-showroom-fallback':
        store.toggleShowroomFallback();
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
      case 'showroom-add-cart':
        if (productId) {
          tryAddToCart(productId, store.getState().showroomSize, 1, true);
        }
        break;
      case 'set-showroom-size':
        store.setShowroomSize(actionEl.getAttribute('data-size') || 'M');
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
      case 'quick-view':
        if (productId && getMergedCatalog(store.getState()).some((p) => p.id === productId)) {
          store.openQuickView(productId);
        }
        break;
      case 'showroom-prev':
        store.setShowroomIndex(store.getState().showroomIndex - 1, showroomTotal);
        break;
      case 'showroom-next':
        store.setShowroomIndex(store.getState().showroomIndex + 1, showroomTotal);
        break;
      case 'showroom-goto': {
        const idx = Number(actionEl.getAttribute('data-index'));
        if (!Number.isNaN(idx)) store.setShowroomIndex(idx, showroomTotal);
        break;
      }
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
  renderStaticShell();
  syncHeaderHeightVar();
  window.addEventListener('resize', syncHeaderHeightVar, { passive: true });
  bindEvents();
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => { ensurePaymentConfig(); syncOrderHistory(); syncCatalogAndSettings(); });
  } else {
    setTimeout(() => { ensurePaymentConfig(); syncOrderHistory(); syncCatalogAndSettings(); }, 400);
  }
  store.subscribe(handleStateUpdate);
  if (typeof window.matchMedia === 'function') {
    const mobileMq = window.matchMedia(MOBILE_CATALOG_BREAKPOINT);
    const onViewportChange = () => {
      const featuredMount = document.getElementById('featured-mount');
      if (!featuredMount) return;
      const currentState = store.getState();
      featuredMount.innerHTML = renderFeaturedCatalog(currentState);
      observeReveals(featuredMount);
      initMobileSliders(featuredMount);
      featuredMount.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
      if (window.ScrollTrigger) {
        setTimeout(() => window.ScrollTrigger.refresh(), 40);
      }
    };
    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', onViewportChange);
    }
  }
  if (window.location.hash === '#review-gallery') {
    store.dismissIntro();
    store.openReview('all');
  }
  const urlProd = new URLSearchParams(window.location.search).get('product');
  if (urlProd) {
    store.dismissIntro();
    setTimeout(() => store.openQuickView(urlProd), 120);
  }
});
