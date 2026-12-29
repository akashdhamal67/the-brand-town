import { escapeHtml } from '../utils/html.js';

export const CTA_ARROW_SVG = `<svg class="tbt-cta__arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5L11.5 4.5M5.5 4.5h6v6"/></svg>`;

/**
 * Reusable pill CTA button component used across all pages.
 * Renders a dark rounded pill (border-radius: 999px) with uppercase text
 * and an arrow circle at the right end that expands and inverts on hover.
 */
export function renderCtaButton({
  label,
  tag = 'button',
  type = 'button',
  href = '',
  htmlFor = '',
  target = '',
  rel = '',
  size = 'md',
  block = false,
  className = '',
  attrs = '',
  rawLabel = false,
} = {}) {
  const safeTag = tag === 'a' || tag === 'label' ? tag : 'button';
  const classes = ['tbt-cta'];
  if (size === 'xs') classes.push('tbt-cta--xs');
  else if (size === 'sm') classes.push('tbt-cta--sm');
  else if (size === 'lg') classes.push('tbt-cta--lg');
  if (block) classes.push('tbt-cta--block');
  if (className) classes.push(className);

  const attrParts = [`class="${escapeHtml(classes.join(' '))}"`];
  if (safeTag === 'button') {
    attrParts.push(`type="${escapeHtml(type)}"`);
  } else if (safeTag === 'a') {
    attrParts.push(`href="${escapeHtml(href)}"`);
    if (target) attrParts.push(`target="${escapeHtml(target)}"`);
    if (rel) attrParts.push(`rel="${escapeHtml(rel)}"`);
  } else if (safeTag === 'label') {
    if (htmlFor) attrParts.push(`for="${escapeHtml(htmlFor)}"`);
  }
  if (attrs && attrs.trim()) attrParts.push(attrs.trim());

  const innerLabel = rawLabel ? String(label ?? '') : escapeHtml(String(label ?? ''));

  return `<${safeTag} ${attrParts.join(' ')}><span class="tbt-cta__bg" aria-hidden="true"></span><span class="tbt-cta__label">${innerLabel}</span><span class="tbt-cta__circle" aria-hidden="true">${CTA_ARROW_SVG}</span></${safeTag}>`;
}
