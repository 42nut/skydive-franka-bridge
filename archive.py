"""Read-only browser adapter for a local, prevalidated recording export."""
import json
import math
from pathlib import Path

from aiohttp import web


def load_archive(root):
    root = Path(root).resolve()
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    names = [f"finger{f}_joint{j}" for f in range(1, 6) for j in range(1, 5)]
    if (manifest["schema"], manifest["fps"], manifest["joints"]) != (1, 30, names):
        raise ValueError("Unsupported pose archive")
    items, movies = [], {}
    for entry in manifest["templates"]:
        side, key, n = entry["side"], entry["id"], entry["frames"]
        if side not in ("left", "right") or not key.replace("_", "").isalnum():
            raise ValueError("Invalid recording identifier")
        folder = (root / side / key).resolve()
        movie = (folder / "evidence.mp4").resolve()
        if not movie.is_relative_to(root) or not movie.is_file() or (side, key) in movies:
            raise ValueError("Missing or ambiguous recording")
        rows = json.loads((folder / "preview.json").read_text())
        marks = rows["landmarks"]
        stages = ["start", "pregrasp", "closed", "grasp", "release_start", "release", "end"]
        if marks["end"]-marks["start"]+1 != n or any(
                marks[a] >= marks[b] for a, b in zip(stages, stages[1:])):
            raise ValueError("Inconsistent phase markers")
        for field, size in (("q", 20), ("xyz_mm", 3)):
            if len(rows[field]) != n or any(len(q) != size or not all(map(math.isfinite, q))
                                            for q in rows[field]):
                raise ValueError("Invalid frame data")
        if len(rows["limit"]) != n or len(rows["collision"]) != n:
            raise ValueError("Missing frame flags")
        for phase, a, b in (("close", "pregrasp", "closed"), ("release", "release_start", "release")):
            segment = rows[phase]
            idx, p = segment["index"], segment["progress"]
            if (len(idx) != 101 or not all(type(i) is int for i in idx) or idx != sorted(idx)
                    or idx[0] != segment["offset"] or idx[0] != marks[a]-marks["start"]
                    or idx[-1] != marks[b]-marks["start"] or len(p) != idx[-1]-idx[0]+1
                    or p[0] != 0 or p[-1] != 1 or not all(map(math.isfinite, p)) or p != sorted(p)):
                raise ValueError("Inconsistent progress mapping")
        movies[side, key] = movie
        items.append(dict(entry, rows=rows, hardware_enabled=False))
    return items, movies


def attach_archive(app, root):
    items, movies = load_archive(root) if root else ([], {})

    async def catalogue(request):
        return web.json_response(items, headers={"Cache-Control": "no-store"})

    async def movie(request):
        path = movies.get((request.match_info["side"], request.match_info["key"]))
        if path is None:
            raise web.HTTPNotFound()
        return web.FileResponse(path, headers={"Cache-Control": "no-store"})

    app.add_routes([web.get("/archive", catalogue), web.get("/archive/{side}/{key}", movie)])
