import { PRODUCTS } from './catalog.js';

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
      imageStatus: live.imageStatus || base.imageStatus,
      isNewArrival: live.isNewArrival !== undefined ? live.isNewArrival : base.isNewArrival,
    };
  });

  // Include new products created via Admin Dashboard
  for (const live of liveList) {
    if (!staticIds.has(live.id)) {
      merged.unshift({
        ...live,
        originalImage: live.cleanImage,
        image: live.cleanImage,
        verificationStatus: 'Admin Added',
        isVerifiedPrice: typeof live.unitPrice === 'number',
        priceSource: 'Added by The Brand Town Admin',
        sourcePostUrl: 'https://www.instagram.com/thebrandtown.pune/',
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
