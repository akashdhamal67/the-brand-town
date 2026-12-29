import { BRAND } from './data/brand.js';
import { SIZE_OPTIONS } from './data/catalog.js';
import { getMergedCatalog, getSizeStock, getProductEffectivePrice } from './data/liveCatalog.js';
import { store } from './state/store.js';
import { getCartTotalCount } from './components/Navbar.js';
import { renderFooter } from './components/Footer.js';
import { renderCtaButton } from './components/CtaButton.js';
import { escapeHtml } from './utils/html.js';

const DEFAULT_CURATED_MODELS = [
  {
    id: 'bt-model-aarav',
    name: 'Aarav',
    subtitle: 'Full-Body Streetwear · Male',
    pose: 'Standing walk, 3:4 full-frame',
    image: './assets/images/vton-models/model-aarav-streetwear.jpg',
  },
  {
    id: 'bt-model-meera',
    name: 'Meera',
    subtitle: 'Editorial Outdoor · Female',
    pose: 'Upper & mid-body front view',
    image: './assets/images/vton-models/model-meera-editorial.jpg',
  },
  {
    id: 'bt-model-riya',
    name: 'Riya',
    subtitle: 'Studio Lookbook · Female',
    pose: 'Front-facing relaxed fit',
    image: './assets/images/vton-models/model-riya-studio.jpg',
  },
];

const vtonState = {
  config: null,
  liveProducts: [],
  categoryFilter: 'all',
  selectedProductId: null,
  selectedSize: 'M',
  selectedMode: 'self', // 'self' (Mode A) | 'model' (Mode B)
  selectedModelId: 'bt-model-aarav',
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

function getCuratedModels() {
  const list = vtonState.config?.curatedModels;
  return Array.isArray(list) && list.length ? list : DEFAULT_CURATED_MODELS;
}

function getSelectedModel() {
  const models = getCuratedModels();
  return models.find((m) => m.id === vtonState.selectedModelId) || models[0] || null;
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
  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return {
      ok: false,
      status: 0,
      data: { error: 'Virtual Try-On is temporarily unavailable. Please try again shortly.' },
    };
  }
}

function stopPolling() {
  if (vtonState.pollTimer) {
    clearTimeout(vtonState.pollTimer);
    vtonState.pollTimer = null;
  }
}

