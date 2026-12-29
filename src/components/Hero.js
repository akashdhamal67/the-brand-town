import { BRAND } from '../data/brand.js';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';

export function renderHero() {
  return `
    <section class="hero" id="hero" aria-label="Featured fashion campaign">
      <div class="hero__media" id="hero-media">
        <video
          id="hero-video"
          class="hero__video"
          autoplay
          muted
          loop
          playsinline
          preload="auto"
          poster="./assets/images/hero-poster.jpg"
        >
          <source src="./assets/video/hero-campaign.mp4" type="video/mp4" />
        </video>
        <div class="hero__scrim" aria-hidden="true"></div>
      </div>

      <div class="container hero__content">
        <div class="hero__grid">
          <div class="hero__copy">
            <span class="hero__kicker">${escapeHtml(BRAND.city)} Editorial Edit · ${escapeHtml(BRAND.instagramHandle)}</span>
            <h1 class="hero__title">The Brand<br />Town</h1>
            <p class="hero__tagline-line">${escapeHtml(BRAND.tagline)}</p>
            <p class="hero__lead">
              ${escapeHtml(BRAND.address)} Outerwear, streetwear denim, crop silhouettes, and curated everyday fashion — shop the latest styles in Pune.
            </p>
            <div class="hero__actions">
              ${renderCtaButton({
                tag: 'a',
                href: '#featured',
                label: 'Shop Now',
              })}
              ${renderCtaButton({
                tag: 'a',
                href: '#showroom-3d',
                label: 'Explore Style Gallery',
              })}
              ${renderCtaButton({
                label: 'Replay Opening',
                size: 'sm',
                attrs: 'data-action="replay-intro"',
              })}
            </div>
          </div>

          <div class="hero__aside">
            <span class="hero__meta">LG 10 · Phoenix Marketcity</span>
            <a href="#featured" data-filter-category="all" data-sort-by="newest" class="hero__scroll">
              Scroll to Explore
            </a>
          </div>
        </div>
      </div>
    </section>
  `;
}
