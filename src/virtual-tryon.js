import { BRAND } from './data/brand.js';
import { SIZE_OPTIONS } from './data/catalog.js';
import { getMergedCatalog, getSizeStock, getProductEffectivePrice } from './data/liveCatalog.js';
import { store } from './state/store.js';
import { getCartTotalCount } from './components/Navbar.js';
import { renderFooter } from './components/Footer.js';
import { escapeHtml } from './utils/html.js';

const vtonState = {
  config: null,
  liveProducts: [],
  categoryFilter: 'all',
  selectedProductId: null,
  selectedSize: 'M',
  photoDataUrl: null,
  photoMeta: null,
  consentAccepted: false,
  jobId: null,
  jobStatus: 'idle', // 'idle' | 'starting' | 'in_queue' | 'processing' | 'completed' | 'failed'
  inputPreviewUrl: null,
  outputPreviewUrl: null,
  error: null,
  bagBanner: null,
  idempotencyKey: null,
  pollTimer: null,
};

function newIdem() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `vton_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getTryOnProducts() {
  const merged = getMergedCatalog({ liveProducts: vtonState.liveProducts });
  const approved = merged.filter((p) => p.imageStatus === 'approved' && Boolean(p.cleanImage) && p.active !== false);
  if (vtonState.categoryFilter === 'all') return approved;
  return approved.filter(
    (p) => p.category === vtonState.categoryFilter || (p.categories && p.categories.includes(vtonState.categoryFilter))
  );
}

function getSelectedProduct() {
  const merged = getMergedCatalog({ liveProducts: vtonState.liveProducts });
  const approved = merged.filter((p) => p.imageStatus === 'approved' && Boolean(p.cleanImage) && p.active !== false);
  return approved.find((p) => p.id === vtonState.selectedProductId) || approved[0] || null;
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function stopPolling() {
  if (vtonState.pollTimer) {
    clearTimeout(vtonState.pollTimer);
    vtonState.pollTimer = null;
  }
}

async function pollStatus(jobId) {
  if (!jobId || vtonState.jobId !== jobId) return;
  const res = await apiJson(`/api/vton/status/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    vtonState.jobStatus = 'failed';
    vtonState.error = res.data.error || 'Failed to check try-on generation status.';
    render();
    return;
  }

  vtonState.jobStatus = res.data.status || vtonState.jobStatus;
  if (res.data.inputPreviewUrl) vtonState.inputPreviewUrl = res.data.inputPreviewUrl;
  if (res.data.outputPreviewUrl) vtonState.outputPreviewUrl = res.data.outputPreviewUrl;

  if (vtonState.jobStatus === 'completed') {
    vtonState.error = null;
    render();
    return;
  }

  if (vtonState.jobStatus === 'failed') {
    vtonState.error = res.data.error || 'AI generation failed. Your credits are not charged for failed runs.';
    render();
    return;
  }

  render();
  vtonState.pollTimer = setTimeout(() => pollStatus(jobId), 2000);
}

async function handleGenerate() {
  const prod = getSelectedProduct();
  if (!prod || !vtonState.photoDataUrl || !vtonState.consentAccepted) return;

  stopPolling();
  vtonState.error = null;
  vtonState.bagBanner = null;
  vtonState.outputPreviewUrl = null;
  vtonState.jobStatus = 'starting';
  vtonState.idempotencyKey = vtonState.idempotencyKey || newIdem();
  render();

  const res = await apiJson('/api/vton/run', {
    method: 'POST',
    body: JSON.stringify({
      productId: prod.id,
      photoDataUrl: vtonState.photoDataUrl,
      consentAccepted: vtonState.consentAccepted,
      idempotencyKey: vtonState.idempotencyKey,
    }),
  });

  if (!res.ok || !res.data.jobId) {
    vtonState.jobStatus = 'failed';
    vtonState.error = res.data.error || 'Could not start AI virtual try-on.';
    render();
    return;
  }

  vtonState.jobId = res.data.jobId;
  vtonState.jobStatus = res.data.status || 'starting';
  vtonState.inputPreviewUrl = res.data.inputPreviewUrl || vtonState.photoDataUrl;
  vtonState.idempotencyKey = null; // Reset for next distinct generation
  render();
  pollStatus(res.data.jobId);
}

