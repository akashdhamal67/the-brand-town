import os, sys
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from vton_service import read_vton_private_asset

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        qs = parse_qs(urlparse(self.path).query)
        job_id = (qs.get("jobId") or [""])[0].strip()
        role = (qs.get("role") or [""])[0].strip()
        try:
            exp = int((qs.get("exp") or ["0"])[0])
        except ValueError:
            exp = 0
        sig = (qs.get("sig") or [""])[0]
        st, raw, mime = read_vton_private_asset(job_id, role, exp, sig, self.headers)
        if st != 200:
            self.send_response(st)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
