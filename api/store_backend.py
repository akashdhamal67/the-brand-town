"""
Authoritative E-Commerce Backend for THE BRAND TOWN, Pune.
Provides: SQLite persistence, role-based Admin authentication (HttpOnly signed cookies),
Product & Size-wise Inventory CRUD, Safe Image Upload Validation, Razorpay Payment Order &
HMAC-SHA256 Signature Verification, Store Settings, Tax/Shipping/Sale Pricing, Customer Order History,
and Transactional Email Notification Logs.
Uses Python standard library only.
"""
from __future__ import annotations
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from email_service import get_email_config_status, send_order_notification

BASE_DIR = Path(__file__).resolve().parent.parent
SEED_PATH = Path(__file__).resolve().parent / "catalog_seed.json"
LEGACY_PRICES_PATH = Path(__file__).resolve().parent / "catalog_prices.json"
DEFAULT_SQLITE_PATH = BASE_DIR / ".tbt_store.db"
UPLOAD_DIR = BASE_DIR / "assets" / "images" / "uploads"

_LOCK = threading.Lock()
_PROCESS_EPHEMERAL_SECRET = secrets.token_hex(32)

VALID_SIZES = {"S", "M", "L", "XL"}
VALID_ORDER_STATUSES = {
    "pending_payment",
    "awaiting_store_confirmation",
    "confirmed",
    "packed",
    "shipped",
    "delivered",
    "cancelled",
    "payment_verification_failed",
}

DEFAULT_STORE_SETTINGS = {
    "name": "The Brand Town",
    "shortName": "THE BRAND TOWN",
    "city": "Pune",
    "tagline": "FASHION FADES, STYLE IS ETERNAL.",
    "logoImage": "./assets/images/brand-logo-red.jpg",
    "logoHeaderImage": "./assets/images/brand-logo-red-nav.png",
    "instagramHandle": "@thebrandtown.pune",
    "instagramUrl": "https://www.instagram.com/thebrandtown.pune/",
    "phoneDisplay": "9420016870",
    "addressLine1": "Shop No. LG 10, East Court,",
    "addressLine2": "Phoenix Marketcity, Viman Nagar, Pune.",
    "address": "Shop No. LG 10, East Court, Phoenix Marketcity, Viman Nagar, Pune.",
    "shippingConfigured": False,
    "shippingFeeINR": 0,
    "freeShippingAboveINR": 0,
    "taxRatePercent": 0,
    "storeAvailable": True,
}


def _load_dotenv_once():
    env_file = BASE_DIR / ".env"
    if not env_file.is_file():
        return
    try:
        for line in env_file.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v
    except Exception:
        pass


_load_dotenv_once()


def _sqlite_path() -> Path:
    custom = os.environ.get("TBT_SQLITE_PATH")
    if custom:
        return Path(custom)
    if os.environ.get("VERCEL"):
        return Path("/tmp/.tbt_store.db")
    return DEFAULT_SQLITE_PATH


