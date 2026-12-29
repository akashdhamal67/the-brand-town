import { BRAND } from '../data/brand.js';
import { NAV_LINKS, FILTER_CATEGORIES } from '../data/navigation.js?v=3';
import { escapeHtml } from '../utils/html.js';

export function renderFooter() {
  const year = new Date().getFullYear();
  const hoursMatch = BRAND.hours.match(/^(.*?)(\s*·\s*[\d+\s-]+)$/);
  const hoursText = hoursMatch ? hoursMatch[1] : BRAND.hours;
  const hoursSuffix = hoursMatch ? hoursMatch[2] : '';

  return `
    <footer class="site-footer" id="contact" role="contentinfo">
      <div class="container">
        <div class="footer-grid">
          <div>
            <h2 class="footer-brand__title">${escapeHtml(BRAND.shortName)}</h2>
            <p class="footer-brand__tagline">${escapeHtml(BRAND.tagline)}</p>
            <p class="footer-brand__copy">
              Contemporary apparel, outerwear, and accessories in Viman Nagar, Pune.
            </p>
          </div>

          <div>
            <h3 class="footer-col__title">Explore</h3>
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
              <li>${escapeHtml(hoursText)}${hoursSuffix ? `<span class="footer-hours-phone">${escapeHtml(hoursSuffix)}</span>` : ''}</li>
            </ul>
          </div>
        </div>

        <div class="footer-bottom">
          <span>© ${year} ${escapeHtml(BRAND.name)}, ${escapeHtml(BRAND.city)}. All rights reserved.</span>
        </div>
      </div>
    </footer>
  `;
}
