import { renderCtaButton } from './components/CtaButton.js';
import { escapeHtml } from './utils/html.js';

const adminState = {
  auth: { configured: true, authenticated: false, username: null, loading: true },
  tab: 'overview', // 'overview' | 'products' | 'orders' | 'inventory' | 'customers' | 'settings'
  overview: null,
  products: [],
  orders: [],
  customers: [],
  settings: null,
  paymentConfig: null,
  productQuery: '',
  orderQuery: '',
  orderStatusFilter: 'all',
  editingProduct: null, // null | product object | { __isNew: true }
  deleteConfirmId: null,
  selectedOrder: null,
  selectedCustomerKey: null,
  bannerMsg: null,
  bannerErr: null,
  busy: false,
};

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function setBanner(msg = null, err = null) {
  adminState.bannerMsg = msg;
  adminState.bannerErr = err;
}

async function loadTabData() {
  const { auth, tab } = adminState;
  if (!auth.authenticated) return;
  if (tab === 'overview') {
    const r = await api('/api/admin/overview');
    if (r.ok) adminState.overview = r.data;
  } else if (tab === 'products' || tab === 'inventory') {
    const r = await api('/api/admin/products');
    if (r.ok) adminState.products = r.data.products || [];
  } else if (tab === 'orders') {
    const q = encodeURIComponent(adminState.orderQuery || '');
    const st = encodeURIComponent(adminState.orderStatusFilter || 'all');
    const r = await api(`/api/admin/orders?q=${q}&status=${st}`);
    if (r.ok) adminState.orders = r.data.orders || [];
  } else if (tab === 'customers') {
    const r = await api('/api/admin/customers');
    if (r.ok) adminState.customers = r.data.customers || [];
  } else if (tab === 'settings') {
    const r = await api('/api/admin/settings');
    if (r.ok) {
      adminState.settings = r.data.settings;
      adminState.paymentConfig = r.data.paymentConfig;
    }
  }
  render();
}

async function initAdmin() {
  const st = await api('/api/admin/auth/status');
  adminState.auth = { ...st.data, loading: false };
  render();
  if (adminState.auth.authenticated) {
    await loadTabData();
  }
}

function fmtINR(n) {
  return typeof n === 'number' ? `₹${n.toLocaleString('en-IN')}` : '—';
}

function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function renderAuthView() {
  const { configured } = adminState.auth;
  return `
    <main class="admin-auth-shell">
      <section class="admin-auth-card" aria-label="Administrator Login">
        <div class="admin-auth-head">
          <div class="admin-logo-circle">
            <img src="./assets/images/brand-logo-red-nav.png" alt="The Brand Town Logo" />
          </div>
          <div>
            <span class="eyebrow">Administrator Portal</span>
            <h1 style="font-family:var(--font-display);font-size:1.75rem;font-weight:500;">THE BRAND TOWN</h1>
          </div>
        </div>

        ${adminState.bannerErr ? `<div class="admin-alert admin-alert--error" role="alert">${escapeHtml(adminState.bannerErr)}</div>` : ''}

        ${
          !configured
            ? `<div class="admin-alert">
                <strong>Admin Authentication Not Configured:</strong> Configure <code>TBT_ADMIN_USERNAME</code> and <code>TBT_ADMIN_PASSWORD_HASH</code> in your server environment / <code>.env</code> file before signing in (generate hash via <code>python3 api/hash_password.py</code>).
              </div>
              ${renderCtaButton({ tag: 'a', href: './index.html', label: 'Return to Storefront', block: true })}`
            : `<form id="admin-login-form" style="display:flex;flex-direction:column;gap:0.9rem;">
                <div>
                  <label class="eyebrow" for="adm-user" style="display:block;margin-bottom:0.35rem;">Admin Username</label>
                  <input id="adm-user" type="text" name="username" required autocomplete="username" value="admin" class="admin-input" />
                </div>
                <div>
                  <label class="eyebrow" for="adm-pass" style="display:block;margin-bottom:0.35rem;">Password</label>
                  <input id="adm-pass" type="password" name="password" required autocomplete="current-password" class="admin-input" />
                </div>
                <div style="margin-top:0.35rem;">
                  ${renderCtaButton({
                    type: 'submit',
                    label: adminState.busy ? 'Signing In...' : 'Sign In to Dashboard',
                    block: true,
                    attrs: adminState.busy ? 'disabled' : '',
                  })}
                </div>
                ${renderCtaButton({ tag: 'a', href: './index.html', label: 'Back to Storefront', block: true })}
              </form>`
        }
      </section>
    </main>
  `;
}