def _conn() -> sqlite3.Connection:
    path = _sqlite_path()
    c = sqlite3.connect(str(path), timeout=15, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL;")
    c.execute("PRAGMA foreign_keys=ON;")
    return c


def _init_db() -> None:
    with _LOCK:
        c = _conn()
        try:
            c.executescript(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS products (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    categories_json TEXT NOT NULL,
                    department TEXT NOT NULL,
                    color TEXT NOT NULL,
                    image_status TEXT NOT NULL,
                    clean_image TEXT,
                    image TEXT,
                    unit_price INTEGER,
                    sale_price_inr INTEGER,
                    price_label TEXT NOT NULL,
                    bundle_note TEXT,
                    description TEXT NOT NULL,
                    sizes_json TEXT NOT NULL,
                    stock_json TEXT NOT NULL,
                    low_stock_threshold INTEGER NOT NULL DEFAULT 2,
                    active INTEGER NOT NULL DEFAULT 1,
                    is_new_arrival INTEGER NOT NULL DEFAULT 0,
                    is_highlight INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS orders (
                    order_id TEXT PRIMARY KEY,
                    idempotency_key TEXT UNIQUE,
                    razorpay_order_id TEXT UNIQUE,
                    razorpay_payment_id TEXT,
                    verified_signature_at TEXT,
                    payment_method TEXT NOT NULL,
                    payment_status TEXT NOT NULL,
                    order_status TEXT NOT NULL,
                    stock_deducted INTEGER NOT NULL DEFAULT 0,
                    tracking_id TEXT,
                    tracking_carrier TEXT,
                    customer_json TEXT NOT NULL,
                    totals_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    paid_at TEXT,
                    updated_at TEXT NOT NULL,
                    test_mode INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS notification_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    order_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    recipient TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    status TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            # Seed settings if empty
            row = c.execute("SELECT value_json FROM settings WHERE key='store'").fetchone()
            if not row:
                env_ship = os.environ.get("STORE_SHIPPING_INR", "").strip()
                initial = dict(DEFAULT_STORE_SETTINGS)
                if env_ship.isdigit():
                    initial["shippingConfigured"] = True
                    initial["shippingFeeINR"] = int(env_ship)
                c.execute(
                    "INSERT INTO settings (key, value_json) VALUES ('store', ?)",
                    (json.dumps(initial),),
                )

            # Seed products if empty
            cnt = c.execute("SELECT COUNT(*) FROM products").fetchone()[0]
            if cnt == 0:
                seed_data = []
                if SEED_PATH.exists():
                    seed_data = json.loads(SEED_PATH.read_text(encoding="utf-8"))
                elif LEGACY_PRICES_PATH.exists():
                    legacy = json.loads(LEGACY_PRICES_PATH.read_text(encoding="utf-8"))
                    seed_data = list(legacy.values())
                now = datetime.now(timezone.utc).isoformat()
                for item in seed_data:
                    c.execute(
                        """
                        INSERT OR IGNORE INTO products (
                            id, title, category, categories_json, department, color,
                            image_status, clean_image, image, unit_price, sale_price_inr,
                            price_label, bundle_note, description, sizes_json, stock_json,
                            low_stock_threshold, active, is_new_arrival, is_highlight, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            item["id"],
                            item.get("title", item["id"]),
                            item.get("category", "apparel"),
                            json.dumps(item.get("categories") or [item.get("category", "apparel")]),
                            item.get("department", "Apparel"),
                            item.get("color", "As photographed"),
                            item.get("imageStatus", "approved" if item.get("cleanImage") else "rejected"),
                            item.get("cleanImage"),
                            item.get("image") or item.get("cleanImage"),
                            item.get("unitPrice"),
                            item.get("salePriceINR"),
                            item.get("priceLabel", "Price on inquiry"),
                            item.get("bundleNote"),
                            item.get("description", ""),
                            json.dumps(item.get("sizes") or ["S", "M", "L", "XL"]),
                            json.dumps(item.get("stockBySize") or {"S": 5, "M": 5, "L": 5, "XL": 5}),
                            int(item.get("lowStockThreshold", 2)),
                            1 if item.get("active", True) else 0,
                            1 if item.get("isNewArrival", False) else 0,
                            1 if item.get("isHighlight", False) else 0,
                            now,
                        ),
                    )
            c.commit()
        finally:
            c.close()


def _row_to_product(row: sqlite3.Row) -> dict:
    stock = json.loads(row["stock_json"])
    sizes = json.loads(row["sizes_json"])
    total_stock = sum(max(0, int(stock.get(sz, 0))) for sz in sizes) if sizes else sum(max(0, int(v)) for v in stock.values())
    threshold = int(row["low_stock_threshold"])
    active = bool(row["active"])
    if not active:
        stock_status = "unavailable"
    elif total_stock <= 0:
        stock_status = "out_of_stock"
    elif total_stock <= threshold or any(0 < int(stock.get(sz, 0)) <= threshold for sz in sizes):
        stock_status = "low_stock"
    else:
        stock_status = "in_stock"

    return {
        "id": row["id"],
        "title": row["title"],
        "category": row["category"],
        "categories": json.loads(row["categories_json"]),
        "department": row["department"],
        "color": row["color"],
        "imageStatus": row["image_status"],
        "cleanImage": row["clean_image"],
        "image": row["image"] or row["clean_image"],
        "unitPrice": row["unit_price"],
        "salePriceINR": row["sale_price_inr"],
        "effectivePriceINR": row["sale_price_inr"] if isinstance(row["sale_price_inr"], int) and row["sale_price_inr"] > 0 else row["unit_price"],
        "priceLabel": row["price_label"],
        "bundleNote": row["bundle_note"],
        "description": row["description"],
        "sizes": sizes,
        "stockBySize": stock,
        "totalStock": total_stock,
        "lowStockThreshold": threshold,
        "stockStatus": stock_status,
        "active": active,
        "isNewArrival": bool(row["is_new_arrival"]),
        "isHighlight": bool(row["is_highlight"]),
        "updatedAt": row["updated_at"],
    }


def _row_to_order(c: sqlite3.Connection, row: sqlite3.Row) -> dict:
    logs = [
        {
            "id": lr["id"],
            "eventType": lr["event_type"],
            "recipient": lr["recipient"],
            "subject": lr["subject"],
            "status": lr["status"],
            "detail": lr["detail"],
            "timestamp": lr["created_at"],
        }
        for lr in c.execute(
            "SELECT * FROM notification_logs WHERE order_id=? ORDER BY id DESC",
            (row["order_id"],),
        ).fetchall()
    ]
    return {
        "orderId": row["order_id"],
        "razorpayOrderId": row["razorpay_order_id"],
        "razorpayPaymentId": row["razorpay_payment_id"],
        "hasVerifiedPaymentEvidence": bool(row["verified_signature_at"] and row["razorpay_payment_id"]),
        "paymentMethod": row["payment_method"],
        "paymentStatus": row["payment_status"],
        "orderStatus": row["order_status"],
        "trackingId": row["tracking_id"] or "",
        "trackingCarrier": row["tracking_carrier"] or "",
        "customer": json.loads(row["customer_json"]),
        "totals": json.loads(row["totals_json"]),
        "createdAt": row["created_at"],
        "paidAt": row["paid_at"],
        "updatedAt": row["updated_at"],
        "testMode": bool(row["test_mode"]),
        "notifications": logs,
    }


def _get_store_settings_unlocked(c: sqlite3.Connection) -> dict:
    row = c.execute("SELECT value_json FROM settings WHERE key='store'").fetchone()
    if not row:
        return dict(DEFAULT_STORE_SETTINGS)
    saved = json.loads(row["value_json"])
    merged = {**DEFAULT_STORE_SETTINGS, **saved}
    return merged


def get_store_public_settings() -> dict:
    _init_db()
    c = _conn()
    try:
        s = _get_store_settings_unlocked(c)
        return {
            "name": s["name"],
            "shortName": s["shortName"],
            "city": s["city"],
            "tagline": s["tagline"],
            "logoImage": s["logoImage"],
            "logoHeaderImage": s["logoHeaderImage"],
            "instagramHandle": s["instagramHandle"],
            "instagramUrl": s["instagramUrl"],
            "phoneDisplay": s["phoneDisplay"],
            "addressLine1": s["addressLine1"],
            "addressLine2": s["addressLine2"],
            "address": s["address"],
            "shippingConfigured": bool(s["shippingConfigured"]),
            "shippingFeeINR": int(s["shippingFeeINR"] or 0),
            "freeShippingAboveINR": int(s["freeShippingAboveINR"] or 0),
            "taxRatePercent": float(s["taxRatePercent"] or 0),
            "storeAvailable": bool(s["storeAvailable"]),
        }
    finally:
        c.close()


def get_payment_config() -> dict:
    key_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
    test_mode = os.environ.get("RAZORPAY_TEST_MODE", "").strip() == "1"

    store_cfg = get_store_public_settings()
    shipping_configured = bool(store_cfg["shippingConfigured"])
    shipping_fee = int(store_cfg["shippingFeeINR"] or 0)
    free_above = int(store_cfg["freeShippingAboveINR"] or 0)

    is_live_ready = bool(key_id and key_secret)
    configured = is_live_ready or test_mode
    mode = "razorpay" if is_live_ready else ("test_mode" if test_mode else "unconfigured")

    if not shipping_configured:
        ship_label = "Confirmed in store / Local Pune pickup free"
    elif free_above > 0:
        ship_label = f"₹{shipping_fee} (Free above ₹{free_above:,})"
    else:
        ship_label = f"₹{shipping_fee}"

    return {
        "configured": configured,
        "mode": mode,
        "testMode": bool(test_mode and not is_live_ready) or key_id.startswith("rzp_test_"),
        "keyId": key_id if is_live_ready else ("rzp_test_local_sandbox" if test_mode else None),
        "currency": "INR",
        "supportedMethods": ["UPI", "Credit Cards", "Debit Cards", "Net Banking", "Wallets"],
        "taxRatePercent": store_cfg["taxRatePercent"],
        "storeAvailable": store_cfg["storeAvailable"],
        "shipping": {
            "configured": shipping_configured,
            "feeINR": shipping_fee,
            "freeAboveINR": free_above,
            "label": ship_label,
        },
    }


def list_public_products() -> list:
    _init_db()
    c = _conn()
    try:
        rows = c.execute("SELECT * FROM products ORDER BY rowid ASC").fetchall()
        return [_row_to_product(r) for r in rows]
    finally:
        c.close()


# ============================================================================
# ADMIN AUTHENTICATION & ROLE-BASED SESSION TOKENS
# ============================================================================
def _session_secret() -> bytes:
    return (os.environ.get("TBT_SESSION_SECRET", "").strip() or _PROCESS_EPHEMERAL_SECRET).encode("utf-8")


def _admin_credentials_status() -> dict:
    username = os.environ.get("TBT_ADMIN_USERNAME", "").strip() or "admin"
    pwd_hash = os.environ.get("TBT_ADMIN_PASSWORD_HASH", "").strip()
    pwd_plain = os.environ.get("TBT_ADMIN_PASSWORD", "").strip()
    configured = bool(pwd_hash or pwd_plain)
    return {"configured": configured, "username": username}


def _verify_admin_password(candidate: str) -> bool:
    pwd_hash = os.environ.get("TBT_ADMIN_PASSWORD_HASH", "").strip()
    if pwd_hash and pwd_hash.startswith("pbkdf2_sha256$"):
        try:
            _, iter_s, salt, hex_digest = pwd_hash.split("$", 3)
            dk = hashlib.pbkdf2_hmac("sha256", candidate.encode("utf-8"), salt.encode("utf-8"), int(iter_s))
            return hmac.compare_digest(dk.hex(), hex_digest)
        except Exception:
            return False
    pwd_plain = os.environ.get("TBT_ADMIN_PASSWORD", "").strip()
    if pwd_plain:
        return hmac.compare_digest(candidate, pwd_plain)
    return False


def create_session_token(username: str, role: str = "admin", ttl_sec: int = 28800) -> str:
    payload = {
        "sub": username,
        "role": role,
        "exp": int(time.time()) + ttl_sec,
        "nonce": secrets.token_hex(8),
    }
    b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sig = hmac.new(_session_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_admin_session_from_headers(headers) -> tuple[bool, dict]:
    raw_cookie = headers.get("Cookie", "") if headers else ""
    token = ""
    for part in raw_cookie.split(";"):
        k, _, v = part.strip().partition("=")
        if k == "tbt_admin_session":
            token = v
            break
    if not token and headers:
        auth = headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:].strip()
    if not token or "." not in token:
        return False, {}
    b64, _, sig = token.partition(".")
    expected = hmac.new(_session_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return False, {}
    try:
        payload = json.loads(base64.urlsafe_b64decode(b64.encode("ascii")).decode("utf-8"))
        if payload.get("role") != "admin" or int(payload.get("exp", 0)) < int(time.time()):
            return False, {}
        return True, payload
    except Exception:
        return False, {}


def admin_login(payload: dict) -> tuple[int, dict, str]:
    creds = _admin_credentials_status()
    if not creds["configured"]:
        return 503, {
            "authenticated": False,
            "configured": False,
            "error": "Admin credentials are not configured on server (set TBT_ADMIN_PASSWORD_HASH or TBT_ADMIN_PASSWORD in environment / .env).",
        }, ""

    username = str(payload.get("username") or "").strip()
    password = str(payload.get("password") or "")
    if not hmac.compare_digest(username, creds["username"]) or not _verify_admin_password(password):
        return 401, {"authenticated": False, "configured": True, "error": "Invalid administrator credentials."}, ""

    token = create_session_token(username, role="admin")
    return 200, {"authenticated": True, "configured": True, "username": username, "role": "admin"}, token


def admin_auth_status(headers) -> dict:
    creds = _admin_credentials_status()
    ok, sess = verify_admin_session_from_headers(headers)
    return {
        "configured": creds["configured"],
        "authenticated": ok,
        "username": sess.get("sub") if ok else None,
        "role": sess.get("role") if ok else None,
    }


# ============================================================================
# CUSTOMER VALIDATION, AUTHORITATIVE CHECKOUT, RAZORPAY & STOCK INTEGRITY
# ============================================================================
def validate_customer(customer: dict) -> tuple[bool, dict, dict]:
    if not isinstance(customer, dict):
        return False, {}, {"form": "Invalid customer payload."}

    errors = {}
    full_name = str(customer.get("fullName") or customer.get("customerName") or "").strip()
    phone_raw = str(customer.get("phone") or customer.get("customerPhone") or "").strip()
    email = str(customer.get("email") or "").strip()
    address = str(customer.get("address") or "").strip()
    city = str(customer.get("city") or "").strip()
    state = str(customer.get("state") or "").strip()
    pin_code = re.sub(r"\s+", "", str(customer.get("pinCode") or ""))
    fulfillment = str(customer.get("fulfillment") or "delivery").strip()

    digits = re.sub(r"[^0-9]", "", phone_raw)
    if digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]
    elif digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]

    if len(full_name) < 2:
        errors["fullName"] = "Please enter your full name (minimum 2 characters)."
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        errors["phone"] = "Enter a valid 10-digit Indian mobile number."
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        errors["email"] = "Enter a valid email address for your receipt."
    if len(address) < 8:
        errors["address"] = "Enter your complete street / house / landmark delivery address."
    if len(city) < 2:
        errors["city"] = "Enter your city."
    if len(state) < 2:
        errors["state"] = "Select your state."
    if not re.fullmatch(r"[1-9]\d{5}", pin_code):
        errors["pinCode"] = "Enter a valid 6-digit Indian PIN code."

    clean = {
        "fullName": full_name,
        "phone": digits,
        "email": email,
        "address": address,
        "city": city,
        "state": state,
        "pinCode": pin_code,
        "fulfillment": fulfillment,
    }
    return len(errors) == 0, clean, errors


def _compute_totals_from_db(c: sqlite3.Connection, items: list) -> tuple[bool, dict, str]:
    store_cfg = _get_store_settings_unlocked(c)
    if not store_cfg.get("storeAvailable", True):
        return False, {}, "Store checkout is temporarily paused by the store administrator."
    if not isinstance(items, list) or not items:
        return False, {}, "Your shopping bag is empty."

    lines = []
    priced_subtotal = 0
    unpriced_count = 0

    for entry in items:
        if not isinstance(entry, dict):
            return False, {}, "Invalid cart item entry."
        pid = str(entry.get("productId") or "").strip()
        row = c.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
        if not row:
            return False, {}, f"Unknown product in cart: {pid}"
        product = _row_to_product(row)
        if not product["active"]:
            return False, {}, f"{product['title']} is currently unavailable."

        size = str(entry.get("size") or "M").strip().upper()
        if size not in product["sizes"] and size not in VALID_SIZES:
            size = product["sizes"][0] if product["sizes"] else "M"

        try:
            qty = int(entry.get("quantity", 1))
        except (TypeError, ValueError):
            qty = 1
        if qty < 1 or qty > 10:
            return False, {}, f"Invalid quantity for {product['title']} (allowed: 1 to 10)."

        avail_for_size = int(product["stockBySize"].get(size, 0))
        if avail_for_size < qty:
            if avail_for_size <= 0:
                return False, {}, f"{product['title']} (Size {size}) is currently out of stock."
            return False, {}, f"Only {avail_for_size} unit(s) available for {product['title']} (Size {size})."

        eff_price = product["effectivePriceINR"]
        line_total = eff_price * qty if isinstance(eff_price, int) else None
        if line_total is not None:
            priced_subtotal += line_total
        else:
            unpriced_count += qty

        lines.append({
            "productId": pid,
            "title": product["title"],
            "department": product["department"],
            "color": product["color"],
            "size": size,
            "quantity": qty,
            "unitPrice": eff_price,
            "regularUnitPrice": product["unitPrice"],
            "priceLabel": product["priceLabel"],
            "lineTotalINR": line_total,
            "cleanImage": product.get("cleanImage"),
        })

    ship_configured = bool(store_cfg.get("shippingConfigured"))
    ship_fee = int(store_cfg.get("shippingFeeINR") or 0)
    free_above = int(store_cfg.get("freeShippingAboveINR") or 0)
    if not ship_configured or priced_subtotal <= 0:
        applied_ship = 0
        ship_label = "Confirmed in store / Local Pune pickup free"
    elif free_above > 0 and priced_subtotal >= free_above:
        applied_ship = 0
        ship_label = f"Free (Order above ₹{free_above:,})"
    else:
        applied_ship = ship_fee
        ship_label = f"₹{ship_fee}"

    tax_rate = float(store_cfg.get("taxRatePercent") or 0)
    tax_inr = round(priced_subtotal * tax_rate / 100.0) if (tax_rate > 0 and priced_subtotal > 0) else 0
    final_total = priced_subtotal + applied_ship + tax_inr

    return True, {
        "lines": lines,
        "pricedSubtotalINR": priced_subtotal,
        "shippingFeeINR": applied_ship,
        "shippingConfigured": ship_configured,
        "shippingLabel": ship_label,
        "taxRatePercent": tax_rate,
        "taxAmountINR": tax_inr,
        "unpricedOrBundleCount": unpriced_count,
        "finalTotalINR": final_total,
        "amountPaise": final_total * 100,
        "currency": "INR",
    }, ""


def _deduct_stock_unlocked(c: sqlite3.Connection, lines: list) -> tuple[bool, str]:
    now = datetime.now(timezone.utc).isoformat()
    # First verify every line still has stock
    staged = []
    for l in lines:
        row = c.execute("SELECT id, title, stock_json FROM products WHERE id=?", (l["productId"],)).fetchone()
        if not row:
            return False, f"Product no longer exists: {l['productId']}"
        stock = json.loads(row["stock_json"])
        sz = l["size"]
        qty = int(l["quantity"])
        curr = int(stock.get(sz, 0))
        if curr < qty:
            return False, f"Insufficient stock left for {row['title']} (Size {sz}). Available: {curr}."
        stock[sz] = curr - qty
        staged.append((l["productId"], json.dumps(stock)))

    for pid, sjson in staged:
        c.execute("UPDATE products SET stock_json=?, updated_at=? WHERE id=?", (sjson, now, pid))
    return True, ""


def _restore_stock_unlocked(c: sqlite3.Connection, lines: list) -> None:
    now = datetime.now(timezone.utc).isoformat()
    for l in lines:
        row = c.execute("SELECT stock_json FROM products WHERE id=?", (l["productId"],)).fetchone()
        if not row:
            continue
        stock = json.loads(row["stock_json"])
        sz = l["size"]
        stock[sz] = int(stock.get(sz, 0)) + int(l["quantity"])
        c.execute("UPDATE products SET stock_json=?, updated_at=? WHERE id=?", (json.dumps(stock), now, l["productId"]))


def _log_notification_unlocked(c: sqlite3.Connection, order_dict: dict, event_type: str, store_cfg: dict) -> dict:
    entry = send_order_notification(event_type, order_dict, store_cfg)
    c.execute(
        """
        INSERT INTO notification_logs (order_id, event_type, recipient, subject, status, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            order_dict["orderId"],
            entry["eventType"],
            entry["recipient"],
            entry["subject"],
            entry["status"],
            entry["detail"],
            entry["timestamp"],
        ),
    )
    return entry


def _generate_order_id() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    rand_hex = hashlib.sha256(f"{time.time_ns()}-{os.urandom(8).hex()}".encode()).hexdigest()[:6].upper()
    return f"TBT-{stamp}-{rand_hex}"


def _create_razorpay_remote_order(amount_paise: int, receipt: str, key_id: str, key_secret: str) -> dict:
    url = "https://api.razorpay.com/v1/orders"
    body = json.dumps({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": receipt,
        "payment_capture": 1,
    }).encode("utf-8")
    token = base64.b64encode(f"{key_id}:{key_secret}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Basic {token}",
            "Content-Type": "application/json",
            "User-Agent": "TheBrandTown-Pune/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=12) as resp:
        return json.loads(resp.read().decode("utf-8"))


def create_payment_order(payload: dict) -> tuple[int, dict]:
    _init_db()
    cfg = get_payment_config()
    if not cfg["configured"]:
        return 503, {
            "configured": False,
            "error": "Online Razorpay payments require RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables on the server.",
        }

    ok_cust, customer, cust_errors = validate_customer(payload.get("customer"))
    if not ok_cust:
        return 400, {"error": "Please correct the highlighted checkout fields.", "fieldErrors": cust_errors}

    idem_key = str(payload.get("idempotencyKey") or "").strip()[:80]
    now_iso = datetime.now(timezone.utc).isoformat()

    with _LOCK:
        c = _conn()
        try:
            if idem_key:
                existing_row = c.execute("SELECT * FROM orders WHERE idempotency_key=?", (idem_key,)).fetchone()
                if existing_row:
                    existing = _row_to_order(c, existing_row)
                    return 200, {
                        "configured": True,
                        "reused": True,
                        "orderId": existing["orderId"],
                        "razorpayOrderId": existing.get("razorpayOrderId"),
                        "amountPaise": existing["totals"]["amountPaise"],
                        "currency": "INR",
                        "keyId": cfg["keyId"],
                        "testMode": cfg["testMode"],
                        "totals": existing["totals"],
                        "alreadyPaid": existing["paymentStatus"] == "paid",
                        "order": existing if existing["paymentStatus"] == "paid" else None,
                    }

            ok_cart, totals, cart_err = _compute_totals_from_db(c, payload.get("items"))
            if not ok_cart:
                return 400, {"error": cart_err}
            if totals["finalTotalINR"] <= 0:
                return 400, {
                    "error": "Items in your bag carry bundle/in-store pricing only. Please submit as a Store Reservation Request instead of online payment.",
                }

            order_id = _generate_order_id()
            key_id = os.environ.get("RAZORPAY_KEY_ID", "").strip()
            key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()

            if key_id and key_secret:
                try:
                    rzp_resp = _create_razorpay_remote_order(totals["amountPaise"], order_id, key_id, key_secret)
                    rzp_order_id = rzp_resp["id"]
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode("utf-8", errors="ignore")
                    return 502, {"error": f"Payment provider rejected order creation ({e.code}).", "details": err_body}
                except Exception as e:
                    return 502, {"error": f"Unable to reach Razorpay order API: {e}"}
            else:
                rzp_order_id = f"order_test_{hashlib.sha256(order_id.encode()).hexdigest()[:14]}"

            c.execute(
                """
                INSERT INTO orders (
                    order_id, idempotency_key, razorpay_order_id, razorpay_payment_id, verified_signature_at,
                    payment_method, payment_status, order_status, stock_deducted, tracking_id, tracking_carrier,
                    customer_json, totals_json, created_at, paid_at, updated_at, test_mode
                ) VALUES (?, ?, ?, NULL, NULL, 'Razorpay Checkout', 'created', 'pending_payment', 0, '', '', ?, ?, ?, NULL, ?, ?)
                """,
                (
                    order_id,
                    idem_key or None,
                    rzp_order_id,
                    json.dumps(customer),
                    json.dumps(totals),
                    now_iso,
                    now_iso,
                    1 if cfg["testMode"] else 0,
                ),
            )
            c.commit()
            return 200, {
                "configured": True,
                "reused": False,
                "orderId": order_id,
                "razorpayOrderId": rzp_order_id,
                "amountPaise": totals["amountPaise"],
                "currency": "INR",
                "keyId": cfg["keyId"],
                "testMode": cfg["testMode"],
                "totals": totals,
            }
        finally:
            c.close()


def verify_payment(payload: dict) -> tuple[int, dict]:
    _init_db()
    order_id = str(payload.get("orderId") or "").strip()
    rzp_order_id = str(payload.get("razorpay_order_id") or "").strip()
    rzp_payment_id = str(payload.get("razorpay_payment_id") or "").strip()
    rzp_signature = str(payload.get("razorpay_signature") or "").strip()

    if not rzp_order_id or not rzp_payment_id or not rzp_signature:
        return 400, {"verified": False, "error": "Missing required payment verification parameters."}

    key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
    if not key_secret and os.environ.get("RAZORPAY_TEST_MODE", "").strip() == "1":
        key_secret = os.environ.get("RAZORPAY_TEST_SECRET", "tbt_test_mode_secret")

    if not key_secret:
        return 503, {"verified": False, "error": "Server payment verification secret is not configured."}

    now_iso = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        c = _conn()
        try:
            row = None
            if order_id:
                row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
            if not row:
                row = c.execute("SELECT * FROM orders WHERE razorpay_order_id=?", (rzp_order_id,)).fetchone()
            if not row or row["razorpay_order_id"] != rzp_order_id:
                return 404, {"verified": False, "error": "Matching payment order not found."}

            order_id = row["order_id"]
            if row["payment_status"] == "paid":
                if row["razorpay_payment_id"] == rzp_payment_id:
                    return 200, {"verified": True, "duplicate": True, "order": _row_to_order(c, row)}
                return 409, {"verified": False, "error": "Order has already been paid with another transaction."}

            expected_sig = hmac.new(
                key_secret.encode("utf-8"),
                f"{rzp_order_id}|{rzp_payment_id}".encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()

            store_cfg = _get_store_settings_unlocked(c)

            if not hmac.compare_digest(expected_sig, rzp_signature):
                c.execute(
                    "UPDATE orders SET payment_status='unpaid', order_status='payment_verification_failed', updated_at=? WHERE order_id=?",
                    (now_iso, order_id),
                )
                failed_row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
                _log_notification_unlocked(c, _row_to_order(c, failed_row), "payment_failed", store_cfg)
                c.commit()
                return 400, {"verified": False, "error": "Payment signature verification failed. Order remains unpaid."}

            totals = json.loads(row["totals_json"])
            stock_deducted = row["stock_deducted"]
            if not stock_deducted:
                ok_stk, stk_err = _deduct_stock_unlocked(c, totals["lines"])
                if not ok_stk:
                    return 409, {"verified": False, "error": stk_err}
                stock_deducted = 1

            c.execute(
                """
                UPDATE orders
                SET razorpay_payment_id=?, verified_signature_at=?, payment_status='paid',
                    order_status='confirmed', stock_deducted=?, paid_at=?, updated_at=?
                WHERE order_id=?
                """,
                (rzp_payment_id, now_iso, stock_deducted, now_iso, now_iso, order_id),
            )
            paid_row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
            paid_order = _row_to_order(c, paid_row)
            _log_notification_unlocked(c, paid_order, "payment_confirmed", store_cfg)
            c.commit()
            return 200, {"verified": True, "order": _row_to_order(c, c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone())}
        finally:
            c.close()


def create_store_reservation(payload: dict) -> tuple[int, dict]:
    _init_db()
    ok_cust, customer, cust_errors = validate_customer(payload.get("customer"))
    if not ok_cust:
        return 400, {"error": "Please correct the highlighted checkout fields.", "fieldErrors": cust_errors}

    idem_key = str(payload.get("idempotencyKey") or "").strip()[:80]
    now_iso = datetime.now(timezone.utc).isoformat()

    with _LOCK:
        c = _conn()
        try:
            if idem_key:
                existing_row = c.execute("SELECT * FROM orders WHERE idempotency_key=?", (idem_key,)).fetchone()
                if existing_row:
                    return 200, {"reused": True, "order": _row_to_order(c, existing_row)}

            ok_cart, totals, cart_err = _compute_totals_from_db(c, payload.get("items"))
            if not ok_cart:
                return 400, {"error": cart_err}

            ok_stk, stk_err = _deduct_stock_unlocked(c, totals["lines"])
            if not ok_stk:
                return 409, {"error": stk_err}

            order_id = _generate_order_id()
            c.execute(
                """
                INSERT INTO orders (
                    order_id, idempotency_key, razorpay_order_id, razorpay_payment_id, verified_signature_at,
                    payment_method, payment_status, order_status, stock_deducted, tracking_id, tracking_carrier,
                    customer_json, totals_json, created_at, paid_at, updated_at, test_mode
                ) VALUES (?, ?, NULL, NULL, NULL, 'Store / Pay on Confirmation', 'pending', 'awaiting_store_confirmation', 1, '', '', ?, ?, ?, NULL, ?, 0)
                """,
                (order_id, idem_key or None, json.dumps(customer), json.dumps(totals), now_iso, now_iso),
            )
            store_cfg = _get_store_settings_unlocked(c)
            new_row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
            _log_notification_unlocked(c, _row_to_order(c, new_row), "order_confirmed", store_cfg)
            c.commit()
            return 201, {"reused": False, "order": _row_to_order(c, c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone())}
        finally:
            c.close()


def list_orders_by_ids(order_ids: list) -> list:
    _init_db()
    if not isinstance(order_ids, list):
        return []
    clean_ids = [str(oid).strip() for oid in order_ids if isinstance(oid, str) and oid.strip()][:50]
    if not clean_ids:
        return []
    c = _conn()
    try:
        placeholders = ",".join("?" for _ in clean_ids)
        rows = c.execute(
            f"SELECT * FROM orders WHERE order_id IN ({placeholders}) ORDER BY created_at DESC",
            tuple(clean_ids),
        ).fetchall()
        return [_row_to_order(c, r) for r in rows]
    finally:
        c.close()


# ============================================================================
# AUTHORISED ADMIN API OPERATIONS
# ============================================================================
def get_admin_overview() -> dict:
    _init_db()
    c = _conn()
    try:
        products = [_row_to_product(r) for r in c.execute("SELECT * FROM products").fetchall()]
        orders = [_row_to_order(c, r) for r in c.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()]

        active_products = sum(1 for p in products if p["active"])
        low_stock_items = [p for p in products if p["stockStatus"] in ("low_stock", "out_of_stock")]
        out_of_stock_count = sum(1 for p in products if p["stockStatus"] == "out_of_stock")

        pending_orders = sum(
            1 for o in orders if o["orderStatus"] in ("pending_payment", "awaiting_store_confirmation", "packed", "shipped")
        )
        completed_orders = sum(1 for o in orders if o["orderStatus"] in ("confirmed", "delivered"))
        verified_revenue = sum(
            int(o["totals"].get("finalTotalINR", 0))
            for o in orders
            if o["paymentStatus"] == "paid" and o["hasVerifiedPaymentEvidence"]
        )

        return {
            "totalProducts": len(products),
            "activeProducts": active_products,
            "lowStockCount": len(low_stock_items),
            "outOfStockCount": out_of_stock_count,
            "lowStockProducts": [
                {
                    "id": p["id"],
                    "title": p["title"],
                    "totalStock": p["totalStock"],
                    "stockStatus": p["stockStatus"],
                    "stockBySize": p["stockBySize"],
                }
                for p in low_stock_items[:12]
            ],
            "totalOrders": len(orders),
            "pendingOrders": pending_orders,
            "completedOrders": completed_orders,
            "verifiedPaidRevenueINR": verified_revenue,
            "emailStatus": get_email_config_status(),
            "paymentConfig": get_payment_config(),
        }
    finally:
        c.close()


def admin_upsert_product(payload: dict, is_new: bool = False) -> tuple[int, dict]:
    _init_db()
    if not isinstance(payload, dict):
        return 400, {"error": "Invalid product payload."}

    pid = str(payload.get("id") or "").strip().lower()
    pid = re.sub(r"[^a-z0-9-]+", "-", pid).strip("-")
    if not pid:
        return 400, {"error": "Product ID is required (lowercase letters, numbers, hyphens)."}

    title = str(payload.get("title") or "").strip()
    if len(title) < 2:
        return 400, {"error": "Product title is required."}

    category = str(payload.get("category") or "apparel").strip()
    cats = payload.get("categories")
    if isinstance(cats, str):
        cats = [x.strip() for x in cats.split(",") if x.strip()]
    if not isinstance(cats, list) or not cats:
        cats = [category]

    department = str(payload.get("department") or category).strip()
    color = str(payload.get("color") or "As photographed").strip()
    description = str(payload.get("description") or "").strip()

    unit_raw = payload.get("unitPrice")
    unit_price = int(unit_raw) if str(unit_raw or "").strip().isdigit() else None
    sale_raw = payload.get("salePriceINR")
    sale_price = int(sale_raw) if str(sale_raw or "").strip().isdigit() else None
    if sale_price is not None and unit_price is not None and sale_price > unit_price:
        return 400, {"error": "Sale price cannot exceed regular unit price."}

    price_label = str(payload.get("priceLabel") or "").strip()
    if not price_label:
        price_label = f"₹{unit_price:,}" if unit_price is not None else "Price on inquiry"

    sizes = payload.get("sizes")
    if isinstance(sizes, str):
        sizes = [s.strip().upper() for s in sizes.split(",") if s.strip().upper() in VALID_SIZES]
    if not isinstance(sizes, list) or not sizes:
        sizes = ["S", "M", "L", "XL"]

    stock_in = payload.get("stockBySize") or {}
    stock = {}
    for sz in ["S", "M", "L", "XL"]:
        try:
            stock[sz] = max(0, int(stock_in.get(sz, 0)))
        except (TypeError, ValueError):
            stock[sz] = 0

    clean_image = payload.get("cleanImage")
    clean_image = str(clean_image).strip() if clean_image else None
    image_status = "approved" if clean_image else "rejected"
    threshold = max(0, int(payload.get("lowStockThreshold", 2) or 0))
    active = 1 if payload.get("active", True) else 0
    is_new_arr = 1 if payload.get("isNewArrival", False) else 0
    now = datetime.now(timezone.utc).isoformat()

    with _LOCK:
        c = _conn()
        try:
            existing = c.execute("SELECT id FROM products WHERE id=?", (pid,)).fetchone()
            if is_new and existing:
                return 409, {"error": f"Product ID '{pid}' already exists."}
            if existing:
                c.execute(
                    """
                    UPDATE products SET
                        title=?, category=?, categories_json=?, department=?, color=?,
                        image_status=?, clean_image=?, image=?, unit_price=?, sale_price_inr=?,
                        price_label=?, description=?, sizes_json=?, stock_json=?,
                        low_stock_threshold=?, active=?, is_new_arrival=?, updated_at=?
                    WHERE id=?
                    """,
                    (
                        title, category, json.dumps(cats), department, color,
                        image_status, clean_image, clean_image, unit_price, sale_price,
                        price_label, description, json.dumps(sizes), json.dumps(stock),
                        threshold, active, is_new_arr, now, pid,
                    ),
                )
            else:
                c.execute(
                    """
                    INSERT INTO products (
                        id, title, category, categories_json, department, color,
                        image_status, clean_image, image, unit_price, sale_price_inr,
                        price_label, bundle_note, description, sizes_json, stock_json,
                        low_stock_threshold, active, is_new_arrival, is_highlight, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)
                    """,
                    (
                        pid, title, category, json.dumps(cats), department, color,
                        image_status, clean_image, clean_image, unit_price, sale_price,
                        price_label, description, json.dumps(sizes), json.dumps(stock),
                        threshold, active, is_new_arr, now,
                    ),
                )
            c.commit()
            row = c.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
            return (201 if not existing else 200), {"product": _row_to_product(row)}
        finally:
            c.close()


def admin_delete_product(pid: str) -> tuple[int, dict]:
    _init_db()
    with _LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT id FROM products WHERE id=?", (pid,)).fetchone()
            if not row:
                return 404, {"error": "Product not found."}
            c.execute("DELETE FROM products WHERE id=?", (pid,))
            c.commit()
            return 200, {"deleted": pid}
        finally:
            c.close()


def admin_update_inventory(pid: str, stock_by_size: dict, active: bool | None = None) -> tuple[int, dict]:
    _init_db()
    with _LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
            if not row:
                return 404, {"error": "Product not found."}
            stock = json.loads(row["stock_json"])
            for sz in ["S", "M", "L", "XL"]:
                if sz in stock_by_size:
                    try:
                        stock[sz] = max(0, int(stock_by_size[sz]))
                    except (TypeError, ValueError):
                        pass
            act_val = row["active"] if active is None else (1 if active else 0)
            now = datetime.now(timezone.utc).isoformat()
            c.execute(
                "UPDATE products SET stock_json=?, active=?, updated_at=? WHERE id=?",
                (json.dumps(stock), act_val, now, pid),
            )
            c.commit()
            updated = c.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
            return 200, {"product": _row_to_product(updated)}
        finally:
            c.close()


def admin_save_uploaded_image(filename: str, raw_bytes: bytes) -> tuple[int, dict]:
    if not raw_bytes or len(raw_bytes) > 5 * 1024 * 1024:
        return 400, {"error": "Uploaded image must be between 1 byte and 5 MB."}

    # Magic-byte validation ONLY (never trust extension alone)
    ext = None
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        ext = ".jpg"
    elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = ".png"
    elif raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP":
        ext = ".webp"
    if not ext:
        return 400, {"error": "Invalid image format. Only JPEG, PNG, and WebP images are permitted."}

    stem = Path(filename or "upload").stem
    safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", stem).strip("-")[:40] or "garment"
    unique = f"{safe_stem}-{secrets.token_hex(4)}{ext}"

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    target = UPLOAD_DIR / unique
    target.write_bytes(raw_bytes)
    rel_url = f"./assets/images/uploads/{unique}"
    return 201, {"url": rel_url, "filename": unique, "bytes": len(raw_bytes)}


def admin_list_orders(query: str = "", status_filter: str = "all") -> list:
    _init_db()
    c = _conn()
    try:
        rows = c.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()
        orders = [_row_to_order(c, r) for r in rows]
        q = query.strip().lower()
        if status_filter and status_filter != "all":
            orders = [
                o for o in orders
                if o["orderStatus"] == status_filter or o["paymentStatus"] == status_filter
            ]
        if q:
            orders = [
                o for o in orders
                if q in o["orderId"].lower()
                or q in (o["customer"].get("fullName", "").lower())
                or q in (o["customer"].get("phone", "").lower())
                or q in (o["customer"].get("email", "").lower())
            ]
        return orders
    finally:
        c.close()


def admin_update_order(order_id: str, payload: dict) -> tuple[int, dict]:
    _init_db()
    if not isinstance(payload, dict):
        return 400, {"error": "Invalid payload."}

    now_iso = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
            if not row:
                return 404, {"error": "Order not found."}

            # Strictly prevent marking unpaid orders as paid from admin panel without cryptographic evidence
            req_pay_status = payload.get("paymentStatus")
            if req_pay_status == "paid" and not (row["verified_signature_at"] and row["razorpay_payment_id"]):
                return 403, {
                    "error": "Security rule: Administrators cannot manually mark an order as Paid without verified payment gateway signature evidence."
                }

            new_status = str(payload.get("orderStatus") or row["order_status"]).strip()
            if new_status not in VALID_ORDER_STATUSES:
                return 400, {"error": f"Invalid order status: {new_status}"}

            tracking_id = str(payload.get("trackingId") if "trackingId" in payload else (row["tracking_id"] or "")).strip()
            tracking_carrier = str(payload.get("trackingCarrier") if "trackingCarrier" in payload else (row["tracking_carrier"] or "")).strip()

            totals = json.loads(row["totals_json"])
            stock_deducted = row["stock_deducted"]
            if new_status == "cancelled" and stock_deducted:
                _restore_stock_unlocked(c, totals["lines"])
                stock_deducted = 0

            c.execute(
                """
                UPDATE orders SET order_status=?, tracking_id=?, tracking_carrier=?, stock_deducted=?, updated_at=?
                WHERE order_id=?
                """,
                (new_status, tracking_id, tracking_carrier, stock_deducted, now_iso, order_id),
            )
            store_cfg = _get_store_settings_unlocked(c)
            updated_row = c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone()
            updated_order = _row_to_order(c, updated_row)

            # Dispatch honest notification log on status/tracking change
            if tracking_id and (tracking_id != (row["tracking_id"] or "") or new_status == "shipped"):
                _log_notification_unlocked(c, updated_order, "shipping_updated", store_cfg)
            elif new_status != row["order_status"]:
                _log_notification_unlocked(c, updated_order, "order_status_updated", store_cfg)

            c.commit()
            return 200, {"order": _row_to_order(c, c.execute("SELECT * FROM orders WHERE order_id=?", (order_id,)).fetchone())}
        finally:
            c.close()


def admin_list_customers() -> list:
    _init_db()
    c = _conn()
    try:
        rows = c.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()
        by_key = {}
        for r in rows:
            ord_d = _row_to_order(c, r)
            cust = ord_d["customer"]
            key = cust.get("phone") or cust.get("email") or ord_d["orderId"]
            rec = by_key.get(key)
            if not rec:
                rec = {
                    "customerKey": key,
                    "fullName": cust.get("fullName", ""),
                    "phone": cust.get("phone", ""),
                    "email": cust.get("email", ""),
                    "city": cust.get("city", ""),
                    "state": cust.get("state", ""),
                    "pinCode": cust.get("pinCode", ""),
                    "address": cust.get("address", ""),
                    "orderCount": 0,
                    "verifiedSpendINR": 0,
                    "lastOrderDate": ord_d["createdAt"],
                    "orders": [],
                }
                by_key[key] = rec
            rec["orderCount"] += 1
            if ord_d["paymentStatus"] == "paid" and ord_d["hasVerifiedPaymentEvidence"]:
                rec["verifiedSpendINR"] += int(ord_d["totals"].get("finalTotalINR", 0))
            rec["orders"].append({
                "orderId": ord_d["orderId"],
                "createdAt": ord_d["createdAt"],
                "paymentStatus": ord_d["paymentStatus"],
                "orderStatus": ord_d["orderStatus"],
                "totalINR": ord_d["totals"].get("finalTotalINR", 0),
            })
        return list(by_key.values())
    finally:
        c.close()


def admin_update_store_settings(payload: dict) -> tuple[int, dict]:
    _init_db()
    if not isinstance(payload, dict):
        return 400, {"error": "Invalid settings payload."}
    with _LOCK:
        c = _conn()
        try:
            curr = _get_store_settings_unlocked(c)
            for key in [
                "name", "shortName", "city", "tagline", "logoImage", "logoHeaderImage",
                "instagramHandle", "instagramUrl", "phoneDisplay", "addressLine1", "addressLine2", "address",
            ]:
                if key in payload and str(payload[key]).strip():
                    curr[key] = str(payload[key]).strip()
            if "shippingConfigured" in payload:
                curr["shippingConfigured"] = bool(payload["shippingConfigured"])
            if "shippingFeeINR" in payload:
                curr["shippingFeeINR"] = max(0, int(payload["shippingFeeINR"] or 0))
            if "freeShippingAboveINR" in payload:
                curr["freeShippingAboveINR"] = max(0, int(payload["freeShippingAboveINR"] or 0))
            if "taxRatePercent" in payload:
                curr["taxRatePercent"] = max(0.0, min(28.0, float(payload["taxRatePercent"] or 0)))
            if "storeAvailable" in payload:
                curr["storeAvailable"] = bool(payload["storeAvailable"])

            c.execute("INSERT OR REPLACE INTO settings (key, value_json) VALUES ('store', ?)", (json.dumps(curr),))
            c.commit()
            return 200, {"settings": curr}
        finally:
            c.close()


def admin_export_backup() -> dict:
    _init_db()
    c = _conn()
    try:
        products = [_row_to_product(r) for r in c.execute("SELECT * FROM products").fetchall()]
        orders = [_row_to_order(c, r) for r in c.execute("SELECT * FROM orders ORDER BY created_at DESC").fetchall()]
        settings = _get_store_settings_unlocked(c)
        return {
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "brand": settings.get("shortName", "THE BRAND TOWN"),
            "storeSettings": settings,
            "products": products,
            "orders": orders,
        }
    finally:
        c.close()
