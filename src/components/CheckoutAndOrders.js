import { BRAND } from '../data/brand.js';
import { Icons } from './Icons.js';
import { renderCtaButton } from './CtaButton.js';
import { escapeHtml } from '../utils/html.js';
import { INDIAN_STATES, formatOrderDate } from '../modules/payments.js';

function statusLabel(val) {
  switch (val) {
    case 'paid':
      return 'Paid';
    case 'unpaid':
      return 'Unpaid';
    case 'confirmed':
      return 'Confirmed';
    case 'awaiting_store_confirmation':
      return 'Awaiting Store Confirmation';
    case 'payment_verification_failed':
      return 'Verification Failed';
    case 'pending':
    default:
      return 'Pending';
  }
}

export function renderOrderHistorySection(state) {
  const orders = state.orders || [];
  return `
    <div class="orders-history-block">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;">
        <h3 style="font-family:var(--font-display);font-size:1.6rem;font-weight:400;">Order History</h3>
        ${renderCtaButton({
          label: state.ordersLoading ? 'Refreshing...' : 'Refresh',
          size: 'xs',
          attrs: 'data-action="refresh-orders"',
        })}
      </div>

      ${
        orders.length
          ? `<div class="order-history-list">
              ${orders
                .map((ord) => {
                  const isPaid = ord.paymentStatus === 'paid';
                  const items = ord.totals?.lines || [];
                  const totalINR = ord.totals?.finalTotalINR || 0;
                  return `
                  <article class="order-card">
                    <div class="order-card__top">
                      <div>
                        <div class="order-card__id">${escapeHtml(ord.orderId)}</div>
                        <div class="order-card__date">${escapeHtml(formatOrderDate(ord.createdAt))}</div>
                      </div>
                      <div class="order-card__badges">
                        <span class="status-pill ${isPaid ? 'status-pill--paid' : 'status-pill--pending'}">
                          Payment: ${escapeHtml(statusLabel(ord.paymentStatus))}
                        </span>
                        <span class="status-pill">
                          ${escapeHtml(statusLabel(ord.orderStatus))}
                        </span>
                      </div>
                    </div>

                    <ul class="order-card__items">
                      ${items
                        .map(
                          (it) => `
                        <li>
                          <span>${escapeHtml(it.title)} (${escapeHtml(it.size)} · ${escapeHtml(it.color || '')} × ${it.quantity})</span>
                          <span>${it.lineTotalINR ? `₹${it.lineTotalINR.toLocaleString('en-IN')}` : escapeHtml(it.priceLabel)}</span>
                        </li>
                      `
                        )
                        .join('')}
                    </ul>

                    <div class="order-card__foot">
                      <span>Total Amount</span>
                      <strong>${totalINR > 0 ? `₹${totalINR.toLocaleString('en-IN')}` : 'Bundle / In-store'}</strong>
                    </div>
                  </article>
                `;
                })
                .join('')}
            </div>`
          : `<p style="font-size:var(--text-sm);color:var(--color-text-muted);line-height:1.6;">
              No orders recorded in this browser yet. Completed checkouts and reservations will appear here with live order status.
            </p>`
      }
    </div>
  `;
}

