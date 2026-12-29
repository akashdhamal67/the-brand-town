import { PRODUCTS } from './catalog.js?v=2';

function slugifyFallback(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Returns the canonical URL slug for a product.
 */
export function getProductSlug(product) {
  if (!product) return '';
  if (typeof product.slug === 'string' && product.slug.trim()) return product.slug.trim();
  if (typeof product.id === 'string' && product.id.trim()) return product.id.trim();
  return slugifyFallback(product.title);
}

/**
 * Returns the dedicated product detail page path (/products/[product-slug]).
 */
export function getProductUrl(product) {
  const slug = getProductSlug(product);
  return slug ? `/products/${encodeURIComponent(slug)}` : '/shop';
}

/**
 * Resolves a product by its slug or id (case-insensitive).
 */
export function findProductBySlug(catalog, rawSlug) {
  if (!Array.isArray(catalog) || !rawSlug) return null;
  let target = String(rawSlug).trim();
  try {
    target = decodeURIComponent(target);
  } catch {
    // Keep raw string if malformed URI component
  }
  const normalized = target.toLowerCase();
  return (
    catalog.find(
      (p) =>
        getProductSlug(p).toLowerCase() === normalized ||
        String(p.id || '').toLowerCase() === normalized
    ) || null
  );
}

function mergeNested(baseObj, liveObj) {
  if (!liveObj || typeof liveObj !== 'object') return baseObj || null;
  return { ...(baseObj || {}), ...liveObj };
}

/**
 * Resolves the authoritative live catalog by merging static curated metadata
 * with live SQLite product, sale price, availability, and size-wise stock records.
 */
export function getMergedCatalog(state) {
  const liveList = state?.liveProducts;
  if (!Array.isArray(liveList) || !liveList.length) {
    return PRODUCTS;
  }

  const liveById = new Map(liveList.map((p) => [p.id, p]));
  const staticIds = new Set(PRODUCTS.map((p) => p.id));

  const merged = PRODUCTS.map((base) => {
    const live = liveById.get(base.id);
    if (!live) return base;
    return {
      ...base,
      slug: live.slug || base.slug || base.id,
      title: live.title || base.title,
      category: live.category || base.category,
      categories: Array.isArray(live.categories) && live.categories.length ? live.categories : base.categories,
      department: live.department || base.department,
      color: live.color || base.color,
      unitPrice: live.unitPrice !== undefined ? live.unitPrice : base.unitPrice,
      salePriceINR: live.salePriceINR ?? null,
      effectivePriceINR: live.effectivePriceINR ?? live.unitPrice ?? base.unitPrice,
      priceLabel: live.priceLabel || base.priceLabel,
      description: live.description || base.description,
      sizes: Array.isArray(live.sizes) && live.sizes.length ? live.sizes : base.sizes,
      stockBySize: live.stockBySize || null,
      totalStock: live.totalStock ?? null,
      lowStockThreshold: live.lowStockThreshold ?? 2,
      stockStatus: live.stockStatus || 'in_stock',
      active: live.active !== undefined ? live.active : true,
      cleanImage: live.cleanImage !== undefined ? live.cleanImage : base.cleanImage,
      images: Array.isArray(live.images) && live.images.length ? live.images : base.images,
      imageStatus: live.imageStatus || base.imageStatus,
      isNewArrival: live.isNewArrival !== undefined ? live.isNewArrival : base.isNewArrival,
      details: mergeNested(base.details, live.details),
      sizeAndFit: mergeNested(base.sizeAndFit, live.sizeAndFit),
      careInstructions: mergeNested(base.careInstructions, live.careInstructions),
      deliveryAndReturns: mergeNested(base.deliveryAndReturns, live.deliveryAndReturns),
      storeInfo: mergeNested(base.storeInfo, live.storeInfo),
    };
  });

  // Include new products created via Admin Dashboard
  for (const live of liveList) {
    if (!staticIds.has(live.id)) {
      merged.unshift({
        ...live,
        slug: live.slug || live.id,
        originalImage: live.cleanImage,
        image: live.cleanImage,
        verificationStatus: 'Admin Added',
        isVerifiedPrice: typeof live.unitPrice === 'number',
        priceSource: 'Added by The Brand Town Admin',
        sourcePostUrl: 'https://www.instagram.com/thebrandtown.pune/',
        details: live.details || null,
        sizeAndFit: live.sizeAndFit || null,
        careInstructions: live.careInstructions || null,
        deliveryAndReturns: live.deliveryAndReturns || null,
        storeInfo: live.storeInfo || null,
      });
    }
  }
  return merged;
}

export function getSizeStock(product, size) {
  if (!product || product.active === false) return 0;
  if (!product.stockBySize) return 99;
  const key = String(size || 'M').toUpperCase();
  return Math.max(0, Number(product.stockBySize[key] ?? 0));
}

export function getProductEffectivePrice(product) {
  if (!product) return null;
  if (typeof product.salePriceINR === 'number' && product.salePriceINR > 0) {
    return product.salePriceINR;
  }
  if (typeof product.effectivePriceINR === 'number') return product.effectivePriceINR;
  return typeof product.unitPrice === 'number' ? product.unitPrice : null;
}

export function hasRealPhoto(product) {
  return Boolean(product && product.imageStatus === 'approved' && product.cleanImage);
}