async function pollStatus(jobId, attempt = 0) {
  if (!jobId || vtonState.jobId !== jobId) return;
  if (attempt > 60) {
    vtonState.jobStatus = 'failed';
    vtonState.error = 'Virtual Try-On is temporarily unavailable. Please try again shortly.';
    render();
    return;
  }
  const res = await apiJson(`/api/vton/status/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    vtonState.jobStatus = 'failed';
    vtonState.error = res.data.error || 'Virtual Try-On is temporarily unavailable. Please try again shortly.';
    render();
    return;
  }

  vtonState.jobStatus = res.data.status || vtonState.jobStatus;
  if (res.data.inputPreviewUrl) vtonState.inputPreviewUrl = res.data.inputPreviewUrl;
  if (res.data.outputDataUrl || res.data.outputPreviewUrl) vtonState.outputPreviewUrl = res.data.outputDataUrl || res.data.outputPreviewUrl;

  if (vtonState.jobStatus === 'completed') {
    vtonState.error = null;
    render();
    return;
  }

  if (vtonState.jobStatus === 'failed') {
    vtonState.error = res.data.error || 'Virtual Try-On is temporarily unavailable. Please try again shortly.';
    render();
    return;
  }

  render();
  vtonState.pollTimer = setTimeout(() => pollStatus(jobId, attempt + 1), 2000);
}

let gradioModulePromise = null;

async function getGradioClient() {
  if (!gradioModulePromise) {
    gradioModulePromise = import('https://cdn.jsdelivr.net/npm/@gradio/client/dist/index.min.js');
  }
  return gradioModulePromise;
}

function buildGarmentDescription(prod) {
  if (!prod) return 'garment';
  const parts = [prod.title];
  if (prod.department) parts.push(prod.department);
  if (prod.category) parts.push(String(prod.category).replace(/-/g, ' '));
  return parts.filter(Boolean).join(', ');
}

async function fetchAsBlob(urlOrDataUrl) {
  const resolved = urlOrDataUrl.startsWith('data:')
    ? urlOrDataUrl
    : new URL(urlOrDataUrl, window.location.href).href;
  const res = await fetch(resolved);
  if (!res.ok) throw new Error('Unable to load image asset.');
  return res.blob();
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read generated image.'));
    reader.readAsDataURL(blob);
  });
}

async function runZeroGpuTryOn(subjectUrl, prod) {
  const [{ Client, handle_file }, subjectBlob, garmentBlob] = await Promise.all([
    getGradioClient(),
    fetchAsBlob(subjectUrl),
    fetchAsBlob(prod.cleanImage),
  ]);

  const client = await Client.connect('yisol/IDM-VTON');
  const result = await client.predict('/tryon', [
    { background: handle_file(subjectBlob), layers: [], composite: null },
    handle_file(garmentBlob),
    buildGarmentDescription(prod),
    true,
    true,
    30,
    42,
  ]);

  const out = result?.data?.[0];
  const outUrl = typeof out === 'string' ? out : out?.url || out?.path;
  if (!outUrl || typeof outUrl !== 'string') {
    throw new Error('No try-on image returned.');
  }

  try {
    const outBlob = await fetchAsBlob(outUrl);
    return await blobToDataUrl(outBlob);
  } catch {
    return outUrl;
  }
}

async function handleGenerate() {
  const prod = getSelectedProduct();
  const model = getSelectedModel();
  const hasPerson = vtonState.selectedMode === 'model' ? Boolean(model) : Boolean(vtonState.photoDataUrl);
  if (!prod) {
    vtonState.error = 'Please select a product to try on.';
    render();
    return;
  }
  if (!hasPerson) {
    vtonState.error =
      vtonState.selectedMode === 'model'
        ? 'Please select a model first.'
        : 'Please upload your photograph first.';
    render();
    return;
  }
  if (!vtonState.consentAccepted) {
    vtonState.error = 'Please tick the privacy consent checkbox above before clicking TRY IT ON.';
    render();
    return;
  }
  stopPolling();
  vtonState.error = null;
  vtonState.bagBanner = null;
  vtonState.outputPreviewUrl = null;
  vtonState.jobStatus = 'starting';
  vtonState.idempotencyKey = vtonState.idempotencyKey || newIdem();
  render();

  if (!vtonState.config?.configured) {
    const subjectUrl = vtonState.selectedMode === 'model' ? model.image : vtonState.photoDataUrl;
    vtonState.inputPreviewUrl = subjectUrl;
    vtonState.jobStatus = 'processing';
    render();
    try {
      const outputUrl = await runZeroGpuTryOn(subjectUrl, prod);
      vtonState.outputPreviewUrl = outputUrl;
      vtonState.jobStatus = 'completed';
      vtonState.idempotencyKey = null;
      render();
      document.getElementById('vton-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      vtonState.jobStatus = 'failed';
      vtonState.error =
        'The free AI fitting room is currently busy or queued. Please try again in a moment, or send your photo on WhatsApp for styling assistance.';
      render();
    }
    return;
  }

  const payload =
    vtonState.selectedMode === 'model'
      ? {
          mode: 'model',
          modelId: model.id,
          productId: prod.id,
          consentAccepted: vtonState.consentAccepted,
          idempotencyKey: vtonState.idempotencyKey,
        }
      : {
          mode: 'self',
          productId: prod.id,
          photoDataUrl: vtonState.photoDataUrl,
          consentAccepted: vtonState.consentAccepted,
          idempotencyKey: vtonState.idempotencyKey,
        };

  const res = await apiJson('/api/vton/run', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.data.jobId) {
    vtonState.jobStatus = 'failed';
    vtonState.error = res.data.error || 'Virtual Try-On is temporarily unavailable. Please try again shortly.';
    render();
    return;
  }

  vtonState.jobId = res.data.jobId;
  vtonState.jobStatus = res.data.status || 'processing';
  vtonState.inputPreviewUrl =
    res.data.inputPreviewUrl || (vtonState.selectedMode === 'model' ? model.image : vtonState.photoDataUrl);
  if (res.data.outputDataUrl || res.data.outputPreviewUrl) {
    vtonState.outputPreviewUrl = res.data.outputDataUrl || res.data.outputPreviewUrl;
  }
  vtonState.idempotencyKey = null;
  render();
  if (vtonState.jobStatus === 'completed' && vtonState.outputPreviewUrl) {
    document.getElementById('vton-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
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
  const applyDataUrl = (dataUrl) => {
    vtonState.error = null;
    vtonState.selectedMode = 'self';
    vtonState.photoDataUrl = dataUrl;
    vtonState.photoMeta = { name: file.name, sizeKB: Math.round(file.size / 1024) };
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.idempotencyKey = newIdem();
    render();
  };

  const reader = new FileReader();
  reader.onload = () => {
    const rawUrl = String(reader.result || '');
    const img = new Image();
    img.onload = () => {
      const maxDim = 1024;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        applyDataUrl(canvas.toDataURL('image/jpeg', 0.88));
        return;
      }
      applyDataUrl(rawUrl);
    };
    img.onerror = () => applyDataUrl(rawUrl);
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

function render() {
  const root = document.getElementById('vton-root');
  if (!root) return;

  const bagCount = getCartTotalCount();
  const products = getTryOnProducts();
  const selected = getSelectedProduct();
  const models = getCuratedModels();
  const selectedModel = getSelectedModel();
  const cfg = vtonState.config;
  const configured = Boolean(cfg && cfg.configured);
  const sizes = selected?.sizes || SIZE_OPTIONS;
  const activeSize = sizes.includes(vtonState.selectedSize) ? vtonState.selectedSize : sizes[0];
  const sizeStock = selected ? getSizeStock(selected, activeSize) : 0;
  const effPrice = selected ? getProductEffectivePrice(selected) : null;
  const isBusy = ['starting', 'in_queue', 'processing'].includes(vtonState.jobStatus);
  const hasSubject = vtonState.selectedMode === 'model' ? Boolean(selectedModel) : Boolean(vtonState.photoDataUrl);
  const canGenerate = Boolean(selected) && hasSubject && vtonState.consentAccepted && !isBusy;

  const allEligible = getMergedCatalog({ liveProducts: vtonState.liveProducts }).filter(
    (p) => p.imageStatus === 'approved' && Boolean(p.cleanImage) && p.active !== false
  );
  const allCats = [
    ['all', 'All Garments'],
    ['leather-jackets', 'Leather Jackets'],
    ['denim-jackets', 'Denim Jackets'],
    ['hoodies', 'Hoodies & Sweatshirts'],
    ['sweaters', 'Knitwear & Sweaters'],
    ['shirts', 'Shirts'],
    ['tshirts', 'T-Shirts'],
    ['womens-wear', "Women's Wear"],
  ];
  const cats = allCats.filter(
    ([cid]) => cid === 'all' || allEligible.some((p) => p.category === cid || (p.categories && p.categories.includes(cid)))
  );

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
          <a href="./index.html#showroom-3d" class="nav-link">Style Gallery</a>
          <a href="./index.html#featured" class="nav-link">Bag${bagCount ? ` (${bagCount})` : ''}</a>
        </nav>
        ${renderCtaButton({
          tag: 'a',
          href: './index.html',
          label: 'Store',
          size: 'sm',
          className: 'vton-mobile-back',
        })}
      </div>
    </header>

    <main class="vton-main">
      <div class="container">
        <div class="vton-hero-banner">
          <span class="eyebrow">Virtual Fitting Room · The Brand Town</span>
          <h1 class="section-title">THE BRAND TOWN — VIRTUAL FITTING ROOM</h1>
          <p class="vton-disclaimer">
            Select a Brand Town garment and upload your photograph (<strong>Mode A</strong>) or choose a curated Brand Town model (<strong>Mode B</strong>) to preview how it looks on you. Previews are visual styling aids only.
          </p>
        </div>

        ${
          vtonState.error
            ? `<div class="vton-error-box" role="alert">
                <div>${escapeHtml(vtonState.error)}</div>
                <div style="margin-top:0.65rem;">
                  ${renderCtaButton({
                    tag: 'a',
                    href: `${BRAND.whatsappHref}?text=${encodeURIComponent(
                      `Hi The Brand Town, I'd like to try on "${selected?.title || 'this outfit'}" and get styling help.`
                    )}`,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    label: 'Try via WhatsApp Store',
                    size: 'sm',
                  })}
                </div>
              </div>`
            : ''
        }
        ${
          vtonState.bagBanner
            ? `<div class="vton-status-bar" style="margin-bottom:1.25rem;background:#ecfdf5;border-color:#059669;color:#065f46;" role="status">${escapeHtml(vtonState.bagBanner)}</div>`
            : ''
        }

        <div class="vton-workspace">
          <!-- Step 01: Choose Real Brand Town Garment -->
          <section class="vton-panel" id="vton-step-garment" aria-label="Choose Your Brand Town Product">
            <span class="eyebrow">Step 01</span>
            <h2 class="vton-step-title">Choose Your Brand Town Product</h2>

            <div class="filter-tabs" style="margin-bottom:1rem;">
              ${cats
                .map(
                  ([cid, clbl]) =>
                    `<button type="button" class="filter-tab ${vtonState.categoryFilter === cid ? 'is-active' : ''}" data-action="vton-filter" data-cat="${cid}">${clbl}</button>`
                )
                .join('')}
            </div>

            <div class="vton-product-strip">
              ${products
                .map(
                  (p) => `<button type="button" class="vton-prod-tile ${selected?.id === p.id ? 'is-selected' : ''}" data-action="vton-select-prod" data-id="${escapeHtml(p.id)}">
                    <img class="vton-prod-tile__img" src="${escapeHtml(p.cleanImage)}" alt="${escapeHtml(p.title)}" loading="lazy" />
                    <span class="vton-prod-tile__title">${escapeHtml(p.title)}</span>
                    <span class="vton-prod-tile__price">${escapeHtml(p.priceLabel)}</span>
                  </button>`
                )
                .join('')}
            </div>

            ${
              selected
                ? `<div class="vton-selected-box">
                    <img class="vton-selected-box__img" src="${escapeHtml(selected.cleanImage)}" alt="${escapeHtml(selected.title)}" />
                    <div>
                      <span class="eyebrow">${escapeHtml(selected.categoryLabel)} · ${escapeHtml(selected.color)}</span>
                      <h3 style="font-family:var(--font-display);font-size:1.35rem;font-weight:400;margin-top:0.2rem;">${escapeHtml(selected.title)}</h3>
                      <p style="font-size:0.9rem;color:var(--color-text-muted);margin-top:0.25rem;">
                        ${effPrice !== null ? escapeHtml(selected.priceLabel) : escapeHtml(selected.priceLabel)}
                      </p>
                      <div style="margin-top:0.65rem;">
                        <span class="eyebrow" style="display:block;margin-bottom:0.35rem;">Size: ${escapeHtml(activeSize)} (${sizeStock} in stock)</span>
                        <div class="size-pills">
                          ${sizes
                            .map(
                              (sz) =>
                                `<button type="button" class="size-pill ${activeSize === sz ? 'is-active' : ''}" data-action="vton-size" data-size="${escapeHtml(sz)}">${escapeHtml(sz)}</button>`
                            )
                            .join('')}
                        </div>
                      </div>
                    </div>
                  </div>`
                : ''
            }
          </section>

          <!-- Step 02: Select Try-On Mode (Mode A: Self | Mode B: AI Model) + Consent + Generate -->
          <section class="vton-panel" id="vton-step-subject" aria-label="Choose Try-On Mode and Generate">
            <span class="eyebrow">Step 02</span>
            <h2 class="vton-step-title">Select Try-On Mode</h2>

            <div class="vton-mode-tabs" role="tablist" aria-label="Try-On Mode">
              <button
                type="button"
                role="tab"
                aria-selected="${vtonState.selectedMode === 'self' ? 'true' : 'false'}"
                class="vton-mode-tab ${vtonState.selectedMode === 'self' ? 'is-active' : ''}"
                data-action="vton-mode"
                data-mode="self"
              >
                Mode A · Try On Yourself
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="${vtonState.selectedMode === 'model' ? 'true' : 'false'}"
                class="vton-mode-tab ${vtonState.selectedMode === 'model' ? 'is-active' : ''}"
                data-action="vton-mode"
                data-mode="model"
              >
                Mode B · Choose an AI Model
              </button>
            </div>

            ${
              vtonState.selectedMode === 'model'
                ? `<div aria-label="Curated Brand Town Models">
                    <div class="vton-model-grid">
                      ${models
                        .map(
                          (m) => `<button type="button" class="vton-model-card ${selectedModel?.id === m.id ? 'is-selected' : ''}" data-action="vton-select-model" data-model-id="${escapeHtml(m.id)}">
                            <img class="vton-model-card__img" src="${escapeHtml(m.image)}" alt="${escapeHtml(m.name)}" />
                            <span class="vton-model-card__name">${escapeHtml(m.name)}</span>
                            <span class="vton-model-card__meta">${escapeHtml(m.subtitle)}</span>
                          </button>`
                        )
                        .join('')}
                    </div>
                    ${
                      selectedModel
                        ? `<p style="font-size:0.78rem;color:var(--color-text-muted);margin-bottom:0.75rem;">
                            Selected Model: <strong>${escapeHtml(selectedModel.name)}</strong> (${escapeHtml(selectedModel.pose)}) — previewing <strong>${escapeHtml(selected?.title || '')}</strong>.
                          </p>`
                        : ''
                    }
                  </div>`
                : `<div class="vton-upload-drop">
                    ${
                      vtonState.photoDataUrl
                        ? `<div class="vton-upload-preview-wrap">
                            <img src="${escapeHtml(vtonState.photoDataUrl)}" alt="Uploaded customer portrait preview" />
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:0.6rem;justify-content:center;">
                            ${renderCtaButton({
                              tag: 'label',
                              htmlFor: 'vton-file-input',
                              label: 'Replace Photo',
                              size: 'sm',
                            })}
                            ${renderCtaButton({
                              label: 'Remove / Delete My Photo',
                              size: 'sm',
                              attrs: 'data-action="vton-delete-photo"',
                            })}
                          </div>`
                        : `<div class="vton-guidelines">
                            <strong>Photo Guidelines for Accurate Previews:</strong>
                            <ul style="margin-top:0.3rem;padding-left:1rem;list-style:disc;">
                              <li>Front-facing, well-lit full-body or upper-body photo clearly showing you.</li>
                              <li>Minimal clutter behind you; stand naturally facing the camera.</li>
                              <li>Supported formats: JPG, JPEG, PNG, or WebP (max 8 MB, minimum 320×420 px).</li>
                            </ul>
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:0.65rem;justify-content:center;">
                            ${renderCtaButton({
                              tag: 'label',
                              htmlFor: 'vton-file-input',
                              label: 'Upload From Gallery / Computer',
                              size: 'sm',
                            })}
                            ${renderCtaButton({
                              tag: 'label',
                              htmlFor: 'vton-camera-input',
                              label: 'Use Camera (Mobile)',
                              size: 'sm',
                            })}
                          </div>`
                    }
                  </div>`
            }

            <input type="file" id="vton-file-input" accept="image/jpeg,image/png,image/webp" class="sr-only" />
            <input type="file" id="vton-camera-input" accept="image/jpeg,image/png,image/webp" capture="user" class="sr-only" />

            <label class="vton-consent-label">
              <input type="checkbox" id="vton-consent" ${vtonState.consentAccepted ? 'checked' : ''} />
              <span>
                ${
                  vtonState.selectedMode === 'model'
                    ? `I understand this virtual try-on preview is a visual styling aid only and does not guarantee exact fabric appearance or physical fit.`
                    : `I give permission to temporarily process my photograph for this virtual try-on preview. Photos are kept private, never used for model training, and automatically deleted after ${cfg?.retentionMinutes || 15} minutes (or immediately via Delete My Photo).`
                }
              </span>
            </label>

            ${
              isBusy
                ? `<div class="vton-loading-card" role="status" aria-live="polite">
                    <span class="vton-spinner" aria-hidden="true"></span>
                    <div>
                      <p class="vton-loading-card__title">Creating Your Virtual Try-On</p>
                      <p class="vton-loading-card__sub">Fitting the selected garment while preserving your look. This usually takes 15–30 seconds.</p>
                    </div>
                  </div>`
                : ''
            }

            <div style="display:flex;flex-direction:column;gap:0.65rem;margin-top:1.15rem;">
              ${renderCtaButton({
                label: isBusy ? 'Creating Your Look...' : 'Try It On',
                block: true,
                attrs: `data-action="vton-generate"${isBusy ? ' disabled' : ''}`,
              })}
              ${renderCtaButton({
                label: sizeStock <= 0 ? `Size ${activeSize} Out of Stock` : `Add Selected Product to Cart (${activeSize})`,
                block: true,
                attrs: `data-action="vton-add-cart"${!selected || sizeStock <= 0 ? ' disabled' : ''}`,
              })}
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
                    <span class="eyebrow">${vtonState.selectedMode === 'model' ? `Model · ${escapeHtml(selectedModel?.name || 'Brand Town')}` : 'Before · Your Photo'}</span>
                    <div class="vton-compare-frame">
                      <img src="${escapeHtml(vtonState.inputPreviewUrl || (vtonState.selectedMode === 'model' ? selectedModel?.image : vtonState.photoDataUrl))}" alt="Original subject photograph" />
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
                  ${renderCtaButton({
                    label: `Add to Cart · ${selected?.priceLabel || ''} (${activeSize})`,
                    attrs: `data-action="vton-add-cart"${sizeStock <= 0 ? ' disabled' : ''}`,
                  })}
                  ${renderCtaButton({
                    label: 'Download Result',
                    attrs: 'data-action="vton-download"',
                  })}
                  ${renderCtaButton({
                    label: 'Try Another Product',
                    attrs: 'data-action="vton-try-another"',
                  })}
                  ${
                    vtonState.selectedMode === 'self'
                      ? `${renderCtaButton({
                          tag: 'label',
                          htmlFor: 'vton-file-input',
                          label: 'Upload Another Photo',
                        })}
                         ${renderCtaButton({
                           label: 'Delete My Photo',
                           attrs: 'data-action="vton-delete-photo"',
                         })}`
                      : renderCtaButton({
                          label: 'Try Another Model',
                          attrs: 'data-action="vton-try-another-model"',
                        })
                  }
                  ${renderCtaButton({
                    tag: 'a',
                    href: `./index.html?product=${selected?.id || ''}#featured`,
                    label: 'Return to Product',
                  })}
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
  } else if (act === 'vton-mode') {
    vtonState.selectedMode = el.getAttribute('data-mode') === 'model' ? 'model' : 'self';
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.error = null;
    vtonState.idempotencyKey = newIdem();
    render();
  } else if (act === 'vton-select-model') {
    vtonState.selectedModelId = el.getAttribute('data-model-id') || DEFAULT_CURATED_MODELS[0].id;
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.error = null;
    vtonState.idempotencyKey = newIdem();
    render();
  } else if (act === 'vton-generate') {
    handleGenerate();
  } else if (act === 'vton-delete-photo') {
    handleDeleteMyPhoto();
  } else if (act === 'vton-try-another-model') {
    vtonState.selectedMode = 'model';
    vtonState.outputPreviewUrl = null;
    vtonState.jobStatus = 'idle';
    vtonState.idempotencyKey = newIdem();
    render();
    document.getElementById('vton-step-subject')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (act === 'vton-download') {
    if (!vtonState.outputPreviewUrl) return;
    const prod = getSelectedProduct();
    fetch(vtonState.outputPreviewUrl, { credentials: 'same-origin' })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `thebrandtown-tryon-${prod?.id || 'result'}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })
      .catch(() => {
        vtonState.error = 'Unable to download the generated image. Please try again.';
        render();
      });
  } else if (act === 'vton-try-another') {
    document.getElementById('vton-step-garment')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  const qs = new URLSearchParams(window.location.search);
  const urlProd = qs.get('product');
  const urlSize = qs.get('size');
  const [cfgRes, prodRes] = await Promise.all([apiJson('/api/vton/config'), apiJson('/api/products')]);
  vtonState.config = cfgRes.ok ? cfgRes.data : { configured: false, provider: 'self_hosted', modelName: 'fashn-vton-1.5' };
  if (prodRes.ok && Array.isArray(prodRes.data.products)) {
    vtonState.liveProducts = prodRes.data.products;
  }
  const available = getTryOnProducts();
  vtonState.selectedProductId =
    urlProd && available.some((p) => p.id === urlProd) ? urlProd : available[0]?.id || null;
  if (urlSize && SIZE_OPTIONS.includes(urlSize)) {
    vtonState.selectedSize = urlSize;
  }
  vtonState.idempotencyKey = newIdem();
  render();
});