function renderOverviewTab() {
  const ov = adminState.overview;
  if (!ov) return `<div class="admin-panel">Loading real backend overview...</div>`;

  return `
    <div class="admin-kpi-grid">
      <div class="admin-kpi"><span class="eyebrow">Total Products</span><strong class="admin-kpi__val">${ov.totalProducts}</strong><small style="color:var(--color-text-muted);">${ov.activeProducts} active</small></div>
      <div class="admin-kpi"><span class="eyebrow">Total Orders</span><strong class="admin-kpi__val">${ov.totalOrders}</strong></div>
      <div class="admin-kpi"><span class="eyebrow">Pending Orders</span><strong class="admin-kpi__val">${ov.pendingOrders}</strong></div>
      <div class="admin-kpi"><span class="eyebrow">Completed Orders</span><strong class="admin-kpi__val">${ov.completedOrders}</strong></div>
      <div class="admin-kpi"><span class="eyebrow">Verified Paid Revenue</span><strong class="admin-kpi__val">${fmtINR(ov.verifiedPaidRevenueINR)}</strong></div>
      <div class="admin-kpi"><span class="eyebrow">Low / Out Stock</span><strong class="admin-kpi__val">${ov.lowStockCount}</strong><small style="color:var(--color-text-muted);">${ov.outOfStockCount} out of stock</small></div>
    </div>

    <div class="admin-panel">
      <div class="admin-panel__head">
        <div>
          <span class="eyebrow">Stock Monitoring</span>
          <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;">Low & Out-of-Stock Products</h2>
        </div>
        ${renderCtaButton({ label: 'Manage Inventory', size: 'sm', attrs: 'data-admin-tab="inventory"' })}
      </div>
      ${
        ov.lowStockProducts.length
          ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>ID</th><th>Total</th><th>Status</th><th>S / M / L / XL</th></tr></thead><tbody>
            ${ov.lowStockProducts
              .map(
                (p) => `<tr>
                <td><strong>${escapeHtml(p.title)}</strong></td>
                <td><code>${escapeHtml(p.id)}</code></td>
                <td>${p.totalStock}</td>
                <td><span class="admin-badge ${p.stockStatus === 'out_of_stock' ? 'admin-badge--bad' : 'admin-badge--warn'}">${escapeHtml(p.stockStatus)}</span></td>
                <td>${p.stockBySize.S || 0} / ${p.stockBySize.M || 0} / ${p.stockBySize.L || 0} / ${p.stockBySize.XL || 0}</td>
              </tr>`
              )
              .join('')}
          </tbody></table></div>`
          : `<p style="font-size:0.875rem;color:var(--color-text-muted);">All active products are currently stocked above their low-stock threshold.</p>`
      }
    </div>

    <div class="admin-panel">
      <div class="admin-panel__head">
        <h2 style="font-family:var(--font-display);font-size:1.45rem;font-weight:400;">Service Readiness</h2>
        ${renderCtaButton({ tag: 'a', href: '/api/admin/backup', label: 'Download JSON Backup', size: 'sm' })}
      </div>
      <div class="admin-form-grid">
        <div class="admin-alert" style="margin:0;">
          <strong>Razorpay Payment Provider:</strong> ${
            ov.paymentConfig.configured ? (ov.paymentConfig.testMode ? 'Configured (Test Mode)' : 'Configured (Live Keys Present)') : 'Needs Configuration (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET)'
          }
        </div>
        <div class="admin-alert" style="margin:0;">
          <strong>Transactional Email (SMTP):</strong> ${
            ov.emailStatus.configured ? `Configured (${escapeHtml(ov.emailStatus.host)})` : 'Needs Configuration (SMTP_HOST, SMTP_USER, SMTP_PASS)'
          }
        </div>
      </div>
    </div>
  `;
}

function renderProductsTab() {
  const q = adminState.productQuery.trim().toLowerCase();
  const list = q
    ? adminState.products.filter(
        (p) => p.title.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.department.toLowerCase().includes(q)
      )
    : adminState.products;

  return `
    <div class="admin-panel">
      <div class="admin-panel__head">
        <div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
          <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;">Product Catalogue (${list.length})</h2>
          <input type="search" id="adm-prod-search" class="admin-input" style="width:240px;" placeholder="Filter by title, ID, category..." value="${escapeHtml(adminState.productQuery)}" />
        </div>
        ${renderCtaButton({ label: '+ Add Product', size: 'sm', attrs: 'data-action="new-product"' })}
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead><tr><th>Photo</th><th>Title & ID</th><th>Category</th><th>Price / Sale</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${list
              .map(
                (p) => `<tr>
                <td>${p.cleanImage ? `<img src="${escapeHtml(p.cleanImage)}" class="admin-thumb" alt="" />` : '<span class="admin-badge">None</span>'}</td>
                <td><strong>${escapeHtml(p.title)}</strong><br /><code style="font-size:0.7rem;opacity:0.7;">${escapeHtml(p.id)}</code></td>
                <td>${escapeHtml(p.department)}</td>
                <td>${escapeHtml(p.priceLabel)}${p.salePriceINR ? `<br /><small>Sale: ₹${p.salePriceINR}</small>` : ''}</td>
                <td>${p.totalStock} (${escapeHtml(p.stockStatus)})</td>
                <td><span class="admin-badge ${p.active ? 'admin-badge--ok' : 'admin-badge--bad'}">${p.active ? 'Active' : 'Unavailable'}</span></td>
                <td style="white-space:nowrap;">
                  <div style="display:inline-flex;gap:0.35rem;align-items:center;">
                    ${renderCtaButton({ label: 'Edit', size: 'xs', attrs: `data-action="edit-product" data-id="${escapeHtml(p.id)}"` })}
                    ${renderCtaButton({ label: 'Delete', size: 'xs', attrs: `data-action="confirm-delete-product" data-id="${escapeHtml(p.id)}"` })}
                  </div>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderInventoryTab() {
  return `
    <div class="admin-panel">
      <div class="admin-panel__head">
        <div>
          <span class="eyebrow">Size-Wise Inventory</span>
          <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;">Stock Control (${adminState.products.length})</h2>
        </div>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead><tr><th>Product</th><th>S</th><th>M</th><th>L</th><th>XL</th><th>Status</th><th>Active</th><th>Save</th></tr></thead>
          <tbody>
            ${adminState.products
              .map(
                (p) => `<tr data-inv-row="${escapeHtml(p.id)}">
                <td><strong>${escapeHtml(p.title)}</strong><br /><small>${escapeHtml(p.department)}</small></td>
                <td><input type="number" min="0" class="admin-stock-input" data-sz="S" value="${p.stockBySize.S ?? 0}" /></td>
                <td><input type="number" min="0" class="admin-stock-input" data-sz="M" value="${p.stockBySize.M ?? 0}" /></td>
                <td><input type="number" min="0" class="admin-stock-input" data-sz="L" value="${p.stockBySize.L ?? 0}" /></td>
                <td><input type="number" min="0" class="admin-stock-input" data-sz="XL" value="${p.stockBySize.XL ?? 0}" /></td>
                <td><span class="admin-badge ${p.stockStatus === 'out_of_stock' ? 'admin-badge--bad' : p.stockStatus === 'low_stock' ? 'admin-badge--warn' : 'admin-badge--ok'}">${escapeHtml(p.stockStatus)}</span></td>
                <td><input type="checkbox" data-active-chk ${p.active ? 'checked' : ''} aria-label="Product active" /></td>
                <td>${renderCtaButton({ label: 'Save', size: 'xs', attrs: `data-action="save-inventory" data-id="${escapeHtml(p.id)}"` })}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderOrdersTab() {
  return `
    <div class="admin-panel">
      <div class="admin-panel__head">
        <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;">Orders (${adminState.orders.length})</h2>
        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
          <input type="search" id="adm-order-search" class="admin-input" style="width:220px;" placeholder="Search ID, name, mobile..." value="${escapeHtml(adminState.orderQuery)}" />
          <select id="adm-order-filter" class="admin-select" style="width:190px;">
            <option value="all" ${adminState.orderStatusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
            <option value="awaiting_store_confirmation" ${adminState.orderStatusFilter === 'awaiting_store_confirmation' ? 'selected' : ''}>Awaiting Confirmation</option>
            <option value="pending_payment" ${adminState.orderStatusFilter === 'pending_payment' ? 'selected' : ''}>Pending Payment</option>
            <option value="confirmed" ${adminState.orderStatusFilter === 'confirmed' ? 'selected' : ''}>Confirmed</option>
            <option value="packed" ${adminState.orderStatusFilter === 'packed' ? 'selected' : ''}>Packed</option>
            <option value="shipped" ${adminState.orderStatusFilter === 'shipped' ? 'selected' : ''}>Shipped</option>
            <option value="delivered" ${adminState.orderStatusFilter === 'delivered' ? 'selected' : ''}>Delivered</option>
            <option value="cancelled" ${adminState.orderStatusFilter === 'cancelled' ? 'selected' : ''}>Cancelled</option>
            <option value="paid" ${adminState.orderStatusFilter === 'paid' ? 'selected' : ''}>Paid Only</option>
            <option value="unpaid" ${adminState.orderStatusFilter === 'unpaid' ? 'selected' : ''}>Unpaid Only</option>
          </select>
        </div>
      </div>

      ${
        adminState.orders.length
          ? `<div class="admin-table-wrap"><table class="admin-table">
              <thead><tr><th>Order ID</th><th>Date</th><th>Customer</th><th>Total</th><th>Payment</th><th>Order Status</th><th>Manage</th></tr></thead>
              <tbody>
                ${adminState.orders
                  .map(
                    (o) => `<tr>
                    <td><strong>${escapeHtml(o.orderId)}</strong></td>
                    <td>${escapeHtml(fmtDate(o.createdAt))}</td>
                    <td>${escapeHtml(o.customer.fullName)}<br /><small>${escapeHtml(o.customer.phone)}</small></td>
                    <td><strong>${fmtINR(o.totals?.finalTotalINR || 0)}</strong></td>
                    <td><span class="admin-badge ${o.paymentStatus === 'paid' ? 'admin-badge--ok' : o.paymentStatus === 'unpaid' ? 'admin-badge--bad' : 'admin-badge--warn'}">${escapeHtml(o.paymentStatus)}</span></td>
                    <td>${escapeHtml(o.orderStatus)}</td>
                    <td>${renderCtaButton({ label: 'Manage', size: 'xs', attrs: `data-action="inspect-order" data-id="${escapeHtml(o.orderId)}"` })}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
          : `<p style="font-size:0.875rem;color:var(--color-text-muted);">No matching orders recorded yet.</p>`
      }
    </div>
  `;
}

function renderCustomersTab() {
  return `
    <div class="admin-panel">
      <div class="admin-panel__head">
        <div>
          <span class="eyebrow">Protected Customer Records</span>
          <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;">Customers (${adminState.customers.length})</h2>
        </div>
      </div>
      ${
        adminState.customers.length
          ? `<div class="admin-table-wrap"><table class="admin-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th>Location</th><th>Orders</th><th>Verified Spend</th><th>History</th></tr></thead>
              <tbody>
                ${adminState.customers
                  .map(
                    (c) => `<tr>
                    <td><strong>${escapeHtml(c.fullName)}</strong></td>
                    <td>${escapeHtml(c.phone)}</td>
                    <td>${escapeHtml(c.email)}</td>
                    <td>${escapeHtml(c.city)}, ${escapeHtml(c.state)} — ${escapeHtml(c.pinCode)}</td>
                    <td>${c.orderCount}</td>
                    <td>${fmtINR(c.verifiedSpendINR)}</td>
                    <td>${c.orders.map((o) => `<div><code>${escapeHtml(o.orderId)}</code> · ${escapeHtml(o.orderStatus)} (${fmtINR(o.totalINR)})</div>`).join('')}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
          : `<p style="font-size:0.875rem;color:var(--color-text-muted);">Customer directory populates automatically when customer orders are created.</p>`
      }
    </div>
  `;
}

function renderSettingsTab() {
  const s = adminState.settings;
  if (!s) return `<div class="admin-panel">Loading store settings...</div>`;
  return `
    <div class="admin-panel">
      <h2 style="font-family:var(--font-display);font-size:1.5rem;font-weight:400;margin-bottom:1rem;">Store Settings & Configuration</h2>
      <form id="admin-settings-form" style="display:flex;flex-direction:column;gap:1rem;">
        <div class="admin-form-grid">
          <div><label class="eyebrow">Store Name</label><input type="text" name="shortName" value="${escapeHtml(s.shortName)}" class="admin-input" /></div>
          <div><label class="eyebrow">Contact Phone</label><input type="text" name="phoneDisplay" value="${escapeHtml(s.phoneDisplay)}" class="admin-input" /></div>
        </div>
        <div class="admin-form-grid">
          <div><label class="eyebrow">Store Address</label><input type="text" name="address" value="${escapeHtml(s.address)}" class="admin-input" /></div>
          <div><label class="eyebrow">Instagram URL</label><input type="url" name="instagramUrl" value="${escapeHtml(s.instagramUrl)}" class="admin-input" /></div>
        </div>
        <div class="admin-form-grid admin-form-grid--3">
          <div><label class="eyebrow">Shipping Fee (INR)</label><input type="number" min="0" name="shippingFeeINR" value="${s.shippingFeeINR || 0}" class="admin-input" /></div>
          <div><label class="eyebrow">Free Shipping Above (INR, 0 = off)</label><input type="number" min="0" name="freeShippingAboveINR" value="${s.freeShippingAboveINR || 0}" class="admin-input" /></div>
          <div><label class="eyebrow">Tax Rate (%)</label><input type="number" min="0" max="28" step="0.1" name="taxRatePercent" value="${s.taxRatePercent || 0}" class="admin-input" /></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:1.5rem;align-items:center;">
          <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.85rem;">
            <input type="checkbox" name="shippingConfigured" ${s.shippingConfigured ? 'checked' : ''} /> Enable Configured Shipping Fee
          </label>
          <label style="display:flex;align-items:center;gap:0.45rem;font-size:0.85rem;">
            <input type="checkbox" name="storeAvailable" ${s.storeAvailable ? 'checked' : ''} /> Store Checkout Available
          </label>
        </div>
        <div style="display:flex;gap:0.75rem;flex-wrap:wrap;">
          ${renderCtaButton({ type: 'submit', label: 'Save Store Settings', size: 'sm' })}
          ${renderCtaButton({ tag: 'a', href: '/api/admin/backup', label: 'Export Full Backup (.json)', size: 'sm' })}
        </div>
      </form>
    </div>
  `;
}

function renderAdminModals() {
  const parts = [];
  if (adminState.editingProduct) {
    const p = adminState.editingProduct;
    const isNew = Boolean(p.__isNew);
    const sz = p.stockBySize || { S: 5, M: 5, L: 5, XL: 5 };
    parts.push(`
      <div class="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Product">
        <div class="admin-modal">
          <div class="admin-panel__head">
            <h3 style="font-family:var(--font-display);font-size:1.55rem;">${isNew ? 'Add New Product' : `Edit ${escapeHtml(p.title)}`}</h3>
            ${renderCtaButton({ label: 'Close', size: 'sm', attrs: 'data-action="close-admin-modal"' })}
          </div>
          <form id="admin-product-form" data-is-new="${isNew ? '1' : '0'}" style="display:flex;flex-direction:column;gap:0.85rem;">
            <div class="admin-form-grid">
              <div><label class="eyebrow">Product ID *</label><input type="text" name="id" required value="${escapeHtml(p.id || '')}" ${isNew ? '' : 'readonly'} class="admin-input" placeholder="e.g. bt-black-cargo-jacket" /></div>
              <div><label class="eyebrow">Title *</label><input type="text" name="title" required value="${escapeHtml(p.title || '')}" class="admin-input" /></div>
            </div>
            <div class="admin-form-grid admin-form-grid--3">
              <div><label class="eyebrow">Category Slug</label><input type="text" name="category" value="${escapeHtml(p.category || 'leather-jackets')}" class="admin-input" /></div>
              <div><label class="eyebrow">Department Label</label><input type="text" name="department" value="${escapeHtml(p.department || 'Outerwear')}" class="admin-input" /></div>
              <div><label class="eyebrow">Colour</label><input type="text" name="color" value="${escapeHtml(p.color || 'Black')}" class="admin-input" /></div>
            </div>
            <div class="admin-form-grid admin-form-grid--3">
              <div><label class="eyebrow">Unit Price (INR)</label><input type="number" min="0" name="unitPrice" value="${p.unitPrice ?? ''}" class="admin-input" /></div>
              <div><label class="eyebrow">Sale Price (INR, optional)</label><input type="number" min="0" name="salePriceINR" value="${p.salePriceINR ?? ''}" class="admin-input" /></div>
              <div><label class="eyebrow">Display Price Label *</label><input type="text" name="priceLabel" required value="${escapeHtml(p.priceLabel || '')}" class="admin-input" placeholder="From ₹900" /></div>
            </div>
            <div><label class="eyebrow">Description</label><textarea name="description" rows="2" class="admin-textarea">${escapeHtml(p.description || '')}</textarea></div>
            <div class="admin-form-grid">
              <div><label class="eyebrow">Image Path</label><input type="text" id="adm-img-path" name="cleanImage" value="${escapeHtml(p.cleanImage || '')}" class="admin-input" placeholder="./assets/images/clean/..." /></div>
              <div><label class="eyebrow">Upload Photo (JPG/PNG/WebP ≤ 5MB)</label><input type="file" id="adm-img-file" accept="image/jpeg,image/png,image/webp" class="admin-input" /></div>
            </div>
            <div class="admin-form-grid admin-form-grid--3">
              <div><label class="eyebrow">Sizes (comma)</label><input type="text" name="sizes" value="${escapeHtml((p.sizes || ['S', 'M', 'L', 'XL']).join(','))}" class="admin-input" /></div>
              <div><label class="eyebrow">Stock S / M / L / XL</label><div style="display:flex;gap:0.35rem;"><input type="number" min="0" name="stockS" value="${sz.S ?? 5}" class="admin-stock-input" /><input type="number" min="0" name="stockM" value="${sz.M ?? 5}" class="admin-stock-input" /><input type="number" min="0" name="stockL" value="${sz.L ?? 5}" class="admin-stock-input" /><input type="number" min="0" name="stockXL" value="${sz.XL ?? 5}" class="admin-stock-input" /></div></div>
              <div style="display:flex;align-items:center;gap:0.75rem;padding-top:1.1rem;">
                <label style="font-size:0.8rem;"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''} /> Active</label>
                <label style="font-size:0.8rem;"><input type="checkbox" name="isNewArrival" ${p.isNewArrival ? 'checked' : ''} /> New Arrival</label>
              </div>
            </div>
            <div style="display:flex;gap:0.65rem;margin-top:0.5rem;">
              ${renderCtaButton({ type: 'submit', label: 'Save Product', size: 'sm' })}
              ${renderCtaButton({ label: 'Cancel', size: 'sm', attrs: 'data-action="close-admin-modal"' })}
            </div>
          </form>
        </div>
      </div>
    `);
  }

  if (adminState.deleteConfirmId) {
    parts.push(`
      <div class="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Product Deletion">
        <div class="admin-modal" style="width:min(440px,100%);">
          <h3 style="font-family:var(--font-display);font-size:1.45rem;">Confirm Delete Product</h3>
          <p style="font-size:0.875rem;color:var(--color-text-muted);margin-top:0.65rem;">Remove <code>${escapeHtml(adminState.deleteConfirmId)}</code> from the active database catalogue?</p>
          <div style="display:flex;gap:0.65rem;margin-top:1.25rem;">
            ${renderCtaButton({ label: 'Confirm Delete', size: 'sm', attrs: `data-action="execute-delete-product" data-id="${escapeHtml(adminState.deleteConfirmId)}"` })}
            ${renderCtaButton({ label: 'Cancel', size: 'sm', attrs: 'data-action="close-admin-modal"' })}
          </div>
        </div>
      </div>
    `);
  }

  if (adminState.selectedOrder) {
    const o = adminState.selectedOrder;
    parts.push(`
      <div class="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Order Details">
        <div class="admin-modal">
          <div class="admin-panel__head">
            <div>
              <span class="eyebrow">Order ${escapeHtml(o.orderId)}</span>
              <h3 style="font-family:var(--font-display);font-size:1.5rem;">${escapeHtml(o.customer.fullName)} · ${fmtINR(o.totals?.finalTotalINR || 0)}</h3>
            </div>
            ${renderCtaButton({ label: 'Close', size: 'sm', attrs: 'data-action="close-admin-modal"' })}
          </div>
          <p style="font-size:0.8125rem;line-height:1.6;">
            <strong>Contact:</strong> ${escapeHtml(o.customer.phone)} · ${escapeHtml(o.customer.email)}<br />
            <strong>Address:</strong> ${escapeHtml(o.customer.address)}, ${escapeHtml(o.customer.city)}, ${escapeHtml(o.customer.state)} - ${escapeHtml(o.customer.pinCode)}<br />
            <strong>Payment:</strong> ${escapeHtml(o.paymentStatus)} (${escapeHtml(o.paymentMethod)})${o.razorpayPaymentId ? ` · Txn: <code>${escapeHtml(o.razorpayPaymentId)}</code>` : ' · No verified payment transaction ID'}
          </p>
          <form id="admin-order-update-form" data-order-id="${escapeHtml(o.orderId)}" style="margin-top:1rem;display:flex;flex-direction:column;gap:0.75rem;">
            <div class="admin-form-grid admin-form-grid--3">
              <div>
                <label class="eyebrow">Order Status</label>
                <select name="orderStatus" class="admin-select">
                  ${['awaiting_store_confirmation', 'pending_payment', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled']
                    .map((st) => `<option value="${st}" ${o.orderStatus === st ? 'selected' : ''}>${st}</option>`)
                    .join('')}
                </select>
              </div>
              <div><label class="eyebrow">Courier</label><input type="text" name="trackingCarrier" value="${escapeHtml(o.trackingCarrier || '')}" class="admin-input" placeholder="e.g. Delhivery / BlueDart" /></div>
              <div><label class="eyebrow">Tracking ID</label><input type="text" name="trackingId" value="${escapeHtml(o.trackingId || '')}" class="admin-input" placeholder="AWB / Tracking ID" /></div>
            </div>
            <div style="align-self:flex-start;">${renderCtaButton({ type: 'submit', label: 'Update Order & Tracking', size: 'sm' })}</div>
          </form>

          <div style="margin-top:1.25rem;border-top:1px solid var(--color-border);padding-top:1rem;">
            <span class="eyebrow">Notification Dispatch Log</span>
            ${
              o.notifications && o.notifications.length
                ? o.notifications
                    .map(
                      (n) => `<div style="font-size:0.75rem;padding:0.4rem 0;border-bottom:1px solid var(--color-border);">
                      <strong>${escapeHtml(n.eventType)}</strong> → ${escapeHtml(n.recipient)} · <span class="admin-badge">${escapeHtml(n.status)}</span> (${escapeHtml(n.detail)})
                    </div>`
                    )
                    .join('')
                : '<p style="font-size:0.75rem;color:var(--color-text-muted);margin-top:0.35rem;">No notifications logged yet.</p>'
            }
          </div>
        </div>
      </div>
    `);
  }

  return parts.join('');
}

function render() {
  const root = document.getElementById('admin-root');
  if (!root) return;

  if (adminState.auth.loading) {
    root.innerHTML = '<main class="admin-auth-shell"><p>Checking administrator session...</p></main>';
    return;
  }

  if (!adminState.auth.authenticated) {
    root.innerHTML = renderAuthView();
    return;
  }

  const tabs = [
    ['overview', 'Overview'],
    ['products', 'Products'],
    ['orders', 'Orders'],
    ['inventory', 'Inventory'],
    ['customers', 'Customers'],
    ['settings', 'Store Settings'],
  ];

  let bodyHtml = '';
  if (adminState.tab === 'overview') bodyHtml = renderOverviewTab();
  else if (adminState.tab === 'products') bodyHtml = renderProductsTab();
  else if (adminState.tab === 'orders') bodyHtml = renderOrdersTab();
  else if (adminState.tab === 'inventory') bodyHtml = renderInventoryTab();
  else if (adminState.tab === 'customers') bodyHtml = renderCustomersTab();
  else if (adminState.tab === 'settings') bodyHtml = renderSettingsTab();

  root.innerHTML = `
    <div class="admin-shell">
      <header class="admin-topbar">
        <div class="container">
          <div class="admin-topbar__inner">
            <div style="display:flex;align-items:center;gap:0.75rem;">
              <div class="admin-logo-circle" style="width:42px;height:42px;">
                <img src="./assets/images/brand-logo-red-nav.png" alt="Logo" />
              </div>
              <div>
                <span class="eyebrow">Signed in as ${escapeHtml(adminState.auth.username || 'admin')}</span>
                <div style="font-family:var(--font-display);font-size:1.25rem;line-height:1;">THE BRAND TOWN · Admin Dashboard</div>
              </div>
            </div>
            <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
              ${renderCtaButton({ tag: 'a', href: './index.html', label: 'View Storefront', size: 'sm' })}
              ${renderCtaButton({ label: 'Sign Out', size: 'sm', attrs: 'data-action="admin-logout"' })}
            </div>
          </div>
          <nav class="admin-tabs" aria-label="Admin sections">
            ${tabs
              .map(
                ([id, lbl]) => `<button type="button" class="admin-tab ${adminState.tab === id ? 'is-active' : ''}" data-admin-tab="${id}">${lbl}</button>`
              )
              .join('')}
          </nav>
        </div>
      </header>

      <main class="container admin-main">
        ${adminState.bannerMsg ? `<div class="admin-alert">${escapeHtml(adminState.bannerMsg)}</div>` : ''}
        ${adminState.bannerErr ? `<div class="admin-alert admin-alert--error" role="alert">${escapeHtml(adminState.bannerErr)}</div>` : ''}
        ${bodyHtml}
      </main>
    </div>
    ${renderAdminModals()}
  `;
}

document.addEventListener('submit', async (e) => {
  if (e.target.id === 'admin-login-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    adminState.busy = true;
    setBanner(null, null);
    render();
    const res = await api('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: String(fd.get('username') || ''),
        password: String(fd.get('password') || ''),
      }),
    });
    adminState.busy = false;
    if (!res.ok) {
      setBanner(null, res.data.error || 'Authentication failed.');
      render();
      return;
    }
    adminState.auth = { ...adminState.auth, authenticated: true, username: res.data.username };
    await loadTabData();
  } else if (e.target.id === 'admin-product-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const isNew = e.target.getAttribute('data-is-new') === '1';
    const pid = String(fd.get('id') || '').trim();
    const body = {
      id: pid,
      title: String(fd.get('title') || '').trim(),
      category: String(fd.get('category') || '').trim(),
      department: String(fd.get('department') || '').trim(),
      color: String(fd.get('color') || '').trim(),
      unitPrice: String(fd.get('unitPrice') || '').trim() || null,
      salePriceINR: String(fd.get('salePriceINR') || '').trim() || null,
      priceLabel: String(fd.get('priceLabel') || '').trim(),
      description: String(fd.get('description') || '').trim(),
      cleanImage: String(fd.get('cleanImage') || '').trim() || null,
      sizes: String(fd.get('sizes') || 'S,M,L,XL').split(',').map((s) => s.trim()).filter(Boolean),
      stockBySize: {
        S: Number(fd.get('stockS') || 0),
        M: Number(fd.get('stockM') || 0),
        L: Number(fd.get('stockL') || 0),
        XL: Number(fd.get('stockXL') || 0),
      },
      active: fd.get('active') === 'on',
      isNewArrival: fd.get('isNewArrival') === 'on',
    };
    const res = await api(isNew ? '/api/admin/products' : `/api/admin/products/${encodeURIComponent(pid)}`, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      setBanner(null, res.data.error || 'Could not save product.');
      render();
      return;
    }
    adminState.editingProduct = null;
    setBanner(`Saved product: ${res.data.product.title}`, null);
    await loadTabData();
  } else if (e.target.id === 'admin-order-update-form') {
    e.preventDefault();
    const oid = e.target.getAttribute('data-order-id');
    const fd = new FormData(e.target);
    const res = await api(`/api/admin/orders/${encodeURIComponent(oid)}`, {
      method: 'PUT',
      body: JSON.stringify({
        orderStatus: String(fd.get('orderStatus') || ''),
        trackingCarrier: String(fd.get('trackingCarrier') || ''),
        trackingId: String(fd.get('trackingId') || ''),
      }),
    });
    if (!res.ok) {
      setBanner(null, res.data.error || 'Could not update order.');
      render();
      return;
    }
    adminState.selectedOrder = res.data.order;
    setBanner(`Updated order ${oid}.`, null);
    await loadTabData();
  } else if (e.target.id === 'admin-settings-form') {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        shortName: String(fd.get('shortName') || ''),
        phoneDisplay: String(fd.get('phoneDisplay') || ''),
        address: String(fd.get('address') || ''),
        instagramUrl: String(fd.get('instagramUrl') || ''),
        shippingFeeINR: Number(fd.get('shippingFeeINR') || 0),
        freeShippingAboveINR: Number(fd.get('freeShippingAboveINR') || 0),
        taxRatePercent: Number(fd.get('taxRatePercent') || 0),
        shippingConfigured: fd.get('shippingConfigured') === 'on',
        storeAvailable: fd.get('storeAvailable') === 'on',
      }),
    });
    if (!res.ok) {
      setBanner(null, res.data.error || 'Failed to update settings.');
      render();
      return;
    }
    setBanner('Store settings updated cleanly.', null);
    await loadTabData();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'adm-img-file' && e.target.files?.[0]) {
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await api('/api/admin/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl: reader.result }),
      });
      if (res.ok && res.data.url) {
        const inp = document.getElementById('adm-img-path');
        if (inp) inp.value = res.data.url;
        setBanner(`Uploaded ${file.name} (${res.data.url})`, null);
        render();
      } else {
        setBanner(null, res.data.error || 'Image upload rejected.');
        render();
      }
    };
    reader.readAsDataURL(file);
  } else if (e.target.id === 'adm-order-filter') {
    adminState.orderStatusFilter = e.target.value;
    await loadTabData();
  }
});

document.addEventListener('input', async (e) => {
  if (e.target.id === 'adm-prod-search') {
    adminState.productQuery = e.target.value;
    render();
    const el = document.getElementById('adm-prod-search');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  } else if (e.target.id === 'adm-order-search') {
    adminState.orderQuery = e.target.value;
    await loadTabData();
    const el = document.getElementById('adm-order-search');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
});

document.addEventListener('click', async (e) => {
  const tabBtn = e.target.closest('[data-admin-tab]');
  if (tabBtn) {
    adminState.tab = tabBtn.getAttribute('data-admin-tab');
    setBanner(null, null);
    await loadTabData();
    return;
  }

  const actEl = e.target.closest('[data-action]');
  if (!actEl) return;
  const action = actEl.getAttribute('data-action');
  const id = actEl.getAttribute('data-id');

  if (action === 'admin-logout') {
    await api('/api/admin/auth/logout', { method: 'POST', body: '{}' });
    adminState.auth.authenticated = false;
    setBanner(null, null);
    render();
  } else if (action === 'new-product') {
    adminState.editingProduct = { __isNew: true, sizes: ['S', 'M', 'L', 'XL'], stockBySize: { S: 5, M: 5, L: 5, XL: 5 }, active: true };
    render();
  } else if (action === 'edit-product' && id) {
    adminState.editingProduct = adminState.products.find((p) => p.id === id) || null;
    render();
  } else if (action === 'confirm-delete-product' && id) {
    adminState.deleteConfirmId = id;
    render();
  } else if (action === 'execute-delete-product' && id) {
    const res = await api(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
    adminState.deleteConfirmId = null;
    if (!res.ok) setBanner(null, res.data.error || 'Could not delete product.');
    else setBanner(`Deleted product ${id}.`, null);
    await loadTabData();
  } else if (action === 'save-inventory' && id) {
    const row = document.querySelector(`[data-inv-row="${CSS.escape(id)}"]`);
    if (!row) return;
    const stockBySize = {};
    row.querySelectorAll('[data-sz]').forEach((inp) => {
      stockBySize[inp.getAttribute('data-sz')] = Number(inp.value || 0);
    });
    const active = row.querySelector('[data-active-chk]')?.checked;
    const res = await api(`/api/admin/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ stockBySize, active }),
    });
    if (!res.ok) setBanner(null, res.data.error || 'Inventory update failed.');
    else setBanner(`Saved inventory for ${res.data.product.title}.`, null);
    await loadTabData();
  } else if (action === 'inspect-order' && id) {
    adminState.selectedOrder = adminState.orders.find((o) => o.orderId === id) || null;
    render();
  } else if (action === 'close-admin-modal') {
    adminState.editingProduct = null;
    adminState.deleteConfirmId = null;
    adminState.selectedOrder = null;
    render();
  }
});

document.addEventListener('DOMContentLoaded', initAdmin);