async function handleDeleteMyPhoto() {
  stopPolling();
  if (vtonState.jobId) {
    await apiJson(`/api/vton/session/${encodeURIComponent(vtonState.jobId)}`, { method: 'DELETE' });
  }
  vtonState.jobId = null;
  vtonState.jobStatus = 'idle';
  vtonState.photoDataUrl = null;
  vtonState.photoMeta = null;
  vtonState.inputPreviewUrl = null;
  vtonState.outputPreviewUrl = null;
  vtonState.error = null;
  vtonState.idempotencyKey = newIdem();
  render();
}

function handleFileChosen(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    vtonState.error = 'Unsupported file format. Choose a JPEG, PNG, or WebP photograph.';
    render();
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    vtonState.error = 'Photo exceeds 8 MB limit. Choose a smaller photograph.';
    render();
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    vtonState.error = null;
    vtonState.photoDataUrl = reader.result;
    vtonState.photoMeta = { name: file.name, sizeKB: Math.round(file.size / 1024) };
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.idempotencyKey = newIdem();
    render();
  };
  reader.readAsDataURL(file);
}

function render() {
  const root = document.getElementById('vton-root');
  if (!root) return;

  const storeState = store.getState();
  const bagCount = getCartTotalCount(storeState.bag);
  const products = getTryOnProducts();
  const selected = getSelectedProduct();
  const cfg = vtonState.config;
  const configured = Boolean(cfg && cfg.configured);
  const sizes = selected?.sizes || SIZE_OPTIONS;
  const activeSize = sizes.includes(vtonState.selectedSize) ? vtonState.selectedSize : sizes[0];
  const sizeStock = selected ? getSizeStock(selected, activeSize) : 0;
  const effPrice = selected ? getProductEffectivePrice(selected) : null;
  const isBusy = ['starting', 'in_queue', 'processing'].includes(vtonState.jobStatus);
  const canGenerate = configured && Boolean(selected) && Boolean(vtonState.photoDataUrl) && vtonState.consentAccepted && !isBusy;

  const cats = [
    ['all', 'All Garments'],
    ['leather-jackets', 'Leather Jackets'],
    ['denim-jackets', 'Denim Jackets'],
    ['hoodies', 'Hoodies & Sweatshirts'],
    ['sweaters', 'Knitwear & Sweaters'],
  ];

  root.innerHTML = `
    <header class="vton-header" role="banner">
      <div class="container header-inner">
        <a href="./index.html" class="brand-wordmark" aria-label="${escapeHtml(BRAND.name)} Home">
          <span class="brand-seal brand-seal--nav">
            <img src="./assets/images/brand-logo-red-nav.png" alt="${escapeHtml(BRAND.name)} Logo" />
          </span>
          <span class="brand-wordmark__stack">
            <span class="brand-wordmark__main">${escapeHtml(BRAND.shortName)}</span>
            <span class="brand-wordmark__sub">${escapeHtml(BRAND.city)} · Virtual Fitting Room</span>
          </span>
        </a>

        <nav class="nav-right-links" aria-label="Fitting Room Navigation">
          <a href="./index.html" class="nav-link">Home</a>
          <a href="./index.html#featured" class="nav-link">Shop</a>
          <a href="./index.html#showroom-3d" class="nav-link">3D Store</a>
          <a href="./index.html#featured" class="nav-link">Bag${bagCount ? ` (${bagCount})` : ''}</a>
        </nav>
        <a href="./index.html" class="vton-mobile-back btn btn--outline btn--sm">Store</a>
      </div>
    </header>

    <main class="vton-main">
      <div class="container">
        <div class="vton-hero-banner">
          <span class="eyebrow">AI Virtual Try-On · Powered by ${escapeHtml(cfg?.provider?.toUpperCase() || 'FASHN AI')}</span>
          <h1 class="section-title" style="margin-top:0.4rem;">THE BRAND TOWN — VIRTUAL FITTING ROOM</h1>
          <p class="vton-disclaimer">
            Select a verified Brand Town garment and upload a clear front-facing photo to preview an AI-generated try-on.
            <strong>Important:</strong> Generated previews are visual styling aids only and do not guarantee exact fabric texture, colour accuracy, or physical garment size/fit.
          </p>
        </div>

        ${
          !configured
            ? `<div class="notice-box" style="margin-bottom:1.75rem;">
                <strong>External AI Provider Requires Configuration:</strong> Set <code>FASHN_API_KEY</code> in your server environment variables (<code>.env</code>) to enable live virtual try-on generation via FASHN AI (<code>https://api.fashn.ai/v1/run</code>). Live generation stays disabled until credentials are configured.
              </div>`
            : ''
        }

        ${vtonState.error ? `<div class="checkout-error-banner" style="margin-bottom:1.5rem;" role="alert">${escapeHtml(vtonState.error)}</div>` : ''}
        ${vtonState.bagBanner ? `<div class="notice-box" style="margin-bottom:1.5rem;">${escapeHtml(vtonState.bagBanner)} <a href="./index.html#featured" style="text-decoration:underline;margin-left:0.5rem;">Open Storefront Bag →</a></div>` : ''}

        <div class="vton-workspace">
          <!-- Step 1 & 2: Product Selection & Preview -->
          <section class="vton-panel" aria-label="Choose Your Brand Town Product">
            <span class="eyebrow">Step 01</span>
            <h2 class="vton-step-title">Choose Your Brand Town Product</h2>

            <div class="filter-tabs" style="margin-bottom:0.85rem;">
              ${cats
                .map(
                  ([cid, clbl]) => `<button type="button" class="filter-tab ${vtonState.categoryFilter === cid ? 'is-active' : ''}" data-action="vton-filter" data-cat="${cid}">${clbl}</button>`
                )
                .join('')}
            </div>

            <div class="vton-product-strip">
              ${products
                .map(
                  (p) => `<button type="button" class="vton-prod-tile ${selected?.id === p.id ? 'is-selected' : ''}" data-action="vton-select-prod" data-id="${escapeHtml(p.id)}">
                  <img src="${escapeHtml(p.cleanImage)}" alt="${escapeHtml(p.title)}" class="vton-prod-tile__img" loading="lazy" decoding="async" />
                  <span class="vton-prod-tile__name">${escapeHtml(p.title)}</span>
                  <span class="vton-prod-tile__price">${escapeHtml(p.priceLabel)}</span>
                </button>`
                )
                .join('')}
            </div>

            ${
              selected
                ? `<div class="vton-selected-box">
                    <img src="${escapeHtml(selected.cleanImage)}" alt="${escapeHtml(selected.title)}" class="vton-selected-box__img" />
                    <div>
                      <span class="eyebrow">${escapeHtml(selected.department)} · ${escapeHtml(selected.color || '')}</span>
                      <h3 style="font-family:var(--font-display);font-size:1.35rem;font-weight:500;margin-top:0.2rem;">${escapeHtml(selected.title)}</h3>
                      <p style="font-size:0.85rem;font-weight:500;margin-top:0.25rem;">${escapeHtml(selected.priceLabel)}${effPrice && selected.salePriceINR ? ` (Sale ₹${effPrice})` : ''}</p>
                      <div style="margin-top:0.65rem;">
                        <div style="font-size:0.68rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--color-text-muted);margin-bottom:0.35rem;">
                          Size: ${escapeHtml(activeSize)} ${selected.stockBySize ? `(${sizeStock} in stock)` : ''}
                        </div>
                        <div class="size-pills">
                          ${sizes
                            .map(
                              (sz) => `<button type="button" class="size-pill ${activeSize === sz ? 'is-active' : ''}" data-action="vton-size" data-size="${escapeHtml(sz)}">${escapeHtml(sz)}</button>`
                            )
                            .join('')}
                        </div>
                      </div>
                    </div>
                  </div>`
                : ''
            }
          </section>

          <!-- Step 3 & 4: Upload Photo + Privacy Consent + Generate -->
          <section class="vton-panel" aria-label="Upload Your Photo and Generate">
            <span class="eyebrow">Step 02</span>
            <h2 class="vton-step-title">Upload Your Photo</h2>

            <div class="vton-upload-drop">
              ${
                vtonState.photoDataUrl
                  ? `<div class="vton-upload-preview-wrap">
                      <img src="${escapeHtml(vtonState.photoDataUrl)}" alt="Uploaded customer portrait preview" />
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:0.6rem;justify-content:center;">
                      <label class="btn btn--outline btn--sm" for="vton-file-input" style="cursor:pointer;">Replace Photo</label>
                      <button type="button" class="btn btn--outline btn--sm" data-action="vton-delete-photo">Remove / Delete My Photo</button>
                    </div>`
                  : `<div class="vton-guidelines">
                      <strong>Photo Guidelines for Accurate Previews:</strong>
                      <ul style="margin-top:0.3rem;padding-left:1rem;list-style:disc;">
                        <li>Front-facing, well-lit portrait with face and upper body clearly visible.</li>
                        <li>Minimal clutter behind you; stand naturally facing the camera.</li>
                        <li>Supported formats: JPEG, PNG, or WebP (max 8 MB, minimum 320×420 px).</li>
                      </ul>
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:0.65rem;justify-content:center;">
                      <label class="btn btn--primary btn--sm" for="vton-file-input" style="cursor:pointer;">Upload From Gallery / Computer</label>
                      <label class="btn btn--outline btn--sm" for="vton-camera-input" style="cursor:pointer;">Use Camera (Mobile)</label>
                    </div>`
              }
              <input type="file" id="vton-file-input" accept="image/jpeg,image/png,image/webp" class="sr-only" />
              <input type="file" id="vton-camera-input" accept="image/jpeg,image/png,image/webp" capture="user" class="sr-only" />
            </div>

            <label class="vton-consent-label">
              <input type="checkbox" id="vton-consent" ${vtonState.consentAccepted ? 'checked' : ''} />
              <span>
                I give explicit permission to upload and temporarily process my photograph via external AI provider <strong>FASHN AI</strong> for this virtual try-on preview. Photos are not used for model training, are not shared publicly, and temporary server copies expire automatically (${cfg?.retentionMinutes || 15} min) or immediately on Delete My Photo.
              </span>
            </label>

            ${
              isBusy
                ? `<div class="vton-status-bar" role="status">
                    Processing with ${escapeHtml(cfg?.provider?.toUpperCase() || 'FASHN AI')} (${escapeHtml(cfg?.modelName || 'tryon-v1.6')}): <strong>${escapeHtml(vtonState.jobStatus.replace('_', ' ').toUpperCase())}</strong>...
                  </div>`
                : ''
            }

            <div style="display:flex;flex-direction:column;gap:0.65rem;margin-top:1.15rem;">
              <button
                type="button"
                class="btn btn--primary"
                style="width:100%;"
                data-action="vton-generate"
                ${canGenerate ? '' : 'disabled style="opacity:0.45;cursor:not-allowed;"'}
              >
                ${
                  isBusy
                    ? 'Generating AI Try-On...'
                    : configured
                    ? 'Generate AI Try-On'
                    : 'AI Provider Configuration Required'
                }
              </button>
              <button
                type="button"
                class="btn btn--outline"
                style="width:100%;"
                data-action="vton-add-cart"
                ${!selected || sizeStock <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed;"' : ''}
              >
                ${sizeStock <= 0 ? `Size ${escapeHtml(activeSize)} Out of Stock` : `Add Selected Product to Cart (${escapeHtml(activeSize)})`}
              </button>
            </div>
          </section>
        </div>

        ${
          vtonState.jobStatus === 'completed' && vtonState.outputPreviewUrl
            ? `<section class="vton-result-section" id="vton-result" aria-label="Before and After Try-On Result">
                <span class="eyebrow">Step 03 · Try-On Result</span>
                <h2 class="section-title" style="font-size:clamp(1.6rem,2.6vw,2.35rem);">Before &amp; After Virtual Preview</h2>
                <p class="vton-disclaimer">
                  Showing ${escapeHtml(selected?.title || '')} (ID: <code>${escapeHtml(selected?.id || '')}</code> · ${escapeHtml(selected?.priceLabel || '')}). Visual preview only — not a physical fit guarantee.
                </p>

                <div class="vton-compare-grid">
                  <div class="vton-compare-card">
                    <span class="eyebrow">Before · Your Photo</span>
                    <div class="vton-compare-frame">
                      <img src="${escapeHtml(vtonState.inputPreviewUrl || vtonState.photoDataUrl)}" alt="Original uploaded customer photograph" />
                    </div>
                  </div>
                  <div class="vton-compare-card">
                    <span class="eyebrow">Selected Garment</span>
                    <div class="vton-compare-frame vton-compare-frame--garment">
                      <img src="${escapeHtml(selected?.cleanImage || '')}" alt="${escapeHtml(selected?.title || '')}" />
                    </div>
                  </div>
                  <div class="vton-compare-card" style="border-color:var(--color-border-strong);">
                    <span class="eyebrow">After · AI Try-On Preview</span>
                    <div class="vton-compare-frame">
                      <img src="${escapeHtml(vtonState.outputPreviewUrl)}" alt="AI Virtual Try-On generated preview" />
                    </div>
                  </div>
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1.5rem;">
                  <button type="button" class="btn btn--primary" data-action="vton-add-cart" ${sizeStock <= 0 ? 'disabled' : ''}>
                    Add to Cart · ${escapeHtml(selected?.priceLabel || '')}
                  </button>
                  <a href="${escapeHtml(vtonState.outputPreviewUrl)}" download="thebrandtown-tryon-${escapeHtml(selected?.id || 'preview')}.jpg" class="btn btn--outline">
                    Download Preview
                  </a>
                  <button type="button" class="btn btn--outline" data-action="vton-try-another">Try Another Product</button>
                  <label for="vton-file-input" class="btn btn--outline" style="cursor:pointer;">Change Photo</label>
                  <button type="button" class="btn btn--outline" data-action="vton-delete-photo" style="border-color:#b91c1c;color:#991b1b;">Delete My Photo</button>
                </div>
              </section>`
            : ''
        }
      </div>
    </main>

    ${renderFooter()}
  `;
}

document.addEventListener('change', (e) => {
  if (e.target.id === 'vton-file-input' || e.target.id === 'vton-camera-input') {
    handleFileChosen(e.target.files?.[0]);
  } else if (e.target.id === 'vton-consent') {
    vtonState.consentAccepted = Boolean(e.target.checked);
    render();
  }
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const act = el.getAttribute('data-action');
  if (act === 'vton-filter') {
    vtonState.categoryFilter = el.getAttribute('data-cat') || 'all';
    const visible = getTryOnProducts();
    if (visible.length && !visible.some((p) => p.id === vtonState.selectedProductId)) {
      vtonState.selectedProductId = visible[0].id;
    }
    render();
  } else if (act === 'vton-select-prod') {
    vtonState.selectedProductId = el.getAttribute('data-id');
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.idempotencyKey = newIdem();
    render();
  } else if (act === 'vton-size') {
    vtonState.selectedSize = el.getAttribute('data-size') || 'M';
    render();
  } else if (act === 'vton-generate') {
    handleGenerate();
  } else if (act === 'vton-delete-photo') {
    handleDeleteMyPhoto();
  } else if (act === 'vton-try-another') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (act === 'vton-add-cart') {
    const prod = getSelectedProduct();
    if (!prod) return;
    const avail = getSizeStock(prod, vtonState.selectedSize);
    if (avail <= 0) return;
    store.addToCart(prod.id, vtonState.selectedSize, 1, false);
    vtonState.bagBanner = `Added "${prod.title}" (Size ${vtonState.selectedSize}) to your Shopping Bag.`;
    render();
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  const urlProd = new URLSearchParams(window.location.search).get('product');
  const [cfgRes, prodRes] = await Promise.all([apiJson('/api/vton/config'), apiJson('/api/products')]);
  vtonState.config = cfgRes.ok ? cfgRes.data : { configured: false, provider: 'fashn' };
  if (prodRes.ok && Array.isArray(prodRes.data.products)) {
    vtonState.liveProducts = prodRes.data.products;
  }
  const available = getTryOnProducts();
  vtonState.selectedProductId =
    urlProd && available.some((p) => p.id === urlProd) ? urlProd : available[0]?.id || null;
  vtonState.idempotencyKey = newIdem();
  render();
});
