const STORAGE_KEY = 'tbt_stage3_ui_state_v2';

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tbt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { wishlist: [], bag: [], orderIds: [] };
    const parsed = JSON.parse(raw);
    const wishlist = Array.isArray(parsed.wishlist) ? parsed.wishlist : [];
    const bag = Array.isArray(parsed.bag)
      ? parsed.bag
          .filter((item) => item && typeof item.productId === 'string')
          .map((item) => ({
            productId: item.productId,
            size: item.size || 'M',
            quantity: Math.max(1, Math.min(10, Number(item.quantity) || 1)),
          }))
      : [];
    const orderIds = Array.isArray(parsed.orderIds)
      ? parsed.orderIds.filter((id) => typeof id === 'string' && id.trim())
      : [];
    return { wishlist, bag, orderIds };
  } catch {
    return { wishlist: [], bag: [], orderIds: [] };
  }
}

const persisted = loadPersisted();

function isIntroInitiallyOpen() {
  try {
    return sessionStorage.getItem('tbt_intro_seen') !== '1';
  } catch {
    return true;
  }
}

const state = {
  introOpen: isIntroInitiallyOpen(),
  activeCategory: 'all',
  sortBy: 'featured',
  featuredVisibleCount: null,
  searchQuery: '',
  liveProducts: [],
  storeSettings: null,
  vtonConfig: null,
  showroomFallback: typeof CSS !== 'undefined' && CSS.supports ? !CSS.supports('transform-style', 'preserve-3d') : false,
  wishlist: persisted.wishlist,
  bag: persisted.bag, // Array of { productId, size, quantity }
  orderIds: persisted.orderIds,
  orders: [],
  ordersLoading: false,
  quickViewProductId: null,
  detailSize: 'M',
  detailQty: 1,
  showroomSize: 'M',
  activeDrawer: null, // 'wishlist' | 'bag' | 'mobile-nav' | 'account' | null
  searchOpen: false,
  checkoutOpen: false,
  checkoutStatus: 'idle', // 'idle' | 'creating_order' | 'awaiting_payment' | 'verifying' | 'error'
  checkoutError: null,
  fieldErrors: {},
  paymentConfig: null,
  checkoutIdempotencyKey: makeIdempotencyKey(),
  customerDraft: {
    fullName: '',
    phone: '',
    email: '',
    address: '',
    city: 'Pune',
    state: 'Maharashtra',
    pinCode: '',
    fulfillment: 'delivery',
  },
  orderConfirmed: null,
  showroomIndex: 0,
  reviewOpen: false,
  reviewFilter: 'all',
};

const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        wishlist: state.wishlist,
        bag: state.bag,
        orderIds: state.orderIds,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function notify() {
  for (const fn of listeners) fn(state);
}

