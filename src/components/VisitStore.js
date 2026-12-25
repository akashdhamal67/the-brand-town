import { BRAND } from '../data/brand.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function renderVisitStore() {
  return `
    <section class="section visit-store-section" id="visit-store" aria-labelledby="visit-store-heading">
      <div class="container">
        <div class="visit-store-card reveal">
          <div class="visit-store-card__left">
            <div style="display:flex;align-items:center;gap:1rem;margin-bottom:1.25rem;">
              <div class="brand-seal brand-seal--md">
                <img src="${escapeHtml(BRAND.logoImage)}" alt="${escapeHtml(BRAND.name)} Logo" />
              </div>
              <span class="eyebrow">09 / Visit Our Store</span>
            </div>

            <h2 class="section-title" id="visit-store-heading">
              Visit Our Store
            </h2>
            <p class="visit-store-address">
              <strong>${escapeHtml(BRAND.shortName)}</strong><br />
              ${escapeHtml(BRAND.addressLine1)}<br />
              ${escapeHtml(BRAND.addressLine2)}
            </p>

            <div class="visit-store-details">
              <div>
                <span class="visit-detail-label">Phone / WhatsApp</span>
                <a href="${escapeHtml(BRAND.phoneHref)}" class="visit-detail-link">
                  ${escapeHtml(BRAND.phoneDisplay)}
                </a>
              </div>
              <div>
                <span class="visit-detail-label">Official Instagram</span>
                <a
                  href="${escapeHtml(BRAND.instagramUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="visit-detail-link"
                >
                  ${escapeHtml(BRAND.instagramHandle)} ↗
                </a>
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:0.85rem;margin-top:2rem;">
              <a
                href="${escapeHtml(BRAND.whatsappHref)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--primary"
              >
                WhatsApp Store · ${escapeHtml(BRAND.phoneDisplay)}
              </a>
              <a
                href="${escapeHtml(BRAND.instagramUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--outline"
              >
                ${Icons.instagram}
                Instagram
              </a>
            </div>
          </div>

          <div class="visit-store-card__right">
            <img
              src="./assets/images/lookbook/store-counter-perfume-bar.jpg"
              alt="Inside The Brand Town Store, East Court, Phoenix Marketcity"
              loading="lazy"
            />
            <div class="visit-store-card__scrim" aria-hidden="true"></div>
            <span class="visit-store-card__tag">LG 10 · East Court · Viman Nagar</span>
          </div>
        </div>
      </div>
    </section>
  `;
}
