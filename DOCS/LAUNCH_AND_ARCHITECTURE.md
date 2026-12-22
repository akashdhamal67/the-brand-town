# THE BRAND TOWN — ARCHITECTURE, SECURITY & LAUNCH PREPARATION GUIDE

> **Status:** Development / Pre-Launch Staging Only (**NOT PUBLISHED** to any public domain).

---

## 1. Project Structure

```
thebrandtown/
├── index.html                  # Flagship editorial storefront entrypoint
├── admin.html                  # Role-protected Administrator Dashboard (/admin.html)
├── server.py                   # Unified local HTTP + Range video + REST API server
├── vercel.json                 # Cache headers & static/API routing config (staging/deploy prep)
├── .env.example                # Environment variable template (NO secrets committed)
├── .gitignore                  # Protects .env, SQLite DBs, uploads/, __pycache__
├── api/
│   ├── store_backend.py        # Authoritative SQLite store, Razorpay verification, RBAC Admin APIs
│   ├── email_service.py        # SMTP transactional email dispatcher & delivery log
│   ├── hash_password.py        # PBKDF2-SHA256 password hash generator for Admin login
│   ├── catalog_seed.json       # Canonical seed snapshot from curated catalog
│   ├── catalog_prices.json     # Canonical product pricing snapshot
│   ├── _http.py                # Serverless HTTP JSON helper
│   ├── products.py             # GET /api/products
│   ├── store/public.py         # GET /api/store/public
│   ├── payment/                # config.py, create-order.py, verify.py
│   └── orders/                 # index.py, reserve.py
├── src/
│   ├── main.js                 # Storefront controller, lazy Razorpay loader, live sync
│   ├── admin.js                # Admin Dashboard UI (Overview, Products, Orders, Inventory, Customers, Settings)
│   ├── state/store.js          # Reactive client store + persistent localStorage cart/wishlist/orders
│   ├── data/                   # brand.js, catalog.js, liveCatalog.js, looks.js, navigation.js
│   ├── modules/                # motion.js (GSAP/ScrollTrigger), payments.js (validation + API client)
│   └── components/             # Navbar, Hero, Showroom3D, FeaturedCatalog, ProductCard, Drawers, CheckoutAndOrders, BrandStory, VisitStore, Footer, ImageReviewModal
├── styles/                     # tokens.css, base.css, sections.css, admin.css
└── assets/
    ├── video/hero-campaign.mp4 # Clean natural hero video
    └── images/
        ├── brand-logo-red.jpg      # Original Brand Town logo (preserved unchanged)
        ├── brand-logo-red-nav.png  # Header circular variant (85% crisp lettering)
        ├── clean/                  # 15 studio-isolated #F4F4F4 3:4 garments
        ├── originals/              # Preserved untouched originals
        ├── products/               # Preserved extracted catalogue stills
        └── lookbook/               # Storefront, reel & lookbook photography
```

---

## 2. Required Environment Variables (`.env`)

Copy `.env.example` to `.env` before staging/launch. **Never commit `.env` or place secret keys in `src/` frontend files.**