export const store = {
  getState: () => state,

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  dismissIntro() {
    state.introOpen = false;
    try {
      sessionStorage.setItem('tbt_intro_seen', '1');
    } catch {
      // Ignore storage errors
    }
    notify();
  },

  reopenIntro() {
    state.introOpen = true;
    notify();
  },

  setCategory(category) {
    state.activeCategory = category;
    state.featuredVisibleCount = null;
    notify();
  },

  setSortBy(sortBy) {
    state.sortBy = sortBy || 'featured';
    state.featuredVisibleCount = null;
    notify();
  },

  showMoreCatalog(currentVisible, batchSize) {
    state.featuredVisibleCount = currentVisible + batchSize;
    notify();
  },

  showLessCatalog() {
    state.featuredVisibleCount = null;
    notify();
  },

  setLiveProducts(list) {
    state.liveProducts = Array.isArray(list) ? list : [];
    notify();
  },

  setStoreSettings(settings) {
    state.storeSettings = settings || null;
    notify();
  },

  setVtonConfig(cfg) {
    state.vtonConfig = cfg || null;
    notify();
  },

  toggleShowroomFallback() {
    state.showroomFallback = !state.showroomFallback;
    notify();
  },

  setSearchQuery(q) {
    state.searchQuery = q;
    notify();
  },

  setShowroomIndex(idx, total) {
    if (!total) return;
    state.showroomIndex = ((idx % total) + total) % total;
    notify();
  },

  setShowroomSize(size) {
    state.showroomSize = size;
    notify();
  },

  setDetailSize(size) {
    state.detailSize = size;
    notify();
  },

  setDetailQty(qty) {
    state.detailQty = Math.max(1, Math.min(10, qty));
    notify();
  },

  setPaymentConfig(config) {
    state.paymentConfig = config;
    notify();
  },

  setCheckoutState(status, error = null, fieldErrors = null) {
    state.checkoutStatus = status;
    state.checkoutError = error;
    if (fieldErrors !== null) {
      state.fieldErrors = fieldErrors;
    }
    notify();
  },

  updateCustomerDraft(patch) {
    state.customerDraft = { ...state.customerDraft, ...patch };
  },

  setFieldErrors(fieldErrors) {
    state.fieldErrors = fieldErrors || {};
    notify();
  },

  setOrders(orders, loading = false) {
    state.orders = Array.isArray(orders) ? orders : [];
    state.ordersLoading = loading;
    notify();
  },

  setOrdersLoading(loading) {
    state.ordersLoading = Boolean(loading);
    notify();
  },

  openReview(filter = 'all') {
    state.activeDrawer = null;
    state.quickViewProductId = null;
    state.searchOpen = false;
    state.checkoutOpen = false;
    state.reviewOpen = true;
    state.reviewFilter = filter;
    notify();
  },

  setReviewFilter(filter) {
    state.reviewFilter = filter;
    notify();
  },

  openSearch() {
    state.activeDrawer = null;
    state.quickViewProductId = null;
    state.reviewOpen = false;
    state.checkoutOpen = false;
    state.searchOpen = true;
    notify();
  },

  openCheckout() {
    state.activeDrawer = null;
    state.quickViewProductId = null;
    state.reviewOpen = false;
    state.searchOpen = false;
    state.orderConfirmed = null;
    state.checkoutStatus = 'idle';
    state.checkoutError = null;
    state.fieldErrors = {};
    state.checkoutIdempotencyKey = makeIdempotencyKey();
    state.checkoutOpen = true;
    notify();
  },

  confirmOrder(orderRecord, clearBag = true) {
    state.orderConfirmed = orderRecord;
    state.checkoutStatus = 'idle';
    state.checkoutError = null;
    state.fieldErrors = {};
    if (orderRecord && orderRecord.orderId) {
      const ids = [orderRecord.orderId, ...state.orderIds.filter((id) => id !== orderRecord.orderId)];
      state.orderIds = ids.slice(0, 50);
      state.orders = [orderRecord, ...state.orders.filter((o) => o.orderId !== orderRecord.orderId)];
    }
    if (clearBag) {
      state.bag = [];
    }
    state.checkoutIdempotencyKey = makeIdempotencyKey();
    persist();
    notify();
  },

  closeOverlays() {
    state.activeDrawer = null;
    state.quickViewProductId = null;
    state.searchOpen = false;
    state.reviewOpen = false;
    state.checkoutOpen = false;
    state.checkoutStatus = 'idle';
    state.checkoutError = null;
    notify();
  },

  openDrawer(name) {
    state.searchOpen = false;
    state.quickViewProductId = null;
    state.reviewOpen = false;
    state.checkoutOpen = false;
    state.activeDrawer = name;
    notify();
  },

  openQuickView(productId, defaultSize = 'M') {
    state.searchOpen = false;
    state.activeDrawer = null;
    state.reviewOpen = false;
    state.checkoutOpen = false;
    state.quickViewProductId = productId;
    state.detailSize = defaultSize;
    state.detailQty = 1;
    notify();
  },

  toggleWishlist(productId) {
    if (state.wishlist.includes(productId)) {
      state.wishlist = state.wishlist.filter((id) => id !== productId);
    } else {
      state.wishlist = [...state.wishlist, productId];
    }
    persist();
    notify();
  },

  addToCart(productId, size = 'M', quantity = 1, openBag = true) {
    const qty = Math.max(1, Math.min(10, Number(quantity) || 1));
    const existing = state.bag.find(
      (item) => item.productId === productId && item.size === size
    );
    if (existing) {
      state.bag = state.bag.map((item) =>
        item.productId === productId && item.size === size
          ? { ...item, quantity: Math.min(10, item.quantity + qty) }
          : item
      );
    } else {
      state.bag = [...state.bag, { productId, size, quantity: qty }];
    }
    state.checkoutIdempotencyKey = makeIdempotencyKey();
    persist();
    if (openBag) {
      state.quickViewProductId = null;
      state.reviewOpen = false;
      state.checkoutOpen = false;
      state.activeDrawer = 'bag';
    }
    notify();
  },

  updateCartQty(productId, size, delta) {
    state.bag = state.bag
      .map((item) =>
        item.productId === productId && item.size === size
          ? { ...item, quantity: item.quantity + delta }
          : item
      )
      .filter((item) => item.quantity > 0);
    state.checkoutIdempotencyKey = makeIdempotencyKey();
    persist();
    notify();
  },

  removeFromCart(productId, size) {
    state.bag = state.bag.filter(
      (item) => !(item.productId === productId && item.size === size)
    );
    state.checkoutIdempotencyKey = makeIdempotencyKey();
    persist();
    notify();
  },
};
