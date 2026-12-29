import io
import json
import math
import os
import unittest
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from pathlib import Path
from types import SimpleNamespace

import package_demo
import serve


class FakeConnection:
    def __init__(self, request):
        self.reader = io.BytesIO(request)
        self.writer = io.BytesIO()

    def makefile(self, *args):
        return self.reader

    def sendall(self, data):
        self.writer.write(data)


class DemoTests(unittest.TestCase):
    def setUp(self):
        self.demo = serve.Demo()

    def request(self, path, method="GET", host="127.0.0.1:28960"):
        raw = f"{method} {path} HTTP/1.0\r\nHost: {host}\r\n\r\n".encode()
        sock = FakeConnection(raw)
        server = SimpleNamespace(server_port=28960, demo=self.demo)
        serve.Handler(sock, ("127.0.0.1", 0), server)
        headers, body = sock.writer.getvalue().split(b"\r\n\r\n", 1)
        return int(headers.split()[1]), body

    def test_bundle(self):
        code, page = self.request("/")
        self.assertEqual(code, 200)
        self.assertIn(b'data-planner="http"', page)
        offline = serve.bundle()
        self.assertNotIn(b'data-planner="http"', offline)
        self.assertNotIn(b'<script src=', offline)
        self.assertNotIn(b'<link rel=', offline)

    def test_portable_packages(self):
        with TemporaryDirectory() as temp:
            output = Path(temp)
            package_demo.build(output)
            for system in ("Windows", "Mac"):
                with ZipFile(output / f"Skydive-FR3-{system}.zip") as archive:
                    self.assertIsNone(archive.testzip())
                    self.assertEqual(archive.namelist(), ["Start.html", "README.txt"])
                    self.assertEqual(archive.read("Start.html"), serve.bundle())
                    guide = archive.read("README.txt").decode("utf-8-sig")
                    self.assertIn(system, guide)
                    self.assertIn("Start.html", guide)
                    if system == "Windows":
                        self.assertIn("\r\n", guide)

    def test_no_extra_routes(self):
        for path in ["/api/preview/-1", "/api/preview/6", "/api/goto", "/../README.md", "/.git/config"]:
            self.assertEqual(self.request(path)[0], 404)
        self.assertEqual(self.request("/", host="other")[0], 403)
        self.assertEqual(self.request("/", method="POST")[0], 501)

    def test_path_invariants(self):
        for i, (x,y) in enumerate(serve.SLOTS):
            code, data = self.request(f"/api/preview/{i}")
            self.assertEqual(code, 200)
            result = json.loads(data)
            self.assertEqual(result["slot"], i)
            self.assertEqual(result["xyz"], [x,y,275])
            self.assertGreater(result["clearance"], 0)
            frames = result["frames"]
            self.assertEqual(frames[0], self.demo.paths[0]["frames"][0])
            self.assertLess(math.dist(frames[-1]["points"][-1], result["xyz"]), 1)
            for a,b in zip(frames,frames[1:]):
                self.assertGreater(b["ms"], a["ms"])
                self.assertEqual(len(b["deg"]), 7)
                self.assertLess(math.dist(a["points"][-1], b["points"][-1]), 11)

    @unittest.skipUnless(os.environ.get("PLANNER_ROOT"), "optional local simulation checkout")
    def test_recompute(self):
        self.demo.checkout = Path(os.environ["PLANNER_ROOT"]).resolve()
        for i, expected in enumerate(self.demo.paths):
            code, data = self.request(f"/api/preview/{i}")
            self.assertEqual(code, 200)
            self.assertEqual(json.loads(data), expected)
