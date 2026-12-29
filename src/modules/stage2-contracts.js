/**
 * Stage 2+ Architectural Extension Contracts
 * ---------------------------------------------------------------------------
 * Prepared cleanly in Stage 1 so future modules can plug into the same
 * catalog schema and state store without refactoring existing UI components:
 *  1. Dedicated Product Detail Pages (/product/:slug)
 *  2. Persistent Cart, Size/Variant Inventory & Order Reservation
 *  3. Payment Gateway Integration (Razorpay / UPI / Stripe)
 *  4. Admin Panel & Instagram Media Sync Pipeline
 *  5. Virtual Try-On Studio Integration
 */

export const STAGE2_MODULES = {
  productDetailRoute: {
    status: 'active',
    routePattern: '/products/:slug',
    requiresVerifiedVariants: true,
  },
  checkoutAndPayments: {
    status: 'planned',
    providers: ['Razorpay', 'UPI'],
    requiresLiveInventoryApi: true,
  },
  adminCms: {
    status: 'planned',
    capabilities: ['catalog-crud', 'instagram-graph-sync', 'pricing-verification'],
  },
  virtualTryOn: {
    status: 'planned',
    entryPoint: 'product-detail-page',
    supportedCategories: ['leather-jackets', 'denim-jackets', 'hoodies', 'tops'],
  },
};

export function createProductDetailUrl(productId) {
  return `/products/${encodeURIComponent(productId)}`;
}
