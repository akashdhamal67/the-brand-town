import { BRAND } from '../data/brand.js';
import { SHOP_THE_LOOKS } from '../data/looks.js?v=2';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

const VOLUME_OFF_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`;
const VOLUME_ON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;

export function renderShopTheLook() {
  return `
    <section class="section section--ivory" id="shop-the-look" aria-labelledby="shop-look-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">04 / Styled Ensembles</span>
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
              <div class="look-slide">
                <div class="look-card reveal">
                  <a
                    href="${escapeHtml(BRAND.instagramUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="look-card__link"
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
                  <button
                    type="button"
                    class="look-sound-btn"
                    data-look-sound
                    data-look-title="${escapeHtml(look.title)}"
                    aria-label="Unmute ${escapeHtml(look.title)}"
                    aria-pressed="false"
                  >
                    <span class="look-sound-btn__icon look-sound-btn__icon--muted">${VOLUME_OFF_ICON}</span>
                    <span class="look-sound-btn__icon look-sound-btn__icon--unmuted">${VOLUME_ON_ICON}</span>
                  </button>
                </div>
              </div>
            `
          ).join('')}
        </div>
      </div>
    </section>
  `;
}

export function initShopTheLookVideos(root = document) {
  const section = root.querySelector('#shop-the-look');
  if (!section || section.dataset.stlInitialized === 'true') return;

  const items = Array.from(section.querySelectorAll('.look-card'))
    .map((card) => {
      const video = card.querySelector('video');
      if (!video) return null;
      const button = card.querySelector('[data-look-sound]');
      const title = button?.getAttribute('data-look-title') || video.getAttribute('aria-label') || 'video';
      return { card, video, button, title };
    })
    .filter(Boolean);

  if (!items.length) return;
  section.dataset.stlInitialized = 'true';

  const syncButton = (item, isUnmuted) => {
    if (!item.button) return;
    item.button.classList.toggle('is-unmuted', isUnmuted);
    item.button.setAttribute('aria-pressed', String(isUnmuted));
    item.button.setAttribute('aria-label', isUnmuted ? `Mute ${item.title}` : `Unmute ${item.title}`);
  };

  const muteItem = (item) => {
    if (!item.video.muted) {
      item.video.muted = true;
    }
    syncButton(item, false);
  };

  const muteAll = (exceptItem = null) => {
    items.forEach((item) => {
      if (item !== exceptItem) {
        muteItem(item);
      }
    });
  };

  const markUnavailable = (item) => {
    item.video.dataset.unavailable = 'true';
    item.video.style.display = 'none';
    if (item.button) {
      item.button.hidden = true;
      item.button.disabled = true;
    }
  };

  items.forEach((item) => {
    const { video, button } = item;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    syncButton(item, false);

    if (video.error) {
      markUnavailable(item);
      return;
    }

    video.addEventListener('error', () => markUnavailable(item));
    video.addEventListener('volumechange', () => syncButton(item, !video.muted));

    if (button) {
      button.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (video.dataset.unavailable === 'true') return;

        if (video.muted) {
          muteAll(item);
          video.muted = false;
          syncButton(item, true);
          const playPromise = video.play?.();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              video.muted = true;
              syncButton(item, false);
            });
          }
        } else {
          muteItem(item);
        }
      });
    }
  });

  if (!('IntersectionObserver' in window)) {
    items.forEach(({ video }) => {
      if (video.dataset.unavailable === 'true') return;
      const playPromise = video.play?.();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    });
    return;
  }

  // Mute all sound automatically when the Shop the Look section scrolls out of view.
  const sectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          muteAll();
        }
      }
    },
    { threshold: 0.1 }
  );
  sectionObserver.observe(section);

  const itemByVideo = new Map(items.map((item) => [item.video, item]));
  const videoObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target;
        const item = itemByVideo.get(video);
        if (!item) continue;

        if (video.dataset.unavailable === 'true') {
          videoObserver.unobserve(video);
          continue;
        }

        if (entry.isIntersecting) {
          const playPromise = video.play?.();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
          }
        } else {
          muteItem(item);
          if (!video.paused) {
            video.pause();
          }
        }
      }
    },
    { threshold: 0.2 }
  );

  items.forEach(({ video }) => {
    if (video.dataset.unavailable === 'true') return;
    if (!video.paused) video.pause();
    videoObserver.observe(video);
  });
}
