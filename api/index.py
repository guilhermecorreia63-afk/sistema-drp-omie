# -*- coding: utf-8 -*-
"""
api/index.py - Vercel Serverless Function Handler para todas as APIs (/api/*)
"""
import sys
import os

root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from server import DRPRequestHandler

class handler(DRPRequestHandler):
    def _fix_path(self):
        if str(getattr(self, "path", "")).startswith("/api/index.py"):
            from urllib.parse import urlparse, parse_qs
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            if "__path" in qs and qs["__path"]:
                from urllib.parse import urlencode
                new_path = qs.pop("__path")[0]
                rest_qs = urlencode(qs, doseq=True)
                self.path = f"{new_path}?{rest_qs}" if rest_qs else new_path
                return
            orig = (
                self.headers.get("x-vercel-original-url")
                or self.headers.get("x-forwarded-uri")
                or self.headers.get("x-rewrite-url")
            )
            if orig:
                self.path = orig

    def do_GET(self):
        self._fix_path()
        super().do_GET()

    def do_POST(self):
        self._fix_path()
        super().do_POST()

    def do_DELETE(self):
        self._fix_path()
        super().do_DELETE()