export function renderCheckoutModalContent(state, bagSummary, shippingInfo) {
  if (state.orderConfirmed) {
    const ord = state.orderConfirmed;
    const isPaid = ord.paymentStatus === 'paid';
    const items = ord.totals?.lines || [];
    const cust = ord.customer || {};
    const totalINR = ord.totals?.finalTotalINR || 0;
    const whatsappLines = items
      .map((l) => `• ${l.title} (Size: ${l.size}, Qty: ${l.quantity}) — ${l.priceLabel}`)
      .join('\n');
    const waUrl = `${BRAND.whatsappHref}?text=${encodeURIComponent(
      `Order Reference ${ord.orderId} (${statusLabel(ord.paymentStatus)}):\nCustomer: ${cust.fullName} (${cust.phone})\nAddress: ${cust.address}, ${cust.city}, ${cust.state} - ${cust.pinCode}\n\n${whatsappLines}`
    )}`;

    return `
      <div class="modal-body checkout-modal-body">
        <div class="modal-close-row">
          <span class="eyebrow">${isPaid ? 'Order Confirmation · Payment Verified' : 'Store Reservation · Payment Pending'}</span>
          <button type="button" class="icon-btn" aria-label="Close confirmation" data-action="close-overlays">
            ${Icons.close}
          </button>
        </div>

        <h3 class="modal-title" style="margin-top:0.5rem;">
          ${isPaid ? 'Thank You — Your Order Is Confirmed' : 'Reservation Logged (Payment Pending)'}
        </h3>
        <p class="modal-desc">
          ${
            isPaid
              ? `Payment verified for Order <strong>${escapeHtml(ord.orderId)}</strong>${ord.razorpayPaymentId ? ` (Payment ID: <code>${escapeHtml(ord.razorpayPaymentId)}</code>)` : ''}. Receipt details are saved below and in your Order History.`
              : `Your reservation <strong>${escapeHtml(ord.orderId)}</strong> has been recorded with status <strong>${escapeHtml(statusLabel(ord.orderStatus))}</strong>. No online charge was processed.`
          }
        </p>

        <div class="confirmation-grid">
          <div class="confirmation-box">
            <span class="detail-label"><span>Order Summary</span></span>
            <div class="checkout-lines" style="margin-top:0.65rem;">
              ${items
                .map(
                  (l) => `
                <div class="modal-fact-row">
                  <span>${escapeHtml(l.title)} · Size ${escapeHtml(l.size)} (${escapeHtml(l.color || '')}) × ${l.quantity}</span>
                  <span>${l.lineTotalINR ? `₹${l.lineTotalINR.toLocaleString('en-IN')}` : escapeHtml(l.priceLabel)}</span>
                </div>
              `
                )
                .join('')}
              <div class="modal-fact-row">
                <span>Shipping</span>
                <span>${escapeHtml(ord.totals?.shippingLabel || 'In-store / Pune pickup free')}</span>
              </div>
              <div class="modal-fact-row" style="font-weight:600;">
                <span>Total Amount</span>
                <span>${totalINR > 0 ? `₹${totalINR.toLocaleString('en-IN')}` : 'Bundle / In-store'}</span>
              </div>
            </div>
          </div>

          <div class="confirmation-box">
            <span class="detail-label"><span>Delivery Address & Status</span></span>
            <p style="font-size:var(--text-sm);line-height:1.65;margin-top:0.65rem;">
              <strong>${escapeHtml(cust.fullName || '')}</strong><br />
              ${escapeHtml(cust.phone || '')} · ${escapeHtml(cust.email || '')}<br />
              ${escapeHtml(cust.address || '')}<br />
              ${escapeHtml(cust.city || '')}, ${escapeHtml(cust.state || '')} — ${escapeHtml(cust.pinCode || '')}
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.85rem;">
              <span class="status-pill ${isPaid ? 'status-pill--paid' : 'status-pill--pending'}">
                Payment: ${escapeHtml(statusLabel(ord.paymentStatus))}
              </span>
              <span class="status-pill">Status: ${escapeHtml(statusLabel(ord.orderStatus))}</span>
            </div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1.25rem;">
          ${renderCtaButton({
            label: 'View Order History',
            attrs: 'data-action="open-drawer" data-drawer="account"',
          })}
          ${renderCtaButton({
            tag: 'a',
            href: waUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            label: `WhatsApp Store (${BRAND.phoneDisplay})`,
          })}
          ${renderCtaButton({
            label: 'Continue Shopping',
            attrs: 'data-action="close-overlays"',
          })}
        </div>
      </div>
    `;
  }

  const draft = state.customerDraft || {};
  const errs = state.fieldErrors || {};
  const cfg = state.paymentConfig;
  const onlineConfigured = Boolean(cfg && cfg.configured);
  const shippingFee = shippingInfo.shippingFeeINR || 0;
  const taxINR = shippingInfo.taxAmountINR || 0;
  const finalPayable = bagSummary.pricedSubtotal + shippingFee + taxINR;
  const hasOnlinePayable = finalPayable > 0;
  const busy = state.checkoutStatus === 'creating_order' || state.checkoutStatus === 'verifying' || state.checkoutStatus === 'awaiting_payment';

  const fieldError = (name) =>
    errs[name] ? `<span class="field-error" role="alert">${escapeHtml(errs[name])}</span>` : '';

  return `
    <div class="modal-body checkout-modal-body">
      <div class="modal-close-row">
        <span class="eyebrow">The Brand Town · Secure Indian Checkout</span>
        <button type="button" class="icon-btn" aria-label="Close checkout" data-action="close-overlays">
          ${Icons.close}
        </button>
      </div>

      <h3 class="modal-title" style="margin-top:0.35rem;">Checkout & Order Summary</h3>

      <div class="checkout-layout-grid">
        <form id="checkout-form" novalidate class="checkout-form-col">
          <div class="checkout-section-label">1. Customer & Delivery Address</div>

          <div class="checkout-field-row">
            <div class="field-group">
              <label class="field-label" for="co-fullName">Full Name *</label>
              <input id="co-fullName" type="text" name="fullName" required autocomplete="name" value="${escapeHtml(draft.fullName || '')}" placeholder="Full Name" class="checkout-input ${errs.fullName ? 'is-invalid' : ''}" />
              ${fieldError('fullName')}
            </div>
            <div class="field-group">
              <label class="field-label" for="co-phone">Mobile Number (10 digits) *</label>
              <input id="co-phone" type="tel" inputmode="tel" name="phone" required autocomplete="tel" value="${escapeHtml(draft.phone || '')}" placeholder="10-digit Indian mobile" class="checkout-input ${errs.phone ? 'is-invalid' : ''}" />
              ${fieldError('phone')}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="co-email">Email Address *</label>
            <input id="co-email" type="email" name="email" required autocomplete="email" value="${escapeHtml(draft.email || '')}" placeholder="you@example.com" class="checkout-input ${errs.email ? 'is-invalid' : ''}" />
            ${fieldError('email')}
          </div>

          <div class="field-group">
            <label class="field-label" for="co-address">Complete Delivery Address *</label>
            <input id="co-address" type="text" name="address" required autocomplete="street-address" value="${escapeHtml(draft.address || '')}" placeholder="Flat / House No., Building, Street, Landmark" class="checkout-input ${errs.address ? 'is-invalid' : ''}" />
            ${fieldError('address')}
          </div>

          <div class="checkout-field-row checkout-field-row--3">
            <div class="field-group">
              <label class="field-label" for="co-city">City *</label>
              <input id="co-city" type="text" name="city" required autocomplete="address-level2" value="${escapeHtml(draft.city || 'Pune')}" placeholder="City" class="checkout-input ${errs.city ? 'is-invalid' : ''}" />
              ${fieldError('city')}
            </div>
            <div class="field-group">
              <label class="field-label" for="co-state">State *</label>
              <select id="co-state" name="state" class="checkout-input ${errs.state ? 'is-invalid' : ''}">
                ${INDIAN_STATES.map(
                  (st) => `<option value="${escapeHtml(st)}" ${(draft.state || 'Maharashtra') === st ? 'selected' : ''}>${escapeHtml(st)}</option>`
                ).join('')}
              </select>
              ${fieldError('state')}
            </div>
            <div class="field-group">
              <label class="field-label" for="co-pin">PIN Code *</label>
              <input id="co-pin" type="text" inputmode="numeric" maxlength="6" name="pinCode" required autocomplete="postal-code" value="${escapeHtml(draft.pinCode || '')}" placeholder="411014" class="checkout-input ${errs.pinCode ? 'is-invalid' : ''}" />
              ${fieldError('pinCode')}
            </div>
          </div>

          <div class="checkout-section-label" style="margin-top:0.5rem;">2. Payment Method (Razorpay · UPI · Cards · Net Banking)</div>

          ${
            onlineConfigured
              ? `<div class="notice-box" style="margin:0;">
                  ${
                    cfg.testMode
                      ? '<strong>Test Mode Active:</strong> Payments run through verified Razorpay test/sandbox verification.'
                      : '<strong>Razorpay Live Checkout Ready:</strong> Supports UPI, Credit/Debit Cards, Net Banking, and Wallets. Order total and signature are verified on our server.'
                  }
                </div>`
              : `<div class="notice-box" style="margin:0;">
                  <strong>Payment Gateway Credentials Not Configured:</strong> Server environment variables (<code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code>) are required for live UPI/Card/Net Banking checkout. You can still submit a Store Reservation Request below (status remains <strong>Pending / Unpaid</strong>).
                </div>`
          }

          ${
            state.checkoutError
              ? `<div class="checkout-error-banner" role="alert">${escapeHtml(state.checkoutError)}</div>`
              : ''
          }

          <div class="checkout-actions-stack">
            ${renderCtaButton({
              label:
                state.checkoutStatus === 'creating_order'
                  ? 'Creating Secure Order...'
                  : state.checkoutStatus === 'verifying'
                  ? 'Verifying Payment Signature...'
                  : hasOnlinePayable
                  ? `Pay Now Online · ₹${finalPayable.toLocaleString('en-IN')}`
                  : 'Online Payment Requires Priced Items',
              block: true,
              attrs: `data-action="pay-razorpay"${!onlineConfigured || !hasOnlinePayable || busy ? ' disabled' : ''}`,
            })}

            ${renderCtaButton({
              type: 'submit',
              label: 'Submit Store Reservation Request (Pay Pending)',
              block: true,
              attrs: busy ? 'disabled' : '',
            })}
          </div>
        </form>

        <aside class="checkout-summary-col">
          <div class="checkout-section-label">Order Summary (${bagSummary.totalItems} ${bagSummary.totalItems === 1 ? 'Item' : 'Items'})</div>
          <div class="checkout-lines" style="margin-top:0.65rem;">
            ${bagSummary.lines
              .map(
                (l) => `
              <div class="modal-fact-row" style="align-items:center;">
                <span style="display:flex;align-items:center;gap:0.6rem;text-transform:none;letter-spacing:0;color:var(--color-text);">
                  ${
                    l.product.cleanImage
                      ? `<img src="${escapeHtml(l.product.cleanImage)}" alt="" style="width:34px;height:45px;object-fit:contain;background:#f4f4f4;flex-shrink:0;" />`
                      : ''
                  }
                  <span>
                    <strong style="font-weight:500;display:block;font-size:0.78rem;">${escapeHtml(l.product.title)}</strong>
                    <small style="color:var(--color-text-muted);">Size ${escapeHtml(l.size)} · ${escapeHtml(l.product.color || '')} · Qty ${l.quantity}</small>
                  </span>
                </span>
                <span style="font-weight:500;white-space:nowrap;">${
                  l.lineTotal ? `₹${l.lineTotal.toLocaleString('en-IN')}` : escapeHtml(l.product.priceLabel)
                }</span>
              </div>
            `
              )
              .join('')}

            <div class="modal-fact-row">
              <span>Verified Items Subtotal</span>
              <span>${bagSummary.pricedSubtotal > 0 ? `₹${bagSummary.pricedSubtotal.toLocaleString('en-IN')}` : 'Bundle / In-store'}</span>
            </div>
            <div class="modal-fact-row">
              <span>Shipping</span>
              <span>${escapeHtml(shippingInfo.label)}</span>
            </div>
            ${
              taxINR > 0
                ? `<div class="modal-fact-row">
                    <span>Tax (${shippingInfo.taxRatePercent}%)</span>
                    <span>₹${taxINR.toLocaleString('en-IN')}</span>
                  </div>`
                : ''
            }
            <div class="modal-fact-row" style="font-weight:600;font-size:0.875rem;border-bottom:none;">
              <span>Final Order Total</span>
              <span>${finalPayable > 0 ? `₹${finalPayable.toLocaleString('en-IN')}` : 'Confirmed in store'}</span>
            </div>
          </div>
          ${
            bagSummary.unpricedOrBundleCount > 0
              ? `<p style="font-size:0.72rem;color:var(--color-text-muted);margin-top:0.65rem;">
                  Note: ${bagSummary.unpricedOrBundleCount} item(s) carry bundle or in-store inquiry pricing and are confirmed with the store.
                </p>`
              : ''
          }
        </aside>
      </div>
    </div>
  `;
}
