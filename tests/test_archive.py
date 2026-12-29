"""Integration checks against the local recording export, with no hardware."""
import os
from pathlib import Path
import unittest

from aiohttp.test_utils import AioHTTPTestCase
from panel import create_app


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
            if key == "right_01":
                self.assertEqual(item["offline_checks"], "review")
                self.assertIn("collision", item["review_reasons"])
                self.assertEqual(indices["landmarks"]["start"]+indices["close"]["index"][50], 1719)
            res = await self.client.get(f"/archive/{side}/{key}",
                                        headers={**self.headers, "Range": "bytes=0-31"})
            self.assertEqual(res.status, 206)
            with (Path(os.environ["WUJI_TEMPLATES"])/side/key/"evidence.mp4").open("rb") as f:
                self.assertEqual(await res.read(), f.read(32))

    async def test_selection_is_not_a_command(self):
        headers = {**self.headers, "Origin": "http://127.0.0.1:28960"}
        async with self.client.ws_connect("/control", headers=headers) as ws:
            snap = await ws.receive_json()
            await self.client.get("/archive", headers=headers)
            await ws.send_json(dict(id=1, side="left", step=1, key="w"))
            self.assertEqual((await ws.receive_json())["right"], snap["right"])
