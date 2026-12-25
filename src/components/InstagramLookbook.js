import { BRAND } from '../data/brand.js';
import { INSTAGRAM_REELS } from '../data/looks.js';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

function padTwo(n) {
  return String(n).padStart(2, '0');
}

export function renderInstagramLookbook() {
  const total = INSTAGRAM_REELS.length;
  const first = INSTAGRAM_REELS[0];

  return `
    <section class="section section--ivory lookbook-showcase" id="lookbook" aria-labelledby="lookbook-heading">
      <div class="container">
        <div class="section-header reveal">
          <div>
            <span class="eyebrow">09 / Social Identity · ${escapeHtml(BRAND.instagramHandle)}</span>
            <h2 class="section-title lookbook-showcase__title" id="lookbook-heading">
              See the Style.<br />Feel the Movement.
            </h2>
          </div>
          <p class="section-subtitle">
            Filmed at The Brand Town, Opposite Phoenix Mall, Viman Nagar, Pune. Tap a side frame to bring it forward, or toggle sound to listen.
          </p>
        </div>

        <div class="cine-showcase reveal" data-cine-root>
          <div class="cine-stage" data-cine-stage aria-roledescription="carousel" aria-label="The Brand Town Instagram Reels">
            ${INSTAGRAM_REELS.map((post, idx) => {
              const hasVideo = Boolean(post.videoUrl);
              return `
                <div
                  class="cine-card ${idx === 0 ? 'is-active' : ''}"
                  data-cine-card="${idx}"
                  role="group"
                  aria-label="${escapeHtml(post.title || post.tag)}"
                  tabindex="${idx <= 1 || idx === total - 1 ? '0' : '-1'}"
                >
                  <div class="cine-card__frame">
                    ${
                      hasVideo
                        ? `
                          <video
                            class="cine-card__media"
                            data-src="${escapeHtml(post.videoUrl)}"
                            poster="${escapeHtml(post.image)}"
                            muted
                            playsinline
                            loop
                            preload="none"
                            style="object-position: ${escapeHtml(post.focalPoint)};"
                          ></video>
                          <img
                            class="cine-card__media cine-card__fallback"
                            src="${escapeHtml(post.image)}"
                            alt="${escapeHtml(post.title || post.tag)}"
                            style="object-position: ${escapeHtml(post.focalPoint)};"
                            loading="lazy"
                            decoding="async"
                            hidden
                          />
                          <div class="cine-card__controls">
                            <button
                              type="button"
                              class="cine-ctl-btn"
                              data-reel-play
                              aria-label="Pause video"
                              title="Play / Pause"
                            >
                              ${Icons.pause}
                            </button>
                            <button
                              type="button"
                              class="cine-ctl-btn"
                              data-reel-mute
                              aria-label="Turn sound on"
                              title="Mute / Unmute"
                            >
                              ${Icons.volumeOff}
                            </button>
                          </div>
                        `
                        : `
                          <img
                            class="cine-card__media cine-card__media--still"
                            src="${escapeHtml(post.image)}"
                            alt="${escapeHtml(post.title || post.tag)}"
                            style="object-position: ${escapeHtml(post.focalPoint)};"
                            loading="lazy"
                            decoding="async"
                          />
                        `
                    }
                    <div class="cine-card__scrim" aria-hidden="true"></div>
                    <span class="cine-card__pill">${escapeHtml(post.tag)}</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="cine-info" data-cine-info>
            <div class="cine-info__counter">
              <strong data-cine-current>01</strong>
              <span>/ ${padTwo(total)}</span>
            </div>

            <span class="eyebrow cine-info__tag" data-cine-tag>${escapeHtml(first.tag)}</span>
            <h3 class="cine-info__title" data-cine-title>${escapeHtml(first.title || first.tag)}</h3>
            <p class="cine-info__caption" data-cine-caption>${escapeHtml(first.caption)}</p>

            <div class="cine-progress" aria-hidden="true">
              <span class="cine-progress__bar" data-cine-bar style="width: ${Math.round((1 / total) * 100)}%;"></span>
            </div>

            <div class="cine-nav">
              <div class="cine-arrows">
                <button type="button" class="cine-arrow-btn" data-cine-prev aria-label="Previous reel">
                  ${Icons.arrowLeft}
                </button>
                <button type="button" class="cine-arrow-btn" data-cine-next aria-label="Next reel">
                  ${Icons.arrowRight}
                </button>
              </div>
              <a
                href="${escapeHtml(first.url)}"
                target="_blank"
                rel="noopener noreferrer"
                class="cine-open-link"
                data-cine-link
              >
                Open Reel ↗
              </a>
            </div>

            <div class="cine-info__cta">
              <a
                href="${escapeHtml(BRAND.instagramUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--outline btn--sm"
              >
                ${Icons.instagram}
                Follow ${escapeHtml(BRAND.instagramHandle)}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function initInstagramLookbook(root = document) {
  const section = root.querySelector('#lookbook');
  const cineRoot = section?.querySelector('[data-cine-root]');
  const stage = section?.querySelector('[data-cine-stage]');
  if (!section || !cineRoot || !stage) return;

  const cards = Array.from(stage.querySelectorAll('[data-cine-card]'));
  const total = cards.length;
  if (!total) return;

  const currentEl = section.querySelector('[data-cine-current]');
  const tagEl = section.querySelector('[data-cine-tag]');
  const titleEl = section.querySelector('[data-cine-title]');
  const captionEl = section.querySelector('[data-cine-caption]');
  const barEl = section.querySelector('[data-cine-bar]');
  const linkEl = section.querySelector('[data-cine-link]');
  const prevBtn = section.querySelector('[data-cine-prev]');
  const nextBtn = section.querySelector('[data-cine-next]');

  let activeIndex = 0;
  let isMuted = true;
  let isUserPaused = false;
  let isInViewport = false;
  let videosHydrated = false;

  function hydrateVideos() {
    if (videosHydrated) return;
    videosHydrated = true;
    cards.forEach((card) => {
      const video = card.querySelector('video[data-src]');
      const fallback = card.querySelector('.cine-card__fallback');
      if (!video) return;
      video.src = video.dataset.src;
      video.removeAttribute('data-src');
      video.addEventListener(
        'error',
        () => {
          video.hidden = true;
          const ctl = card.querySelector('.cine-card__controls');
          if (ctl) ctl.hidden = true;
          if (fallback) fallback.hidden = false;
        },
        { once: true }
      );
    });
  }

  function syncControls() {
    cards.forEach((card, idx) => {
      const playBtn = card.querySelector('[data-reel-play]');
      const muteBtn = card.querySelector('[data-reel-mute]');
      const video = card.querySelector('video');
      const paused = idx !== activeIndex || isUserPaused || !video || video.paused;
      if (playBtn) {
        playBtn.innerHTML = paused ? Icons.play : Icons.pause;
        playBtn.setAttribute('aria-label', paused ? 'Play video' : 'Pause video');
      }
      if (muteBtn) {
        muteBtn.innerHTML = isMuted ? Icons.volumeOff : Icons.volumeOn;
        muteBtn.setAttribute('aria-label', isMuted ? 'Turn sound on' : 'Mute video');
      }
    });
  }

  function layoutCards() {
    const isMobile = window.innerWidth <= 900;
    const spread = isMobile ? 66 : 58;

    cards.forEach((card, idx) => {
      let offset = idx - activeIndex;
      if (offset > total / 2) offset -= total;
      if (offset < -total / 2) offset += total;
      const abs = Math.abs(offset);

      const tx = offset * spread;
      const sc = abs === 0 ? 1 : abs === 1 ? 0.76 : 0.56;
      const ry = offset === 0 ? 0 : offset > 0 ? -16 : 16;
      const op = abs === 0 ? 1 : abs === 1 ? 0.92 : 0;
      const z = 10 - abs;
      const dim = abs === 0 ? 0 : abs === 1 ? 0.16 : 0.35;

      card.style.setProperty('--tx', `${tx}%`);
      card.style.setProperty('--sc', String(sc));
      card.style.setProperty('--ry', `${ry}deg`);
      card.style.setProperty('--op', String(op));
      card.style.setProperty('--z', String(z));
      card.style.setProperty('--dim', String(dim));
      card.classList.toggle('is-active', abs === 0);
      card.classList.toggle('is-side', abs === 1);
      card.tabIndex = abs <= 1 ? 0 : -1;
      card.setAttribute('aria-hidden', abs > 1 ? 'true' : 'false');
    });
  }

  function syncInfo() {
    const reel = INSTAGRAM_REELS[activeIndex];
    if (!reel) return;
    if (currentEl) currentEl.textContent = padTwo(activeIndex + 1);
    if (tagEl) tagEl.textContent = reel.tag;
    if (titleEl) titleEl.textContent = reel.title || reel.tag;
    if (captionEl) captionEl.textContent = reel.caption;
    if (barEl) barEl.style.width = `${Math.round(((activeIndex + 1) / total) * 100)}%`;
    if (linkEl) linkEl.href = reel.url;
  }

  function syncPlayback() {
    cards.forEach((card, idx) => {
      const video = card.querySelector('video');
      if (!video || video.hidden) return;
      video.muted = isMuted;
      if (idx === activeIndex && isInViewport && !isUserPaused) {
        hydrateVideos();
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        video.pause();
      }
    });
    syncControls();
  }

  function setActive(nextIdx) {
    const target = ((nextIdx % total) + total) % total;
    if (target === activeIndex) return;
    activeIndex = target;
    isUserPaused = false;
    layoutCards();
    syncInfo();
    syncPlayback();
  }

  cards.forEach((card, idx) => {
    card.addEventListener('click', (e) => {
      const playBtn = e.target.closest('[data-reel-play]');
      if (playBtn) {
        e.stopPropagation();
        if (idx !== activeIndex) {
          setActive(idx);
          return;
        }
        isUserPaused = !isUserPaused;
        syncPlayback();
        return;
      }

      const muteBtn = e.target.closest('[data-reel-mute]');
      if (muteBtn) {
        e.stopPropagation();
        isMuted = !isMuted;
        syncPlayback();
        return;
      }

      if (idx !== activeIndex) {
        setActive(idx);
      }
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (idx !== activeIndex) {
          e.preventDefault();
          setActive(idx);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActive(activeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActive(activeIndex - 1);
      }
    });
  });

  prevBtn?.addEventListener('click', () => setActive(activeIndex - 1));
  nextBtn?.addEventListener('click', () => setActive(activeIndex + 1));

  // Touch & pointer swipe support on stage
  let startX = 0;
  let startY = 0;
  let trackingSwipe = false;

  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      trackingSwipe = true;
    },
    { passive: true }
  );

  stage.addEventListener(
    'touchend',
    (e) => {
      if (!trackingSwipe || !e.changedTouches.length) return;
      trackingSwipe = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
        setActive(dx < 0 ? activeIndex + 1 : activeIndex - 1);
      }
    },
    { passive: true }
  );

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          isInViewport = entry.isIntersecting;
          if (isInViewport) {
            hydrateVideos();
          }
          syncPlayback();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(section);
  } else {
    isInViewport = true;
    hydrateVideos();
  }

  window.addEventListener('resize', layoutCards, { passive: true });

  layoutCards();
  syncInfo();
  syncControls();
}
