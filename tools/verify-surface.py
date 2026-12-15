"""Read-only check of stream/surface against the original Blender film export.

Run python3 tools/verify-surface.py [--source-only]. Requires NumPy.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re
import struct
import sys
import zlib

import numpy as np

STREAM = Path(__file__).resolve().parents[1] / "stream"
WIDTH, HEIGHT = 3520, 4096
STRIDE = 8 * 4  # XYZ, UV, normal; never convert the bytes used for comparison.
FACE = np.dtype(f"V{3 * STRIDE}")


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def read_pack(name, meta=None):
    match = re.fullmatch(r"(?:surface/)?[^/]+-([0-9a-f]{12})\.bin\.gz", name)
    check(match, f"{name}: invalid pack filename")
    packed = (STREAM / name).read_bytes()
    digest = hashlib.sha256(packed).hexdigest()
    check(match[1] == digest[:12], f"{name}: filename SHA mismatch, got {digest}")
    if meta is not None:
        check(len(packed) == meta["size"], f"{name}: compressed size mismatch")
        check(meta.get("sha256", digest) == digest, f"{name}: SHA-256 mismatch")
    data = gzip.decompress(packed)
    if meta is not None:
        check(len(data) == meta["bytes"], f"{name}: decompressed size mismatch")
    return memoryview(data)


def split(data):
    check(len(data) >= 4, "missing length prefix")
    end = 4 + struct.unpack_from("<I", data)[0]
    check(end <= len(data), "truncated length-prefixed section")
    return data[4:end], data[end:]


def header(data, width):
    head, body = split(data)
    rows = json.loads(head.tobytes().decode("utf-8"))
    check(isinstance(rows, list) and all(
        isinstance(row, list) and len(row) == width and all(type(i) is int for i in row)
        for row in rows), "invalid header rows")
    return rows, body


def planes(data, count, width):
    return np.frombuffer(data, "u1", count * width).reshape(width, count).T.copy()


class Mesh:
    def __init__(self, batches):
        self.batches = batches
        self.faces = {i: np.empty(b["indices"] // 3, FACE)
                      for i, b in enumerate(batches) if b["family"] == 0}
        self.used = dict.fromkeys(self.faces, 0)

    def add(self, data, bounds=None):
        rows, body = header(data, 3)
        for bid, nv, ni in rows:
            check(0 <= bid < len(self.batches), f"unknown batch {bid}")
            check(0 < nv <= ni <= self.batches[bid]["indices"] and ni % 3 == 0,
                  f"batch {bid}: invalid vertex/index counts")
            size = nv * STRIDE + ni * 4
            check(size <= len(body), f"batch {bid}: truncated mesh")
            block, body = body[:size], body[size:]
            if bid not in self.faces:
                check(bounds is None, f"unexpected non-surface batch {bid}")
                continue

            vertices = planes(block, nv, STRIDE)
            deltas = planes(block[nv * STRIDE:], ni, 4).view("<u4")
            indices = np.cumsum(deltas, dtype=np.uint32)  # wraps as in >>> 0
            check(indices.max() < nv, f"batch {bid}: invalid vertex index")
            if bounds is not None:
                xyz = vertices.view("<f4")[:, :3]
                check(np.all(xyz >= bounds[0]) and np.all(xyz <= bounds[1]),
                      f"batch {bid}: vertex outside cell bounds")

            start = self.used[bid]
            end = start + ni // 3
            check(end <= len(self.faces[bid]), f"batch {bid}: extra faces")
            # Opaque records preserve signed zero, every bit of UV/normal data,
            # corner order and duplicates, independent of local vertex numbering.
            self.faces[bid][start:end] = vertices[indices].reshape(-1, FACE.itemsize).view(FACE).ravel()
            self.used[bid] = end
        check(not body, "unexpected trailing mesh bytes")

    def finish(self, source=None):
        for bid, records in self.faces.items():
            check(self.used[bid] * 3 == self.batches[bid]["indices"],
                  f"batch {bid}: expected {len(records)} faces, got {self.used[bid]}")
            records.sort()
            if source is not None:
                different = np.count_nonzero(records != source.faces[bid])
                check(not different, f"batch {bid}: {different} sorted face records differ")


class Ground:
    def __init__(self):
        self.rgb = np.empty((HEIGHT, WIDTH, 3), np.uint8)
        self.covered = np.zeros((HEIGHT, WIDTH), bool)
        self.pages = 0

    def add(self, data):
        rows, body = header(data, 4)
        for x, y, w, h in rows:
            check(0 <= x < x+w <= WIDTH and 0 <= y < y+h <= HEIGHT,
                  f"invalid page {(x, y, w, h)}")
            region = np.s_[y:y+h, x:x+w]
            check(not self.covered[region].any(), f"overlapping page at {(x, y)}")
            size = w * h * 3
            check(size <= len(body), f"truncated page at {(x, y)}")
            delta = np.frombuffer(body, np.uint8, size).reshape(h, w, 3)
            np.cumsum(delta, axis=1, dtype=np.uint8, out=self.rgb[region])
            self.covered[region] = True
            self.pages += 1
            body = body[size:]
        check(not body, "unexpected trailing page bytes")

    def finish(self, expected):
        missing = self.covered.size - np.count_nonzero(self.covered)
        check(not missing, f"{missing} uncovered pixels")
        digest = hashlib.sha256(self.rgb).hexdigest()
        check(digest == expected, f"RGB8 SHA-256 mismatch, got {digest}")


def original(film):
    mesh = Mesh(film["batches"])
    for i in range(5):
        part = film["parts"][i]
        mesh.add(read_pack(part["file"], part))
    mesh.finish()
    ground = Ground()
    for name in film["tiles"]:
        ground.add(read_pack(name))
    ground.finish(film["texels"])
    terrain = sum(n for i, n in mesh.used.items() if mesh.batches[i]["terrain"])
    total = sum(mesh.used.values())
    print(f"Original parts 0..4: {len(mesh.faces)} family=0 batches, {total} faces "
          f"({terrain} terrain + {total-terrain} other), {ground.pages} pages")
    print(f"{WIDTH}x{HEIGHT} RGB8, each pixel once, SHA-256 {film['texels']}")
    return mesh


def verify(film, source, index):
    check(index["source"] == film["sourceSHA256"], "surface source SHA-256 mismatch")
    check(index.get("texels", film["texels"]) == film["texels"], "surface texels SHA-256 mismatch")
    mesh, ground = Mesh(film["batches"]), Ground()
    seen = set()
    for cell in index["cells"]:
        name = cell["file"]
        check(name.startswith("surface/") and name not in seen, f"invalid or duplicate cell {name}")
        seen.add(name)
        bounds = np.asarray(cell["bounds"], dtype=np.float64)
        check(bounds.shape == (2, 3) and np.isfinite(bounds).all() and
              np.all(bounds[0] <= bounds[1]), f"{name}: invalid bounds")
        try:
            block, pages = split(read_pack(name, cell))
            mesh.add(block, bounds)
            ground.add(pages)
        except (ValueError, OSError, EOFError, zlib.error) as exc:
            raise ValueError(f"{name}: {exc}") from exc
    mesh.finish(source)
    ground.finish(film["texels"])
    print(f"PASS: {len(seen)} cells, {sum(mesh.used.values())} exact ordered-corner faces "
          f"by batch with multiplicity, {ground.pages} pages, {WIDTH*HEIGHT} identical RGB8 pixels once each")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-only", action="store_true", help="check only film parts and ground tiles")
    args = parser.parse_args()
    film = json.loads((STREAM / "film.json").read_bytes())
    check(film["stride"] == STRIDE, "expected 8 float32 values per vertex")
    source = original(film)
    if not args.source_only:
        for name in ("index.json", "walk.json"):
            verify(film, source, json.loads((STREAM / "surface" / name).read_bytes()))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, EOFError, KeyError, IndexError, TypeError, zlib.error) as exc:
        sys.exit(f"FAIL: {exc}")
