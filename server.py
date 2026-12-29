"""
Unified Static + E-Commerce API & Role-Protected Admin Server for THE BRAND TOWN, Pune.
Uses Python standard library only.
"""
from __future__ import annotations
import base64
import json
import mimetypes
import os
import re
import sys
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "api"))

from store_backend import (
    admin_auth_status,
    admin_delete_product,
    admin_export_backup,
    admin_list_customers,
    admin_list_orders,
    admin_login,
    admin_save_uploaded_image,
    admin_update_inventory,
    admin_update_order,
    admin_update_store_settings,
    admin_upsert_product,
    create_payment_order,
    create_store_reservation,
    get_admin_overview,
    get_payment_config,
    get_store_public_settings,
    list_orders_by_ids,
    list_public_products,
    verify_admin_session_from_headers,
    verify_payment,
)
from vton_service import (
    delete_vton_session_job,
    get_vton_config,
    poll_vton_status,
    read_vton_private_asset,
    start_vton_generation,
)

mimetypes.add_type("application/javascript; charset=utf-8", ".js")
mimetypes.add_type("text/css; charset=utf-8", ".css")
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("image/webp", ".webp")


class BrandTownHandler(SimpleHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        path = urlparse(self.path).path
        if path.startswith("/api/vton/asset/"):
            self.log_message('"%s %s" %s %s', self.command, "/api/vton/asset/[redacted]", str(code), str(size))
            return
        super().log_request(code, size)
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        elif path.startswith("/assets/"):
            self.send_header("Cache-Control", "public, max-age=86400")
        elif path.endswith((".js", ".css")):
            self.send_header("Cache-Control", "public, max-age=300")
        super().end_headers()

    def _send_json(self, status: int, data: dict, extra_headers: list | None = None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self, limit_bytes: int = 262144) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        if length > limit_bytes:
            raise ValueError("Payload exceeds maximum allowed size.")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def _require_admin(self) -> bool:
        ok, _ = verify_admin_session_from_headers(self.headers)
        if not ok:
            self._send_json(401, {"error": "Administrator authentication required."})
            return False
        return True

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # Protect dotfiles, SQLite DB files, and Python source files from static serving
        if "/." in path or path.endswith((".py", ".db", ".db-wal", ".db-shm")) or (path.startswith("/DOCS/") or path.startswith("/backups/")):
            if not path.startswith("/api/"):
                self.send_error(HTTPStatus.NOT_FOUND)
                return

        if path == "/api/store/public":
            self._send_json(200, get_store_public_settings())
            return

        if path == "/api/products":
            self._send_json(200, {"products": list_public_products()})
            return

        if path == "/api/payment/config":
            self._send_json(200, get_payment_config())
            return

        if path == "/api/vton/config":
            self._send_json(200, get_vton_config())
            return

        if path.startswith("/api/vton/status/"):
            jid = unquote(path.split("/api/vton/status/", 1)[1]).strip("/")
            st, resp = poll_vton_status(jid, self.headers)
            self._send_json(st, resp)
            return

        if path.startswith("/api/vton/asset/"):
            parts = [unquote(x) for x in path.split("/api/vton/asset/", 1)[1].split("/") if x]
            if len(parts) != 2:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            qs = parse_qs(parsed.query)
            exp = int(qs.get("exp", ["0"])[0] or 0)
            sig = qs.get("sig", [""])[0]
            st, data, ctype = read_vton_private_asset(parts[0], parts[1], exp, sig, self.headers)
            if st != 200:
                self.send_error(st)
                return
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store, private")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if path == "/api/orders":
            qs = parse_qs(parsed.query)
            raw_ids = qs.get("ids", [""])[0]
            ids = [s.strip() for s in raw_ids.split(",") if s.strip()]
            self._send_json(200, {"orders": list_orders_by_ids(ids)})
            return

        if path == "/api/admin/auth/status":
            self._send_json(200, admin_auth_status(self.headers))
            return

        if path.startswith("/api/admin/"):
            if not self._require_admin():
                return
            if path == "/api/admin/overview":
                self._send_json(200, get_admin_overview())
                return
            if path == "/api/admin/products":
                self._send_json(200, {"products": list_public_products()})
                return
            if path == "/api/admin/orders":
                qs = parse_qs(parsed.query)
                q = qs.get("q", [""])[0]
                st = qs.get("status", ["all"])[0]
                self._send_json(200, {"orders": admin_list_orders(q, st)})
                return
            if path == "/api/admin/customers":
                self._send_json(200, {"customers": admin_list_customers()})
                return
            if path == "/api/admin/settings":
                self._send_json(200, {
                    "settings": get_store_public_settings(),
                    "paymentConfig": get_payment_config(),
                })
                return
            if path == "/api/admin/backup":
                backup = admin_export_backup()
                body = json.dumps(backup, indent=2, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="thebrandtown-backup.json"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self._send_json(404, {"error": "Admin endpoint not found."})
            return

        # Support Byte Range requests for smooth video streaming/seeking
        range_hdr = self.headers.get("Range")
        if range_hdr:
            fs_path = Path(self.translate_path(self.path))
            if fs_path.is_file():
                size = fs_path.stat().st_size
                m = re.match(r"bytes=(\d*)-(\d*)", range_hdr)
                if m:
                    start = int(m.group(1)) if m.group(1) else 0
                    end = int(m.group(2)) if m.group(2) else size - 1
                    end = min(end, size - 1)
                    if 0 <= start <= end < size:
                        ctype = self.guess_type(str(fs_path))
                        self.send_response(HTTPStatus.PARTIAL_CONTENT)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Accept-Ranges", "bytes")
                        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                        self.send_header("Content-Length", str(end - start + 1))
                        self.end_headers()
                        with open(fs_path, "rb") as f:
                            f.seek(start)
                            self.wfile.write(f.read(end - start + 1))
                        return

        if path in ("/shop", "/shop/"):
            self.path = "/shop.html"
        elif path in ("/products", "/products/"):
            self.send_response(HTTPStatus.FOUND)
            self.send_header("Location", "/shop")
            self.end_headers()
            return
        elif path in ("/product", "/product/") or (path.startswith("/products/") and len(path) > len("/products/")):
            self.path = "/product.html"
        super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        limit = 12 * 1024 * 1024 if path in ("/api/admin/upload", "/api/vton/run") else 262144
        try:
            payload = self._read_json(limit_bytes=limit)
        except Exception as e:
            self._send_json(400, {"error": f"Invalid JSON request: {e}"})
            return

        if path == "/api/payment/create-order":
            st, resp = create_payment_order(payload)
            self._send_json(st, resp)
            return

        if path == "/api/payment/verify":
            st, resp = verify_payment(payload)
            self._send_json(st, resp)
            return

        if path == "/api/vton/run":
            client_ip = self.client_address[0] if self.client_address else "unknown"
            st, resp, sid = start_vton_generation(payload, self.headers, client_ip)
            hdrs = [("Set-Cookie", f"tbt_vton_sid={sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400")]
            self._send_json(st, resp, hdrs)
            return

        if path == "/api/orders/reserve":
            st, resp = create_store_reservation(payload)
            self._send_json(st, resp)
            return

        if path == "/api/admin/auth/login":
            st, resp, token = admin_login(payload)
            hdrs = [("Set-Cookie", f"tbt_admin_session={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800")] if token else None
            self._send_json(st, resp, hdrs)
            return

        if path == "/api/admin/auth/logout":
            self._send_json(200, {"authenticated": False}, [("Set-Cookie", "tbt_admin_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")])
            return

        if path.startswith("/api/admin/"):
            if not self._require_admin():
                return
            if path == "/api/admin/products":
                st, resp = admin_upsert_product(payload, is_new=True)
                self._send_json(st, resp)
                return
            if path == "/api/admin/upload":
                fname = str(payload.get("filename") or "product.jpg")
                b64_data = str(payload.get("dataUrl") or "")
                if "," in b64_data:
                    b64_data = b64_data.split(",", 1)[1]
                try:
                    raw = base64.b64decode(b64_data, validate=True)
                except Exception:
                    self._send_json(400, {"error": "Malformed base64 image payload."})
                    return
                st, resp = admin_save_uploaded_image(fname, raw)
                self._send_json(st, resp)
                return

        self._send_json(404, {"error": "Endpoint not found."})

    def do_PUT(self):
        path = urlparse(self.path).path
        if not path.startswith("/api/admin/"):
            self._send_json(404, {"error": "Endpoint not found."})
            return
        if not self._require_admin():
            return
        try:
            payload = self._read_json()
        except Exception as e:
            self._send_json(400, {"error": f"Invalid JSON request: {e}"})
            return

        if path.startswith("/api/admin/products/"):
            pid = unquote(path.split("/api/admin/products/", 1)[1]).strip("/")
            payload["id"] = pid
            st, resp = admin_upsert_product(payload, is_new=False)
            self._send_json(st, resp)
            return

        if path.startswith("/api/admin/inventory/"):
            pid = unquote(path.split("/api/admin/inventory/", 1)[1]).strip("/")
            st, resp = admin_update_inventory(pid, payload.get("stockBySize") or {}, payload.get("active"))
            self._send_json(st, resp)
            return

        if path.startswith("/api/admin/orders/"):
            oid = unquote(path.split("/api/admin/orders/", 1)[1]).strip("/")
            st, resp = admin_update_order(oid, payload)
            self._send_json(st, resp)
            return

        if path == "/api/admin/settings":
            st, resp = admin_update_store_settings(payload)
            self._send_json(st, resp)
            return

        self._send_json(404, {"error": "Endpoint not found."})

    def do_DELETE(self):
        path = urlparse(self.path).path
        if path.startswith("/api/vton/session/"):
            jid = unquote(path.split("/api/vton/session/", 1)[1]).strip("/")
            st, resp = delete_vton_session_job(jid, self.headers)
            self._send_json(st, resp)
            return
        if not path.startswith("/api/admin/"):
            self._send_json(404, {"error": "Endpoint not found."})
            return
        if not self._require_admin():
            return
        if path.startswith("/api/admin/products/"):
            pid = unquote(path.split("/api/admin/products/", 1)[1]).strip("/")
            st, resp = admin_delete_product(pid)
            self._send_json(st, resp)
            return
        self._send_json(404, {"error": "Endpoint not found."})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("", port), BrandTownHandler)
    print(f"The Brand Town server listening on http://localhost:{port}/")
    server.serve_forever()
