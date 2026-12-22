import os, sys
from urllib.parse import urlparse, parse_qs
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import send_json
from store_backend import list_orders_by_ids

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        qs = parse_qs(urlparse(self.path).query)
        raw_ids = qs.get("ids", [""])[0]
        ids = [s.strip() for s in raw_ids.split(",") if s.strip()]
        send_json(self, 200, {"orders": list_orders_by_ids(ids)})
