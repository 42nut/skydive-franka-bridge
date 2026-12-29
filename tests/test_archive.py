"""Integration checks against the local recording export, with no hardware."""
import json
import os
from pathlib import Path
import unittest

from aiohttp.test_utils import AioHTTPTestCase
from panel import create_app
from archive import review_intervals


class Archive(AioHTTPTestCase):
    headers = {"Host": "127.0.0.1:28960"}

    async def get_application(self):
        return create_app(templates=os.environ.get("WUJI_TEMPLATES"))

    async def test_unknown_video(self):
        for path in ("/archive/left/right_01", "/archive/right/no_such_template"):
            res = await self.client.get(path, headers=self.headers)
            self.assertEqual(res.status, 404)

    @unittest.skipUnless(os.environ.get("WUJI_TEMPLATES"), "Requires a recording export")
    async def test_recordings(self):
        data = await (await self.client.get("/archive", headers=self.headers)).json()
        self.assertTrue(data)
        for item in data:
            self.assertFalse(item["hardware_enabled"])
            key = item["id"]
            side = item["side"]
            indices = item["rows"]
            self.assertEqual(len(indices["q"]), item["frames"])
            if (Path(os.environ["WUJI_TEMPLATES"])/"review.json").is_file():
                self.assertTrue(item["checks"])
                self.assertEqual(item["checks"]["library"]["state"]["frames"], sum(indices["collision"]))
                if key == "right_01":
                    for source in ("library", "retarget"):
                        self.assertEqual(item["checks"][source]["state"]["frames"], 204)
                        self.assertEqual(item["checks"][source]["action"]["intervals"], [[1625, 1711]])
                if key in ("l05_ep06", "r03_ep06"):
                    self.assertEqual(item["open_frame"], 839 if side == "left" else 1970)
            if key == "right_01":
                self.assertEqual(item["offline_checks"], "review")
                self.assertIn("collision", item["review_reasons"])
                self.assertEqual(indices["landmarks"]["start"]+indices["close"]["index"][50], 1719)
            res = await self.client.get(f"/archive/{side}/{key}",
                                        headers={**self.headers, "Range": "bytes=0-31"})
            self.assertEqual(res.status, 206)
            with (Path(os.environ["WUJI_TEMPLATES"])/side/key/"evidence.mp4").open("rb") as f:
                self.assertEqual(await res.read(), f.read(32))

    @unittest.skipUnless(os.environ.get("WUJI_TEMPLATES"), "Requires a recording export")
    async def test_review_binding(self):
        folder = Path(os.environ["WUJI_TEMPLATES"])
        if not (folder/"review.json").exists():
            self.skipTest("No device review")
        report = json.loads((folder/"review.json").read_text())
        preview = (folder/"right/right_01/preview.json").read_bytes()
        rows = json.loads(preview)
        with self.assertRaises(ValueError):
            review_intervals(report, "right", "right_01", preview+b" ", rows)
        hit = report["right"]["retarget"]["clips"]["right_01"]["state"]
        hit["intervals"][0][0] -= 1
        with self.assertRaises(ValueError):
            review_intervals(report, "right", "right_01", preview, rows)

    async def test_selection_is_not_a_command(self):
        headers = {**self.headers, "Origin": "http://127.0.0.1:28960"}
        async with self.client.ws_connect("/control", headers=headers) as ws:
            snap = await ws.receive_json()
            await self.client.get("/archive", headers=headers)
            await ws.send_json(dict(id=1, side="left", step=1, key="w"))
            self.assertEqual((await ws.receive_json())["right"], snap["right"])