| Variable | Required For | Notes |
| --- | --- | --- |
| `TBT_ADMIN_USERNAME` | Admin login | Administrator login ID |
| `TBT_ADMIN_PASSWORD_HASH` | Admin login | Generate via `python3 api/hash_password.py` |
| `TBT_SESSION_SECRET` | Cookie signing | Random >= 32-byte hex secret (`python3 -c "import secrets; print(secrets.token_hex(32))"`) |
| `RAZORPAY_KEY_ID` | Razorpay Checkout | `rzp_test_...` for testing, `rzp_live_...` for production |
| `RAZORPAY_KEY_SECRET` | Signature verification | Server-only HMAC-SHA256 secret (never sent to browser) |
| `RAZORPAY_TEST_MODE` | Test mode only | Set `0` or unset in production |
| `STORE_SHIPPING_INR` | Default shipping | Integer INR amount (also editable live in Admin Store Settings) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL` | Customer email alerts | Leave blank if email provider is pending; delivery logs remain `not_configured` honestly |

---

## 3. Starting & Running Locally (Development)

```bash
cd "/Users/akash/Desktop/MyWebsite/thebrandtown"
cp .env.example .env
python3 api/hash_password.py   # Paste generated hash into .env
python3 server.py              # Opens http://localhost:8000/ and http://localhost:8000/admin.html
```

---

## 4. Database Configuration & Persistence

- **Local / Single-Node Host (VPS, Fly.io, Railway, Render):** SQLite database initializes automatically at `.tbt_store.db` with WAL journaling (`settings`, `products`, `orders`, `notification_logs`). Override location via `TBT_SQLITE_PATH`.
- **Stateless Serverless Note (Vercel Functions):** Serverless function filesystems reset between cold starts. Before launching on serverless infrastructure with persistent order/admin state, point storage to a managed external database (such as Vercel Marketplace **Neon Postgres** or **Turso LibSQL**) before enabling public live checkouts.

---

## 5. Payment Provider Setup (Razorpay — Test -> Live)

1. Verify test checkout using `rzp_test_*` `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET`.
2. In Razorpay Dashboard: complete KYC, whitelist your production HTTPS domain, and enable UPI, Cards, and Net Banking.
3. Replace `rzp_test_*` keys with `rzp_live_*` keys strictly inside server environment variables (`RAZORPAY_TEST_MODE=0`).
4. Confirm webhooks/verify endpoints verify HMAC-SHA256 (`razorpay_order_id|razorpay_payment_id`) on server before setting `paymentStatus = 'paid'`.

---

## 6. Deployment, Domain, SSL, Backup & Rollback Readiness

- **Do NOT deploy publicly until final owner approval.**
- **Hosting Options:**
  - *Option A (Recommended for bundled Python `server.py` + SQLite volume):* Persistent Python host/container (Railway / Render / Fly.io / VPS with Nginx TLS reverse proxy and persistent disk mounted at `/data/.tbt_store.db` + `/app/assets/images/uploads`).
  - *Option B (Vercel Static + Serverless APIs):* Connect repository with Vercel Marketplace Postgres/Neon for persistent `orders` & `products`, configure environment secrets in Vercel Project Settings, stage via `vercel deploy --prod --skip-domain`, verify checks, then `vercel promote <url>`.
- **Domain & SSL:** Point domain NS or `A` (`76.76.21.21`) / `CNAME` (`cname.vercel-dns.com`) once approved; SSL provisions automatically on Vercel / Caddy / Certbot Nginx.
- **Backup & Rollback:**
  - Pre-launch backup created at `../thebrandtown-backup-prelaunch`.
  - Use **Admin Dashboard → Overview / Store Settings → Download JSON Backup** (or `GET /api/admin/backup` while signed in) + copy `.tbt_store.db` and `assets/images/` regularly.
  - Rollback on Vercel: `vercel rollback <previous-deployment-url>` (instant, no rebuild).
---

## 7. AI Virtual Fitting Room (FASHN AI)

- **Dedicated Route:** `virtual-tryon.html` ("THE BRAND TOWN — VIRTUAL FITTING ROOM"), backed by `api/vton_service.py` and `/api/vton/*` endpoints (`GET /api/vton/config`, `POST /api/vton/run`, `GET /api/vton/status/<jobId>`, `GET /api/vton/asset/<jobId>/<input|output>`, `DELETE /api/vton/session/<jobId>`).
- **Visibility Gate:** Storefront "Try On in Virtual Fitting Room" buttons stay hidden while `FASHN_API_KEY` is unconfigured (`configured: false`).
- **Environment Variables:**
  - `VTON_PROVIDER=fashn` (configurable primary provider; extensible for future `fal` adapter evaluation).
  - `FASHN_API_KEY=` (required live FASHN server credential; **never** exposed in frontend JS).
  - `FASHN_MODEL_NAME=tryon-v1.6` (`tryon-v1.6`: 1 credit / `$0.075` per generation; `tryon-max`: ~4 credits / `~$0.30`).
  - `VTON_RETENTION_SECONDS=900` (15-minute ephemeral server purge), `VTON_DAILY_LIMIT_PER_USER=5`, `VTON_DAILY_GLOBAL_CAP=100`.
- **Privacy & Retention:** Explicit consent required per run; FASHN `return_base64: true` avoids long-lived public output URLs; FASHN does not train on customer photos unless opted in; local temp files are stored outside web root in `.vton_private_tmp/` behind HMAC-signed URLs + HttpOnly session checks and removed immediately via **Delete My Photo** or automatically after 15 minutes.
