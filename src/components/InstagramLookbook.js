import { BRAND } from '../data/brand.js';
import { INSTAGRAM_REELS } from '../data/looks.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function renderInstagramLookbook() {
  return `
    <section class="section" id="lookbook" aria-labelledby="lookbook-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">08 / Social Identity · ${escapeHtml(BRAND.instagramHandle)}</span>
            <h2 class="section-title" id="lookbook-heading">Instagram Lookbook</h2>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-start;gap:0.85rem;">
            <p class="section-subtitle">
              Real reels and storefront captures from The Brand Town, Opposite Phoenix Mall, Viman Nagar, Pune.
            </p>
            <a
              href="${escapeHtml(BRAND.instagramUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn--outline btn--sm"
            >
              ${Icons.instagram}
              Follow ${escapeHtml(BRAND.instagramHandle)}
            </a>
          </div>
        </div>

        <div class="lookbook-grid">
          ${INSTAGRAM_REELS.map(
            (post) => `
            <article class="ig-card reveal">
              <div class="ig-card__media">
                <img
                  src="${escapeHtml(post.image)}"
                  alt="${escapeHtml(post.tag)}"
                  style="object-position: ${escapeHtml(post.focalPoint)};"
                  loading="lazy"
                  decoding="async"
                />
                <span class="ig-card__pill">${escapeHtml(post.tag)}</span>
              </div>
              <div class="ig-card__body">
                <p class="ig-card__caption">${escapeHtml(post.caption)}</p>
                <div class="ig-card__footer">
                  <span>${escapeHtml(post.likes)}</span>
                  <a
                    href="${escapeHtml(post.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open on Instagram ↗
                  </a>
                </div>
              </div>
            </article>
          `
          ).join('')}
        </div>
      </div>
    </section>
  `;
}
