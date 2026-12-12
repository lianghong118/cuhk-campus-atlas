"""Export coverage spans from the original ID buffers for the fixed-view map.

Pass the directory containing the local object IDs and corresponding public
tiles. The map images, including the cutaway used by the review view, stay intact.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1] / 'isometric'
tiles = Path(sys.argv[1])
info = json.loads((root / 'manifest.json').read_text())
w, h = info['resolution']
n, stride = info['tileSize'], info['stride']
assert info['objectIds']['6'] == 'cut' and info['camera']['verticalScale'] == 1
ids = np.zeros((h, w), dtype=np.uint16)
for i, j in info['tiles']:
    for kind in ('color', 'bare'):
        name = f'{i}-{j}-{kind}.png'
        assert (tiles / name).read_bytes() == (root / 'tiles' / name).read_bytes()
    x, y = i*stride, j*stride
    ids[y:y+n, x:x+n] = np.asarray(Image.open(tiles / f'{i}-{j}-id.png'))
# ID 0 is empty sky and 6 is the old cut surface.
present = (ids != 0) & (ids != 6)
spans = [np.flatnonzero(np.diff(row, prepend=False, append=False)).tolist() for row in present]
assert sum(sum(b-a for a,b in zip(r[::2],r[1::2])) for r in spans) == present.sum()
data = dict(camera=info['camera'], resolution=[w,h], spans=spans)
(root / 'framing.json').write_text(json.dumps(data, separators=(',', ':'))+'\n')
print(w, h, 'pixels in view', int(present.sum()), 'coverage spans', sum(map(len,spans))//2)
