import os, sys
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import read_json_body, send_json
from vton_service import start_vton_generation

class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        payload = read_json_body(self, max_bytes=4 * 1024 * 1024) or {}
        client_ip = (self.headers.get("X-Forwarded-For") or "127.0.0.1").split(",")[0].strip()
        st, resp, sid = start_vton_generation(payload, self.headers, client_ip)
        self.send_response(st)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if sid:
            self.send_header("Set-Cookie", f"tbt_vton_sid={sid}; Path=/; HttpOnly; SameSite=Lax")
        import json
        body = json.dumps(resp).encode("utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
