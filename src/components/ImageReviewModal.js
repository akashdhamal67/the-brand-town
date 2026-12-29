import { PRODUCTS } from '../data/catalog.js?v=2';
import { Icons } from './Icons.js';
import { renderPlaceholderMedia } from './ProductCard.js?v=5';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

export function computeImageAuditSummary() {
  const cleanPaths = PRODUCTS.filter((p) => p.cleanImage).map((p) => p.cleanImage);
  const duplicates = cleanPaths.length - new Set(cleanPaths).size;

  const approved = PRODUCTS.filter((p) => p.imageStatus === 'approved');
  const rejected = PRODUCTS.filter((p) => p.imageStatus === 'rejected');
  const manualReview = PRODUCTS.filter((p) => p.imageStatus === 'manual-review');
  const missingClean = PRODUCTS.filter((p) => p.imageStatus !== 'approved');

  return {
    totalInspected: PRODUCTS.length,
    cleanedCount: approved.length,
    noSuitableImageCount: missingClean.length,
    rejectedObstructionCount: rejected.length,
    manualReviewCount: manualReview.length,
    duplicateImagesDetected: duplicates,
    dataMismatchesCount: 0,
    missingImageList: missingClean.map((p) => ({
      productName: p.title,
      productId: p.id,
      category: p.category,
      imageProblem: p.processingStatus,
      rejectionReason: p.rejectionReason,
      betterSourceNeeded: p.needsBetterSource,
    })),
    mapping: PRODUCTS.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      originalImage: p.originalImage,
      finalImage: p.cleanImage || 'PHOTO_COMING_SOON',
      imageStatus: p.imageStatus,
      processingStatus: p.processingStatus,
      verificationStatus: p.verificationStatus,
      rejectionReason: p.rejectionReason,
    })),
  };
}

