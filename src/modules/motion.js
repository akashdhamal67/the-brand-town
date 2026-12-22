/**
 * GSAP + ScrollTrigger Motion Controller with Safe Fallback
 * Keeps animations refined, fast, and never leaves scroll-jumped sections hidden.
 */

export function initParticles(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return () => {};

  let rafId = null;
  let width = 0;
  let height = 0;
  const particles = [];
  const count = window.innerWidth < 768 ? 22 : 44;

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  for (let i = 0; i < count; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.8 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.18 - Math.random() * 0.42,
      red: i % 3 === 0,
      alpha: 0.22 + Math.random() * 0.45,
    });
  }

  function tick() {
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -10) {
        p.y = height + 10;
        p.x = Math.random() * width;
      }
      if (p.x < -10) p.x = width + 10;
      if (p.x > width + 10) p.x = -10;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha * 0.55})`;
      ctx.fill();
    }
    rafId = requestAnimationFrame(tick);
  }
  tick();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
  };
}

export function animateIntroEntrance() {
  const gsap = window.gsap;
  if (!gsap) return;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  gsap.from('[data-intro-anim="logo"]', {
    scale: 0.82,
    duration: 0.5,
    ease: 'power3.out',
    clearProps: 'transform',
  });
  gsap.from('[data-intro-anim="title"]', {
    y: 24,
    duration: 0.55,
    delay: 0.05,
    ease: 'power3.out',
    clearProps: 'transform',
  });
  gsap.from('[data-intro-anim="tagline"]', {
    y: 14,
    duration: 0.45,
    delay: 0.12,
    ease: 'power2.out',
    clearProps: 'transform',
  });
  gsap.from('[data-intro-anim="cta"]', {
    y: 12,
    duration: 0.45,
    delay: 0.18,
    ease: 'power2.out',
    clearProps: 'transform',
  });
}

export function animateIntroExit(onDone) {
  const el = document.getElementById('cinematic-intro');
  const gsap = window.gsap;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!el || !gsap || reduceMotion) {
    onDone();
    return;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    onDone();
  };

  gsap.killTweensOf(el);
  gsap.killTweensOf('[data-intro-anim]');
  gsap.to(el, {
    yPercent: -100,
    opacity: 0,
    duration: 0.65,
    ease: 'power4.inOut',
    onComplete: finish,
  });
  setTimeout(finish, 800);
}

export function initScrollAnimations() {
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!gsap || !ScrollTrigger || reduceMotion) return;

  gsap.registerPlugin(ScrollTrigger);

  // Subtle parallax scrub on hero video
  const heroVideo = document.querySelector('.hero__video');
  if (heroVideo) {
    gsap.fromTo(
      heroVideo,
      { yPercent: 0, scale: 1.04 },
      {
        yPercent: 8,
        scale: 1.08,
        ease: 'none',
        scrollTrigger: {
          trigger: '#hero',
          start: 'top top',
          end: 'bottom top',
          scrub: true,
        },
      }
    );
  }
}
