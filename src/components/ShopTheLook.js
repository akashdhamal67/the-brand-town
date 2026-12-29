import { BRAND } from '../data/brand.js';
import { SHOP_THE_LOOKS } from '../data/looks.js?v=2';
import { Icons } from './Icons.js';
import { escapeHtml } from '../utils/html.js';

const VOLUME_OFF_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`;
const VOLUME_ON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const PLAY_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="8 5 19 12 8 19 8 5"/></svg>`;
const PAUSE_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
const CHEVRON_LEFT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const CHEVRON_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

function getInitialPos(idx, activeIdx, total) {
  const offset = (idx - activeIdx + total) % total;
  if (offset === 0) return 'center';
  if (offset === 1) return 'next';
  if (offset === total - 1) return 'prev';
  return 'hidden';
}

export function renderShopTheLook() {
  const total = SHOP_THE_LOOKS.length;
  const initialActive = total > 1 ? 1 : 0;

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

        <div class="stl-carousel" role="region" aria-roledescription="carousel" aria-label="Shop the Look video carousel">
          <div class="stl-carousel__glow" aria-hidden="true"></div>

          <button
            type="button"
            class="stl-arrow stl-arrow--prev"
            data-stl-prev
            aria-label="Previous look video"
          >
            ${CHEVRON_LEFT}
          </button>

          <div class="stl-stage" data-stl-stage tabindex="0">
            ${SHOP_THE_LOOKS.map((look, idx) => {
              const pos = getInitialPos(idx, initialActive, total);
              return `
                <article
                  class="stl-slide"
                  data-stl-slide
                  data-index="${idx}"
                  data-pos="${pos}"
                  aria-hidden="${pos === 'center' ? 'false' : 'true'}"
                >
                  <div class="stl-frame">
                    <div class="stl-card">
                      <video
                        src="${escapeHtml(look.videoUrl)}"
                        muted
                        loop
                        playsinline
                        preload="metadata"
                        aria-label="${escapeHtml(look.title)}"
                      ></video>

                      <div class="stl-controls">
                        <button
                          type="button"
                          class="stl-ctrl-btn"
                          data-stl-play
                          data-look-title="${escapeHtml(look.title)}"
                          aria-label="Pause ${escapeHtml(look.title)}"
                          aria-pressed="false"
                        >
                          <span class="stl-ctrl-btn__icon stl-ctrl-btn__icon--pause">${PAUSE_ICON}</span>
                          <span class="stl-ctrl-btn__icon stl-ctrl-btn__icon--play">${PLAY_ICON}</span>
                        </button>
                        <button
                          type="button"
                          class="stl-ctrl-btn"
                          data-stl-mute
                          data-look-title="${escapeHtml(look.title)}"
                          aria-label="Unmute ${escapeHtml(look.title)}"
                          aria-pressed="false"
                        >
                          <span class="stl-ctrl-btn__icon stl-ctrl-btn__icon--muted">${VOLUME_OFF_ICON}</span>
                          <span class="stl-ctrl-btn__icon stl-ctrl-btn__icon--unmuted">${VOLUME_ON_ICON}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>

          <button
            type="button"
            class="stl-arrow stl-arrow--next"
            data-stl-next
            aria-label="Next look video"
          >
            ${CHEVRON_RIGHT}
          </button>

          <div class="stl-dots" role="tablist" aria-label="Select look video">
            ${SHOP_THE_LOOKS.map(
              (look, idx) => `
              <button
                type="button"
                role="tab"
                class="stl-dot ${idx === initialActive ? 'is-active' : ''}"
                data-stl-dot="${idx}"
                aria-label="Show ${escapeHtml(look.title)}"
                aria-selected="${idx === initialActive ? 'true' : 'false'}"
              ></button>
            `
            ).join('')}
          </div>
        </div>
      </div>
    </section>
  `;
}

export function initShopTheLookVideos(root = document) {
  const section = root.querySelector('#shop-the-look');
  if (!section || section.dataset.stlInitialized === 'true') return;

  const stage = section.querySelector('[data-stl-stage]');
  const slideEls = Array.from(section.querySelectorAll('[data-stl-slide]'));
  const prevBtn = section.querySelector('[data-stl-prev]');
  const nextBtn = section.querySelector('[data-stl-next]');
  const dotEls = Array.from(section.querySelectorAll('[data-stl-dot]'));

  if (!stage || !slideEls.length) return;
  section.dataset.stlInitialized = 'true';

  const total = slideEls.length;
  const items = slideEls.map((el, index) => {
    const video = el.querySelector('video');
    const playBtn = el.querySelector('[data-stl-play]');
    const muteBtn = el.querySelector('[data-stl-mute]');
    const title = muteBtn?.getAttribute('data-look-title') || video?.getAttribute('aria-label') || `Look ${index + 1}`;
    return { el, video, playBtn, muteBtn, title, index };
  });

  let activeIndex = Math.max(
    0,
    items.findIndex((it) => it.el.getAttribute('data-pos') === 'center')
  );
  let sectionInView = false;
  let userPaused = false;
  let dragStartX = null;
  let dragStartY = null;
  let pointerId = null;
  let dragLockedHorizontal = false;
  let suppressNextClick = false;

  const syncPlayBtn = (item) => {
    if (!item.playBtn || !item.video) return;
    const isPaused = item.video.paused;
    item.playBtn.classList.toggle('is-paused', isPaused);
    item.playBtn.setAttribute('aria-pressed', String(isPaused));
    item.playBtn.setAttribute('aria-label', isPaused ? `Play ${item.title}` : `Pause ${item.title}`);
  };

  const syncMuteBtn = (item) => {
    if (!item.muteBtn || !item.video) return;
    const isUnmuted = !item.video.muted;
    item.muteBtn.classList.toggle('is-unmuted', isUnmuted);
    item.muteBtn.setAttribute('aria-pressed', String(isUnmuted));
    item.muteBtn.setAttribute('aria-label', isUnmuted ? `Mute ${item.title}` : `Unmute ${item.title}`);
  };

  const safePlay = (item) => {
    if (!item.video || item.video.dataset.unavailable === 'true') return;
    const p = item.video.play?.();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (item.video && !item.video.muted) {
          item.video.muted = true;
          syncMuteBtn(item);
        }
        syncPlayBtn(item);
      });
    }
    syncPlayBtn(item);
  };

  const pauseAndMute = (item) => {
    if (!item.video) return;
    if (!item.video.muted) {
      item.video.muted = true;
    }
    if (!item.video.paused) {
      item.video.pause();
    }
    syncMuteBtn(item);
    syncPlayBtn(item);
  };

  const updatePositions = (prevIndex = activeIndex) => {
    items.forEach((item) => {
      const offset = (item.index - activeIndex + total) % total;
      let pos = 'hidden';
      let z = 0;

      if (offset === 0) {
        pos = 'center';
        z = 4;
      } else if (offset === 1) {
        pos = 'next';
        z = item.index === prevIndex ? 3 : 1;
      } else if (offset === total - 1) {
        pos = 'prev';
        z = item.index === prevIndex ? 3 : 1;
      }

      if (pos === 'prev' && prevIndex !== item.index && item.el.getAttribute('data-pos') === 'next') {
        z = 1;
      }
      if (pos === 'next' && prevIndex !== item.index && item.el.getAttribute('data-pos') === 'prev') {
        z = 1;
      }

      item.el.setAttribute('data-pos', pos);
      item.el.style.zIndex = String(z);
      item.el.setAttribute('aria-hidden', pos === 'center' ? 'false' : 'true');

      if (item.index === activeIndex) {
        if (sectionInView && !userPaused) {
          safePlay(item);
        } else {
          syncPlayBtn(item);
        }
      } else {
        pauseAndMute(item);
      }
    });

    dotEls.forEach((dot, idx) => {
      const active = idx === activeIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-selected', String(active));
    });
  };

  const goTo = (nextIdx) => {
    if (total <= 1) return;
    const normalized = ((nextIdx % total) + total) % total;
    if (normalized === activeIndex) return;
    const prevIndex = activeIndex;
    activeIndex = normalized;
    userPaused = false;
    updatePositions(prevIndex);
  };

  // Setup video listeners & default muted state
  items.forEach((item) => {
    const { video, playBtn, muteBtn, el } = item;
    if (!video) return;

    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    syncMuteBtn(item);
    syncPlayBtn(item);

    video.addEventListener('error', () => {
      video.dataset.unavailable = 'true';
      video.style.display = 'none';
      if (playBtn) playBtn.hidden = true;
      if (muteBtn) muteBtn.hidden = true;
    });

    video.addEventListener('play', () => syncPlayBtn(item));
    video.addEventListener('pause', () => syncPlayBtn(item));
    video.addEventListener('volumechange', () => syncMuteBtn(item));

    if (playBtn) {
      playBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (item.index !== activeIndex || video.dataset.unavailable === 'true') return;
        if (video.paused) {
          userPaused = false;
          safePlay(item);
        } else {
          userPaused = true;
          video.pause();
          syncPlayBtn(item);
        }
      });
    }

    if (muteBtn) {
      muteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (item.index !== activeIndex || video.dataset.unavailable === 'true') return;
        if (video.muted) {
          items.forEach((other) => {
            if (other !== item && other.video && !other.video.muted) {
              other.video.muted = true;
              syncMuteBtn(other);
            }
          });
          video.muted = false;
          syncMuteBtn(item);
          if (video.paused && !userPaused) {
            safePlay(item);
          }
        } else {
          video.muted = true;
          syncMuteBtn(item);
        }
      });
    }

    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-stl-play], [data-stl-mute]')) return;
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        return;
      }
      const pos = el.getAttribute('data-pos');
      if (pos === 'prev' || pos === 'next') {
        goTo(item.index);
      } else if (pos === 'center' && video.dataset.unavailable !== 'true') {
        if (video.paused) {
          userPaused = false;
          safePlay(item);
        } else {
          userPaused = true;
          video.pause();
          syncPlayBtn(item);
        }
      }
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(activeIndex - 1);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(activeIndex + 1);
    });
  }

  dotEls.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = Number(dot.getAttribute('data-stl-dot'));
      if (!Number.isNaN(idx)) goTo(idx);
    });
  });

  // Keyboard support inside carousel stage
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(activeIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(activeIndex + 1);
    }
  });

  // Mouse drag & touch swipe without hijacking vertical page scroll
  const resetDrag = () => {
    dragStartX = null;
    dragStartY = null;
    pointerId = null;
    dragLockedHorizontal = false;
    stage.classList.remove('is-dragging');
  };

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('[data-stl-play], [data-stl-mute]')) return;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    pointerId = e.pointerId;
    dragLockedHorizontal = false;
    suppressNextClick = false;
  });

  stage.addEventListener('pointermove', (e) => {
    if (dragStartX === null || e.pointerId !== pointerId) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (!dragLockedHorizontal) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
        // User is scrolling vertically; bail out immediately
        resetDrag();
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        dragLockedHorizontal = true;
        stage.classList.add('is-dragging');
      }
    }
  });

  const endDrag = (e) => {
    if (dragStartX === null || (pointerId !== null && e.pointerId !== pointerId)) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    const wasHorizontal = dragLockedHorizontal || (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy));
    if (wasHorizontal && Math.abs(dx) > 40) {
      suppressNextClick = true;
      setTimeout(() => {
        suppressNextClick = false;
      }, 250);
      goTo(activeIndex + (dx < 0 ? 1 : -1));
    }
    resetDrag();
  };

  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', resetDrag);

  // Initial state
  if (!('IntersectionObserver' in window)) {
    sectionInView = true;
    updatePositions(activeIndex);
    return;
  }

  updatePositions(activeIndex);

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          sectionInView = true;
          const centerItem = items[activeIndex];
          if (centerItem && !userPaused) {
            safePlay(centerItem);
          }
        } else {
          sectionInView = false;
          items.forEach(pauseAndMute);
        }
      }
    },
    { threshold: 0.22 }
  );

  observer.observe(section);
}
