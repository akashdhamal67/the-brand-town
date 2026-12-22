import { BRAND } from '../data/brand.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function renderCinematicIntro(isOpen) {
  if (!isOpen) return '';
  return `
    <section
      class="cinematic-intro"
      id="cinematic-intro"
      role="dialog"
      aria-modal="true"
      aria-label="The Brand Town Opening"
    >
      <canvas class="cinematic-intro__particles" id="intro-particles" aria-hidden="true"></canvas>
      <div class="cinematic-intro__grid" aria-hidden="true"></div>

      <div class="cinematic-intro__inner">
        <div class="brand-seal brand-seal--intro" data-intro-anim="logo">
          <img src="${escapeHtml(BRAND.logoImage)}" alt="${escapeHtml(BRAND.name)} Circular Logo" />
        </div>

        <span class="cinematic-intro__kicker" data-intro-anim="kicker">
          Viman Nagar · Phoenix Marketcity · Pune
        </span>

        <h1 class="cinematic-intro__title" data-intro-anim="title">
          THE BRAND<br />TOWN
        </h1>

        <p class="cinematic-intro__tagline" data-intro-anim="tagline">
          <span>FASHION FADES.</span>
          <span>STYLE IS ETERNAL.</span>
        </p>

        <div class="cinematic-intro__actions" data-intro-anim="cta">
          <button
            type="button"
            class="btn btn--light btn--intro"
            data-action="enter-store"
          >
            Enter the Store
            ${Icons.arrowRight}
          </button>
        </div>
      </div>
    </section>
  `;
}
