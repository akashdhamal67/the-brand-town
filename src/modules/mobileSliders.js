import { Icons } from '../components/Icons.js';

const SLIDER_SELECTORS = [
  '.arrivals-grid',
  '.category-grid',
  '.trending-grid',
  '.catalog-grid',
  '.looks-layout',
  '.highlights-grid',
  '.lookbook-grid',
];

const MAX_DOT_COUNT = 10;

function getGapPx(track) {
  const style = window.getComputedStyle(track);
  const gap = parseFloat(style.columnGap || style.gap || '12');
  return Number.isFinite(gap) ? gap : 12;
}

function getCardStep(track) {
  const firstCard = track.firstElementChild;
  if (!firstCard) return track.clientWidth * 0.6;
  return firstCard.getBoundingClientRect().width + getGapPx(track);
}

function buildControlsMarkup(count, isDark) {
  const useDots = count <= MAX_DOT_COUNT;
  const indicatorHtml = useDots
    ? `<div class="mobile-slider-dots" role="tablist" aria-label="Slide pagination">
        ${Array.from({ length: count })
          .map(
            (_, idx) =>
              `<button type="button" class="mobile-slider-dot ${idx === 0 ? 'is-active' : ''}" data-slide-index="${idx}" aria-label="Go to item ${idx + 1}" aria-current="${idx === 0 ? 'true' : 'false'}"></button>`
          )
          .join('')}
      </div>`
    : `<div class="mobile-slider-progress" aria-live="polite">
        <div class="mobile-slider-progress__track">
          <div class="mobile-slider-progress__bar" style="width: ${Math.max(12, Math.round(100 / count))}%"></div>
        </div>
        <span class="mobile-slider-progress__count">1 / ${count}</span>
      </div>`;

  return `
    <div class="mobile-slider-controls ${isDark ? 'mobile-slider-controls--dark' : ''}">
      ${indicatorHtml}
      <div class="mobile-slider-arrows">
        <button type="button" class="mobile-slider-arrow" data-slider-dir="-1" aria-label="Previous items" disabled>
          <span class="mobile-slider-arrow__icon mobile-slider-arrow__icon--prev">${Icons.arrowRight}</span>
        </button>
        <button type="button" class="mobile-slider-arrow" data-slider-dir="1" aria-label="Next items">
          <span class="mobile-slider-arrow__icon">${Icons.arrowRight}</span>
        </button>
      </div>
    </div>
  `;
}

function syncSliderState(track, controls) {
  const cards = Array.from(track.children);
  const count = cards.length;
  if (!count) return;

  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  const scrollLeft = track.scrollLeft;
  const step = getCardStep(track);

  let activeIndex = step > 0 ? Math.round(scrollLeft / step) : 0;
  if (maxScroll > 0 && scrollLeft >= maxScroll - 4) {
    activeIndex = count - 1;
  }
  activeIndex = Math.max(0, Math.min(count - 1, activeIndex));

  const prevBtn = controls.querySelector('[data-slider-dir="-1"]');
  const nextBtn = controls.querySelector('[data-slider-dir="1"]');
  if (prevBtn) prevBtn.disabled = scrollLeft <= 4;
  if (nextBtn) nextBtn.disabled = maxScroll <= 4 || scrollLeft >= maxScroll - 4;

  const dots = controls.querySelectorAll('.mobile-slider-dot');
  if (dots.length) {
    dots.forEach((dot, idx) => {
      const active = idx === activeIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-current', active ? 'true' : 'false');
    });
  } else {
    const bar = controls.querySelector('.mobile-slider-progress__bar');
    const label = controls.querySelector('.mobile-slider-progress__count');
    if (bar) {
      const pct = count > 1 ? ((activeIndex + 1) / count) * 100 : 100;
      bar.style.width = `${Math.max(10, Math.min(100, pct))}%`;
    }
    if (label) {
      label.textContent = `${activeIndex + 1} / ${count}`;
    }
  }
}

function enhanceTrack(track) {
  if (!track || track.dataset.sliderEnhanced === 'true') return;
  const cards = Array.from(track.children);
  if (cards.length <= 1) return;

  track.dataset.sliderEnhanced = 'true';
  track.classList.add('mobile-slider-track');

  // Ensure horizontally off-screen cards are not stuck invisible from .reveal
  cards.forEach((card) => {
    if (card.classList.contains('reveal')) {
      card.classList.add('is-visible');
    }
    card.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
  });

  // Remove any stale sibling controls before inserting fresh ones
  const nextSibling = track.nextElementSibling;
  if (nextSibling && nextSibling.classList.contains('mobile-slider-controls')) {
    nextSibling.remove();
  }

  const isDark = Boolean(track.closest('.section--ink'));
  track.insertAdjacentHTML('afterend', buildControlsMarkup(cards.length, isDark));
  const controls = track.nextElementSibling;
  if (!controls || !controls.classList.contains('mobile-slider-controls')) return;

  let rafPending = false;
  const onScroll = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      syncSliderState(track, controls);
    });
  };

  track.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  controls.addEventListener('click', (e) => {
    const arrow = e.target.closest('[data-slider-dir]');
    if (arrow) {
      const dir = Number(arrow.getAttribute('data-slider-dir')) || 1;
      const step = getCardStep(track);
      track.scrollBy({ left: dir * step, behavior: 'smooth' });
      return;
    }

    const dot = e.target.closest('[data-slide-index]');
    if (dot) {
      const idx = Number(dot.getAttribute('data-slide-index'));
      if (!Number.isNaN(idx)) {
        const step = getCardStep(track);
        track.scrollTo({ left: idx * step, behavior: 'smooth' });
      }
    }
  });

  syncSliderState(track, controls);
}

export function initMobileSliders(root = document) {
  const tracks = root.querySelectorAll(SLIDER_SELECTORS.join(', '));
  tracks.forEach((track) => enhanceTrack(track));
}
