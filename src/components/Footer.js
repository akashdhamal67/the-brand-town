import { BRAND } from '../data/brand.js';
import { NAV_LINKS, FILTER_CATEGORIES } from '../data/navigation.js';
import { escapeHtml } from '../utils/html.js';

export function renderFooter() {
  const year = new Date().getFullYear();

  return `
    <footer class="site-footer" id="contact" role="contentinfo">
      <div class="container">
        <div class="footer-grid">
          <div>
            <h2 class="footer-brand__title">${escapeHtml(BRAND.shortName)}</h2>
            <p class="footer-brand__tagline">${escapeHtml(BRAND.tagline)}</p>
            <p class="footer-brand__copy">
              Contemporary apparel, outerwear, and accessories in Viman Nagar, Pune. Stage 1 & Step 2 studio catalog prepared for 3D showroom, live cart, payments, and virtual try-on.
            </p>
            <p class="footer-brand__copy" style="font-size:0.75rem;opacity:0.72;">
              ${escapeHtml(BRAND.instagramSyncNote)}
            </p>
          </div>

          <div>
            <h3 class="footer-col__title">Navigation & Audit</h3>
            <ul class="footer-links">
              ${NAV_LINKS.map(
                (l) => `
                <li>
                  <a
                    href="${escapeHtml(l.href)}"
                    ${l.filter ? `data-filter-category="${escapeHtml(l.filter)}"` : ''}
                  >
                    ${escapeHtml(l.label)}
                  </a>
                </li>
              `
              ).join('')}
              <li>
                <button type="button" data-action="open-review" style="text-align:left;text-decoration:underline;text-underline-offset:4px;">
                  Product Image Review Gallery & Report
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 class="footer-col__title">Categories</h3>
            <ul class="footer-links">
              ${FILTER_CATEGORIES.filter((c) => c.id !== 'all')
                .map(
                  (c) => `
                <li>
                  <a href="#featured" data-filter-category="${escapeHtml(c.id)}">
                    ${escapeHtml(c.label)}
                  </a>
                </li>
              `
                )
                .join('')}
            </ul>
          </div>

          <div>
            <h3 class="footer-col__title">Pune Store & Contact</h3>
            <ul class="footer-links">
              <li>${escapeHtml(BRAND.address)}</li>
              <li>
                <a href="${escapeHtml(BRAND.phoneHref)}">
                  Call / WhatsApp: ${escapeHtml(BRAND.phoneDisplay)}
                </a>
              </li>
              <li>
                <a href="${escapeHtml(BRAND.instagramUrl)}" target="_blank" rel="noopener noreferrer">
                  Instagram: ${escapeHtml(BRAND.instagramHandle)} ↗
                </a>
              </li>
              <li>${escapeHtml(BRAND.hours)}</li>
            </ul>
          </div>
        </div>

        <div class="footer-bottom">
          <span>© ${year} ${escapeHtml(BRAND.name)}, ${escapeHtml(BRAND.city)}. All rights reserved.</span>
          <span>Studio Catalog · #F4F4F4 · 3:4 Verified Assets</span>
        </div>
      </div>
    </footer>
  `;
}
