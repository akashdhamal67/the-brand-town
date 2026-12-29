import { BRAND } from '../data/brand.js';
import { Icons } from './Icons.js';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

export function renderVisitStore() {
  return `
    <section class="section visit-store-section" id="visit-store" aria-labelledby="visit-store-heading">
      <div class="container">
        <div class="visit-store-card reveal">
          <div class="brand-seal brand-seal--md visit-store-logo">
            <img src="${escapeHtml(BRAND.logoImage)}" alt="${escapeHtml(BRAND.name)} Logo" />
          </div>

          <span class="eyebrow visit-store-eyebrow">06 / Visit Our Store</span>

          <h2 class="section-title visit-store-title" id="visit-store-heading">
            Visit Our Store
          </h2>

          <p class="visit-store-address">
            <strong>${escapeHtml(BRAND.shortName)}</strong><br />
            ${escapeHtml(BRAND.addressLine1)}<br />
            ${escapeHtml(BRAND.addressLine2)}
          </p>

          <div class="visit-store-details">
            <div class="visit-detail-item">
              <span class="visit-detail-label">Phone / WhatsApp</span>
              <a href="${escapeHtml(BRAND.phoneHref)}" class="visit-detail-link">
                ${escapeHtml(BRAND.phoneDisplay)}
              </a>
            </div>
            <div class="visit-detail-item">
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

          <div class="visit-store-cta-row">
            ${renderCtaButton({
              tag: 'a',
              href: BRAND.whatsappHref,
              target: '_blank',
              rel: 'noopener noreferrer',
              label: `WhatsApp Store · ${BRAND.phoneDisplay}`,
            })}
            ${renderCtaButton({
              tag: 'a',
              href: BRAND.instagramUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              label: `${Icons.instagram}<span>Instagram</span>`,
              rawLabel: true,
            })}
          </div>
        </div>
      </div>
    </section>
  `;
}
