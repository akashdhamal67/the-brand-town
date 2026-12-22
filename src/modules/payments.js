/**
 * Checkout Validation, Backend Order & Razorpay Integration Client
 * Secret keys NEVER live on the frontend; all order totals and payment signatures
 * are computed and verified authoritatively on the backend.
 */

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export function normalizeIndianPhone(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return digits;
}

export function validateCustomerForm(data) {
  const errors = {};
  const fullName = String(data.fullName || '').trim();
  const phone = normalizeIndianPhone(data.phone);
  const email = String(data.email || '').trim();
  const address = String(data.address || '').trim();
  const city = String(data.city || '').trim();
  const state = String(data.state || '').trim();
  const pinCode = String(data.pinCode || '').replace(/\s+/g, '');

  if (fullName.length < 2) {
    errors.fullName = 'Enter your full name (minimum 2 characters).';
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (address.length < 8) {
    errors.address = 'Enter your complete delivery address (house, street, landmark).';
  }
  if (city.length < 2) {
    errors.city = 'Enter your city.';
  }
  if (state.length < 2) {
    errors.state = 'Select your state.';
  }
  if (!/^[1-9]\d{5}$/.test(pinCode)) {
    errors.pinCode = 'Enter a valid 6-digit Indian PIN code.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    clean: {
      fullName,
      phone,
      email,
      address,
      city,
      state,
      pinCode,
      fulfillment: data.fulfillment || 'delivery',
    },
  };
}

let rzpLoaderPromise = null;

export function loadRazorpayScript() {
  if (typeof window.Razorpay === 'function') {
    return Promise.resolve(true);
  }
  if (rzpLoaderPromise) return rzpLoaderPromise;
  rzpLoaderPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => {
      rzpLoaderPromise = null;
      reject(new Error('Failed to load Razorpay checkout script. Check network access.'));
    };
    document.head.appendChild(s);
  });
  return rzpLoaderPromise;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function fetchPaymentConfig() {
  try {
    const { ok, data } = await apiJson('/api/payment/config');
    if (!ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchCustomerOrders(orderIds) {
  if (!Array.isArray(orderIds) || !orderIds.length) return [];
  try {
    const q = encodeURIComponent(orderIds.join(','));
    const { ok, data } = await apiJson(`/api/orders?ids=${q}`);
    return ok && Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export async function createServerPaymentOrder(payload) {
  return apiJson('/api/payment/create-order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyServerPayment(payload) {
  return apiJson('/api/payment/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createStoreReservation(payload) {
  return apiJson('/api/orders/reserve', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function formatOrderDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export async function fetchLiveProducts() {
  try {
    const { ok, data } = await apiJson('/api/products');
    return ok && Array.isArray(data.products) ? data.products : null;
  } catch {
    return null;
  }
}

export async function fetchPublicStoreSettings() {
  try {
    const { ok, data } = await apiJson('/api/store/public');
    return ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchVtonConfig() {
  try {
    const { ok, data } = await apiJson('/api/vton/config');
    return ok ? data : null;
  } catch {
    return null;
  }
}
