import os, sys
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from _http import send_json
from vton_service import poll_vton_status

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        qs = parse_qs(urlparse(self.path).query)
        job_id = (qs.get("jobId") or [""])[0].strip()
        if not job_id:
            send_json(self, 400, {"error": "Missing jobId"})
            return
        st, resp = poll_vton_status(job_id, self.headers)
        send_json(self, st, resp)
