import { BRAND } from '../data/brand.js';
import { escapeHtml } from '../utils/html.js';

export function renderBrandStory() {
  return `
    <section class="section brand-story-section" id="brand-story" aria-labelledby="brand-story-heading">
      <div class="container">
        <div class="brand-story-grid">
          <div class="brand-story-visual reveal">
            <div class="brand-story-frame">
              <img
                src="./assets/images/lookbook/storefront-vimannagar.jpg"
                alt="The Brand Town Viman Nagar Storefront"
                loading="lazy"
              />
              <div class="brand-story-frame__overlay">
                <div class="brand-seal brand-seal--lg">
                  <img src="${escapeHtml(BRAND.logoImage)}" alt="${escapeHtml(BRAND.name)} Circular Logo" />
                </div>
              </div>
            </div>
          </div>

          <div class="brand-story-copy reveal">
            <span class="eyebrow">06 / Brand Philosophy</span>
            <h2 class="section-title" id="brand-story-heading">
              Fashion Fades.<br />Style Is Eternal.
            </h2>
            <p class="brand-story-lead">
              Located on the street-level edge of East Court, Phoenix Marketcity in Viman Nagar, The Brand Town brings contemporary outerwear, heavy denim, graphic sweatshirts, angoora knitwear, and bespoke scents under one roof.
            </p>
            <p class="brand-story-body">
              Every piece featured across our digital showroom comes directly from our curated Pune floor — photographed honestly, isolated without altering a single stitch or hue, and built around accessible everyday wardrobe staples.
            </p>

            <div class="brand-story-pillars">
              <div class="brand-pillar">
                <span class="brand-pillar__label">Identity</span>
                <span class="brand-pillar__val">The Brand Town, Pune</span>
              </div>
              <div class="brand-pillar">
                <span class="brand-pillar__label">Curation</span>
                <span class="brand-pillar__val">Authentic In-Store Stock</span>
              </div>
              <div class="brand-pillar">
                <span class="brand-pillar__label">Destination</span>
                <span class="brand-pillar__val">Viman Nagar, Pune</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}
