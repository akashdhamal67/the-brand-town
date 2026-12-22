import os, sys
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import send_json
from store_backend import get_store_public_settings

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        send_json(self, 200, get_store_public_settings())
