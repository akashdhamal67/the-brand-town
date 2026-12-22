import os, sys
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import read_json_body, send_json
from store_backend import verify_payment

class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            body = read_json_body(self)
            status, payload = verify_payment(body)
            send_json(self, status, payload)
        except Exception:
            send_json(self, 400, {"verified": False, "error": "Malformed verification payload."})