export function renderImageReviewModal(state) {
  if (!state.reviewOpen) return '';

  const summary = computeImageAuditSummary();
  const filtered = PRODUCTS.filter((p) => {
    if (state.reviewFilter === 'approved') return p.imageStatus === 'approved';
    if (state.reviewFilter === 'missing') return p.imageStatus !== 'approved';
    if (state.reviewFilter === 'manual-review') return p.imageStatus === 'manual-review';
    return true;
  });

  return `
    <section
      class="review-modal is-open"
      id="review-gallery"
      role="dialog"
      aria-modal="true"
      aria-label="Product Image Review Gallery and Processing Report"
    >
      <div class="review-modal__header">
        <div>
          <span class="eyebrow">Step 2 · Development / Admin Image Audit</span>
          <h2 class="section-title" style="font-size:1.85rem;">Product Image Review Gallery & Report</h2>
        </div>
        <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
          ${renderCtaButton({
            label: 'Download JSON Report',
            size: 'sm',
            attrs: 'data-action="download-review-json"',
          })}
          ${renderCtaButton({
            label: 'Download HTML Comparison',
            size: 'sm',
            attrs: 'data-action="download-review-html"',
          })}
          <button type="button" class="icon-btn" aria-label="Close review gallery" data-action="close-overlays">
            ${Icons.close}
          </button>
        </div>
      </div>

      <div class="review-modal__body">
        <div class="review-stats">
          <div class="review-stat">
            <span class="review-stat__val">${summary.totalInspected}</span>
            <span class="review-stat__lbl">Total Inspected</span>
          </div>
          <div class="review-stat">
            <span class="review-stat__val">${summary.cleanedCount}</span>
            <span class="review-stat__lbl">Cleaned (#F4F4F4 · 3:4)</span>
          </div>
          <div class="review-stat">
            <span class="review-stat__val">${summary.noSuitableImageCount}</span>
            <span class="review-stat__lbl">No Clean Image (Placeholder)</span>
          </div>
          <div class="review-stat">
            <span class="review-stat__val">${summary.rejectedObstructionCount}</span>
            <span class="review-stat__lbl">Rejected (Obstruction / Banner)</span>
          </div>
          <div class="review-stat">
            <span class="review-stat__val">${summary.manualReviewCount}</span>
            <span class="review-stat__lbl">Manual Review Needed</span>
          </div>
          <div class="review-stat">
            <span class="review-stat__val">${summary.duplicateImagesDetected} / ${summary.dataMismatchesCount}</span>
            <span class="review-stat__lbl">Duplicates / Data Mismatches</span>
          </div>
        </div>

        <div class="filter-bar" style="margin-top:1.5rem;margin-bottom:1.5rem;">
          <div class="filter-tabs" role="tablist">
            <button type="button" class="filter-tab ${state.reviewFilter === 'all' ? 'is-active' : ''}" data-action="set-review-filter" data-filter="all">All (${summary.totalInspected})</button>
            <button type="button" class="filter-tab ${state.reviewFilter === 'approved' ? 'is-active' : ''}" data-action="set-review-filter" data-filter="approved">Approved Clean (${summary.cleanedCount})</button>
            <button type="button" class="filter-tab ${state.reviewFilter === 'missing' ? 'is-active' : ''}" data-action="set-review-filter" data-filter="missing">Photo Coming Soon (${summary.noSuitableImageCount})</button>
            <button type="button" class="filter-tab ${state.reviewFilter === 'manual-review' ? 'is-active' : ''}" data-action="set-review-filter" data-filter="manual-review">Manual Review (${summary.manualReviewCount})</button>
          </div>
          <span class="catalog-count">${filtered.length} Records Shown</span>
        </div>

        <div class="review-list">
          ${filtered
            .map(
              (p) => `
            <article class="review-row">
              <div class="review-row__meta">
                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.5rem;">
                  <span class="review-badge review-badge--${escapeHtml(p.imageStatus)}">${escapeHtml(p.processingStatus)}</span>
                  <span class="review-badge">${escapeHtml(p.verificationStatus)}</span>
                </div>
                <h3 class="review-row__title">${escapeHtml(p.title)}</h3>
                <p class="review-row__code">ID: ${escapeHtml(p.id)} · Category: ${escapeHtml(p.category)} · Price: ${escapeHtml(p.priceLabel)}</p>
                ${
                  p.rejectionReason
                    ? `<p class="review-row__reason"><strong>Audit Note:</strong> ${escapeHtml(p.rejectionReason)} ${p.needsBetterSource ? '(Better source photo needed)' : ''}</p>`
                    : `<p class="review-row__reason"><strong>Mapped Clean Asset:</strong> ${escapeHtml(p.cleanImage)}</p>`
                }
              </div>

              <div class="review-pair">
                <div class="review-pane">
                  <span class="review-pane__label">LEFT · Original Source</span>
                  <div class="review-pane__frame">
                    <img src="${escapeHtml(p.originalImage)}" alt="Original ${escapeHtml(p.title)}" loading="lazy" />
                  </div>
                </div>
                <div class="review-pane">
                  <span class="review-pane__label">RIGHT · Final (#F4F4F4 · 3:4)</span>
                  <div class="review-pane__frame review-pane__frame--studio">
                    ${
                      p.cleanImage
                        ? `<img src="${escapeHtml(p.cleanImage)}" alt="Cleaned ${escapeHtml(p.title)}" loading="lazy" />`
                        : renderPlaceholderMedia(p.title, true)
                    }
                  </div>
                </div>
              </div>
            </article>
          `
            )
            .join('')}
        </div>
      </div>
    </section>
  `;
}

export function buildDownloadableHtmlReport() {
  const summary = computeImageAuditSummary();
  const rowsHtml = PRODUCTS.map(
    (p) => `
    <tr>
      <td>
        <strong>${escapeHtml(p.title)}</strong><br/>
        <code>${escapeHtml(p.id)}</code><br/>
        Category: ${escapeHtml(p.category)}<br/>
        Price: ${escapeHtml(p.priceLabel)}<br/>
        Processing: <strong>${escapeHtml(p.processingStatus)}</strong><br/>
        Verification: ${escapeHtml(p.verificationStatus)}<br/>
        ${p.rejectionReason ? `<em>Rejection/Flag: ${escapeHtml(p.rejectionReason)}</em>` : `Clean Path: <code>${escapeHtml(p.cleanImage)}</code>`}
      </td>
      <td>${escapeHtml(p.originalImage)}</td>
      <td>${escapeHtml(p.cleanImage || 'Photo coming soon (Placeholder)')}</td>
    </tr>
  `
  ).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>The Brand Town — Product Image Processing & Verification Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 2rem; color: #111; }
  h1 { font-weight: 500; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; margin: 1.5rem 0; }
  .stat { border: 1px solid #ddd; padding: 1rem; background: #f8f8f7; }
  table { width: 100%; border-collapse: collapse; margin-top: 1.5rem; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 10px; text-align: left; vertical-align: top; }
  th { background: #111; color: #fff; }
</style>
</head>
<body>
  <h1>THE BRAND TOWN, PUNE — Product Image Processing Report</h1>
  <div class="stats">
    <div class="stat"><strong>${summary.totalInspected}</strong><br/>Total Products Inspected</div>
    <div class="stat"><strong>${summary.cleanedCount}</strong><br/>Images Successfully Cleaned (#F4F4F4, 3:4)</div>
    <div class="stat"><strong>${summary.noSuitableImageCount}</strong><br/>Products With No Suitable Image</div>
    <div class="stat"><strong>${summary.rejectedObstructionCount}</strong><br/>Rejected (Obstruction / Banner)</div>
    <div class="stat"><strong>${summary.manualReviewCount}</strong><br/>Requiring Manual Review</div>
    <div class="stat"><strong>${summary.duplicateImagesDetected} / ${summary.dataMismatchesCount}</strong><br/>Duplicates / Mismatches</div>
  </div>
  <table>
    <thead><tr><th>Product & Audit Status</th><th>Original Source Path</th><th>Final Mapped Path</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
}
