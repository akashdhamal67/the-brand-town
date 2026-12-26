import { BRAND } from '../data/brand.js';
import { SHOP_THE_LOOKS } from '../data/looks.js?v=2';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

export function renderShopTheLook() {
  return `
    <section class="section section--ivory" id="shop-the-look" aria-labelledby="shop-look-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">05 / Styled Ensembles</span>
            <h2 class="section-title" id="shop-look-heading">Shop the Look</h2>
            <a
              href="${escapeHtml(BRAND.instagramUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="shop-look-ig-link"
            >
              ${Icons.instagram}
              <span>${escapeHtml(BRAND.instagramHandle)}</span>
            </a>
          </div>
        </div>

        <div class="looks-layout">
          ${SHOP_THE_LOOKS.map(
            (look) => `
              <a
                href="${escapeHtml(BRAND.instagramUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="look-card reveal"
                aria-label="${escapeHtml(look.title)} — View on Instagram"
              >
                <video
                  src="${escapeHtml(look.videoUrl)}"
                  autoplay
                  muted
                  loop
                  playsinline
                  preload="metadata"
                  aria-label="${escapeHtml(look.title)}"
                ></video>
              </a>
            `
          ).join('')}
        </div>
      </div>
    </section>
  `;
}

export function initShopTheLookVideos(root = document) {
  const videos = Array.from(root.querySelectorAll('#shop-the-look .look-card video'));
  if (!videos.length) return;

  const markUnavailable = (video) => {
    video.dataset.unavailable = 'true';
    video.style.display = 'none';
  };

  videos.forEach((video) => {
    video.muted = true;
    video.playsInline = true;

    if (video.error) {
      markUnavailable(video);
      return;
    }

    video.addEventListener('error', () => markUnavailable(video));
  });

  if (!('IntersectionObserver' in window)) {
    videos.forEach((video) => {
      if (video.dataset.unavailable === 'true') return;
      const playPromise = video.play?.();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    });
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target;
        if (video.dataset.unavailable === 'true') {
          observer.unobserve(video);
          continue;
        }
        if (entry.isIntersecting) {
          const playPromise = video.play?.();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
          }
        } else if (!video.paused) {
          video.pause();
        }
      }
    },
    { threshold: 0.2 }
  );

  videos.forEach((video) => {
    if (video.dataset.unavailable === 'true') return;
    if (!video.paused) video.pause();
    observer.observe(video);
  });
}
