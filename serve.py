"""Loopback-only simulation demo. The server has no device or command routes."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from planner import DATA, SLOTS, plan


def bundle(http=False, dynamic=False):
    folder = DATA.parent
    html = (folder / "index.html").read_text(encoding="utf-8")
    css = (folder / "style.css").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    for script in ["paths.js", "scene.js", "app.js"]:
        js = (folder / script).read_text(encoding="utf-8")
        html = html.replace(f'<script src="{script}"></script>', f"<script>{js}</script>")
    if http:
        html = html.replace("<body>", f'<body data-planner="http" data-dynamic="{str(dynamic).lower()}">')
    return html.encode("utf-8")


class Demo:
    def __init__(self, checkout=None):
        self.checkout = checkout
        self.index = bundle(http=True, dynamic=bool(checkout))
        self.paths = json.loads(DATA.read_text().removeprefix("const paths = ").strip().removesuffix(";"))
        self.routes = {f"/api/preview/{n}": n for n in range(len(SLOTS))}

    def response(self, path):
        if path == "/":
            return 200, "text/html; charset=utf-8", self.index
        if path not in self.routes:
            return 404, "text/plain", b"Unknown simulation route"
        slot = self.routes[path]
        result = plan(slot, self.checkout) if self.checkout else self.paths[slot]
        return 200, "application/json", json.dumps(result, allow_nan=False).encode()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        port = self.server.server_port
        if self.headers.get("Host") not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            self.send_error(403)
            return
        try:
            code, mime, data = self.server.demo.response(self.path)
        except Exception:
            self.log_error("Simulation planning failed")
            self.send_error(503)
            return
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="write a standalone offline HTML file and exit")
    parser.add_argument("--planner-root", type=Path, help="trusted wuji-bottle-agent checkout for online recomputation")
    args = parser.parse_args()
    if args.export:
        args.export.write_bytes(bundle())
    else:
        root = args.planner_root.resolve() if args.planner_root else None
        if root:
            plan(0, root)  # fail before listening if imports or simulation are unavailable
        with HTTPServer(("127.0.0.1", 28960), Handler) as server:
            server.demo = Demo(root)
            print("FR3 simulation only · http://127.0.0.1:28960/", flush=True)
            server.serve_forever()
