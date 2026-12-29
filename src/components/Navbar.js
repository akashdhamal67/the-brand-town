import { BRAND } from '../data/brand.js';
import { NAV_LINKS, CAMPAIGN_RIBBON } from '../data/navigation.js?v=3';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function getCartTotalCount(bag) {
  return (bag || []).reduce((sum, item) => sum + (item.quantity || 1), 0);
}

export function renderNavbar(state) {
  const bagCount = getCartTotalCount(state.bag);

  const renderLink = (link) => `
    <a
      class="nav-link"
      href="${escapeHtml(link.href)}"
      ${link.filter ? `data-filter-category="${escapeHtml(link.filter)}"` : ''}
    >
      ${escapeHtml(link.label)}
    </a>
  `;

  return `
    <header class="site-header" id="site-header" role="banner">
      <div class="container header-inner">
        <a href="#hero" class="brand-wordmark" aria-label="${escapeHtml(BRAND.name)} Home">
          <span class="brand-seal brand-seal--nav">
            <img src="./assets/images/brand-logo-red-nav.png" alt="${escapeHtml(BRAND.name)} Logo" />
          </span>
          <span class="brand-wordmark__stack">
            <span class="brand-wordmark__main">${escapeHtml(BRAND.shortName)}</span>
            <span class="brand-wordmark__sub">${escapeHtml(BRAND.city)} · Flagship</span>
          </span>
        </a>

        <div class="header-right-group">
          <nav class="nav-right-links" aria-label="Primary navigation">
            ${NAV_LINKS.map(renderLink).join('')}
            <button
              class="nav-link nav-link--action"
              type="button"
              data-action="open-drawer"
              data-drawer="wishlist"
              aria-label="Wishlist"
            >
              Wishlist${state.wishlist.length ? ` (${state.wishlist.length})` : ''}
            </button>
            <button
              class="nav-link nav-link--action"
              type="button"
              data-action="open-drawer"
              data-drawer="bag"
              aria-label="Shopping Bag"
            >
              Bag${bagCount ? ` (${bagCount})` : ''}
            </button>
            <button
              class="icon-btn"
              type="button"
              aria-label="Search"
              title="Search"
              data-action="open-search"
            >
              ${Icons.search}
            </button>
            <button
              class="icon-btn"
              type="button"
              aria-label="Account"
              title="Account"
              data-action="open-drawer"
              data-drawer="account"
            >
              ${Icons.account}
            </button>
          </nav>

          <button
            class="mobile-menu-btn"
            type="button"
            aria-label="Open navigation menu"
            data-action="open-drawer"
            data-drawer="mobile-nav"
          >
            ${Icons.menu}
            <span class="icon-badge ${bagCount ? 'is-visible' : ''}" id="bag-badge">
              ${bagCount}
            </span>
          </button>
        </div>
      </div>
    </header>
  `;
}

export function renderCampaignRibbon() {
  const repeated = [...CAMPAIGN_RIBBON, ...CAMPAIGN_RIBBON];
  return `
    <div class="campaign-ribbon" aria-label="The Brand Town highlights">
      <div class="campaign-ribbon__track">
        ${repeated.map((item) => `<span>${escapeHtml(item)}</span>`).join('')}
      </div>
    </div>
  `;
}
