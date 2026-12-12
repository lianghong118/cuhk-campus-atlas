"""Run in Blender with the Atlas .blend open. Never include buildings in the ground layer."""
import gzip
import hashlib
import json
import struct
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
digest = hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()
assert digest == json.loads((ROOT / 'stream/film.json').read_text())['sourceSHA256']
graph = bpy.context.evaluated_depsgraph_get()


def surface(prefix):
    obj, = [o for o in bpy.context.scene.objects if o.name.startswith(prefix)]
    assert obj.matrix_world.is_identity
    return obj.evaluated_get(graph)


campus, hills, lake, sea = map(surface, ['Campus DTM •', 'Pat Sin Leng •', 'Weiyuan •', 'Tolo Harbour •'])
datum = float(sea.data.vertices[0].co.z)
assert all(v.co.z == datum for v in sea.data.vertices)
# Near grid has 5 m spacing. The outside shares its boundary vertices.
# Both axes have identical spacing, centred on the map, east and SOUTH positive.
outer, inner, wide, fine = 196, 560, 64, 5
edge = inner * fine // 2
axis = list(range(-edge-outer*wide, -edge, wide)) + list(range(-edge, edge, fine)) + list(range(edge, edge+outer*wide+1, wide))
n = len(axis)
grid = np.empty((n, n), dtype='<i2')
sources = dict.fromkeys(['campus', 'lake', 'sea', 'region'], 0)
down = (0., 0., -1.)
for j, dy in enumerate(axis):
    y = 1000 + dy
    for i, dx in enumerate(axis):
        x = 800 + dx
        start = (x, -y, 1200.)
        layers = [(hills, 'region')]
        if abs(dx) <= edge and abs(dy) <= edge:
            layers = [(lake, 'lake'), (campus, 'campus')] + layers
        z, name = datum, 'sea'
        for obj, key in layers:
            hit, pos, _, _ = obj.ray_cast(start, down)
            if hit and pos.z > datum:
                z, name = pos.z, key
                break
        sources[name] += 1
        grid[j,i] = round(z * 4)

assert min(sources.values()) > 0
# Lossless delta coding after 0.25 m quantization. Header includes Blender SHA.
delta = np.diff(grid, axis=1, prepend=np.zeros((n, 1), dtype='<i2')).astype('<i2')
raw = struct.pack('<4s4H2hf32s', b'CUH1', outer, inner, wide, fine, 800, 1000, datum, bytes.fromhex(digest))
raw += delta.view(np.uint8).reshape(-1,2).T.tobytes()
out = ROOT / 'blender/foundation.gz'
out.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
print('Blender ground', n, n, sources, 'mPD', grid.min()/4, grid.max()/4, 'bytes', out.stat().st_size)
