import os, sys
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import send_json
from vton_service import get_vton_config

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        send_json(self, 200, get_vton_config())
