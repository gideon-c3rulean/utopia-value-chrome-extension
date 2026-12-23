# Local HTTPS server mapping listing hostnames to saved fixtures (self-signed cert).
import http.server, ssl, os, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(ROOT, "..", "fixtures")
MAP = {
  "/bfs-au": "bfs_au_indian_restaurant.html",
  "/bfs-uk": "bfs_uk_credit_profile.html",
  "/flippa": "flippa_vape_ecommerce.html",
  "/seek": "seek_catering.html",
  "/bbs": "bizbuysell_hvac.html",
  "/bbs-xss": "bizbuysell_cafe_undisclosed_xss.html",
}
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p = self.path.split("?")[0].rstrip("/")
        name = None
        if p.endswith("indian-restaurant-for-sale-geelong-vic.aspx"): name = MAP["/bfs-au"]
        elif p.endswith("credit-profile-specialist-operating-nationwide.aspx"): name = MAP["/bfs-uk"]
        elif p.startswith("/11901406"): name = MAP["/flippa"]
        elif p.startswith("/business-listing/") and p.endswith("796710"): name = MAP["/seek"]
        elif p.startswith("/business-opportunity/hvac/"): name = MAP["/bbs"]
        elif p.startswith("/business-opportunity/cafe/"): name = MAP["/bbs-xss"]
        elif p.startswith("/broker/plumbing"): name = "generic_au_broker.html"
        elif p.startswith("/broker/coffee"): name = "generic_uk_broker.html"
        elif p in ("", "/"): name = "generic_no_figures.html"
        if not name:
            self.send_response(404); self.end_headers(); return
        body = open(os.path.join(FIX, name), "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a): pass
port = int(sys.argv[1]); cert = sys.argv[2]; key = sys.argv[3]
httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(cert, key)
httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
httpd.serve_forever()
