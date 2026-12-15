"""Repartition the five original Blender ground zones into exact mesh + texel cells.
Run after tools/build-priority.cjs. All inputs are checked-in public exports.
"""
import argparse, gzip, hashlib, json, struct
from pathlib import Path
from collections import defaultdict
import numpy as np

base = Path(__file__).resolve().parents[1] / 'stream'
out = base / 'surface'
out.mkdir(exist_ok=True)
film = json.loads((base/'film.json').read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
def pack(rows):
    data = json.dumps(rows, separators=(',', ':')).encode()
    return struct.pack('<I', len(data)) + data

def read(file):
    buf = (base/file).read_bytes()
    assert sha(buf)[:12] in file
    buf = gzip.decompress(buf)
    start = struct.unpack_from('<I', buf)[0]+4
    return buf, start, json.loads(buf[4:start])

# The original affine ground UVs give a unique cell for every triangle
# centroid, including non-textured curbs. Never cut a face on the boundary.
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--walk', action='store_true', help='build the smaller cold walk cells, retaining the overview')
walk = parser.parse_args().walk
size = 256 if walk else 512
width, height = 3520, 4096
cols, rows = (width+size-1)//size, height//size
def key(x,y):
    return np.clip(x//size,0,cols-1).astype('i4') + cols*np.clip(y//size,0,rows-1).astype('i4')
cells = defaultdict(lambda: defaultdict(list))
for part in film['parts'][:5]:
    data,pos,head = read(part['file'])
    for idx,n,l in head:
        verts = np.frombuffer(data,'u1',32*n,pos).reshape(32,n).T.copy().view('<f4')
        pos += n*32
        raw = np.frombuffer(data,'u1',4*l,pos).reshape(4,l).T.copy().view('<u4')
        pos += 4*l
        if film['batches'][idx]['family']!=0:
            continue
        faces = np.cumsum(raw,dtype='<u4').reshape(-1,3)
        uv = verts[:,:2].astype('f8')*[2.06196304,2.06220631]+[98.29853,-18.35394]
        if film['batches'][idx]['terrain']:
            assert np.max(np.abs(verts[:,3:5]*[width,height]-uv))<.005
        tags = key(*uv[faces].mean(1).T)
        for k in np.unique(tags):
            seq = faces[tags==k].ravel()
            ids,order = np.unique(seq,return_inverse=True)
            v = verts[ids]
            assert np.array_equal(v[order].view('u1'),verts[seq].view('u1'))
            cells[int(k)][idx].append((v,order))
    assert pos==len(data)
pages = defaultdict(list)
for file in film['tiles']:
    data,pos,head = read(file)
    for x,y,w,h in head:
        k = x//size + cols*(y//size)
        assert (x+w-1)//size==x//size and (y+h-1)//size==y//size
        # Store unused ocean tiles once, with the closest tile containing land.
        if k not in cells:
            k = min(cells,key=lambda j:(j%cols-k%cols)**2+(j//cols-k//cols)**2)
        pages[k].append(([x,y,w,h],data[pos:pos+3*w*h]))
        pos+=3*w*h
    assert pos==len(data)
def encode(a):
    return a.view('u1').reshape(len(a),-1).T.tobytes()
manifest = dict(source=film['sourceSHA256'],texels=film['texels'],cells=[])
for k,items in sorted(cells.items()):
    head,blocks = [],[]
    lo = np.full(3,np.inf)
    hi = -lo
    for idx,parts in sorted(items.items()):
        offset,faces = 0,[]
        for v,f in parts:
            faces.append(f+offset)
            offset+=len(v)
        v = np.concatenate([v for v,f in parts])
        lo=np.minimum(lo,v[:,:3].min(0))
        hi=np.maximum(hi,v[:,:3].max(0))
        seq=np.concatenate(faces).astype('<i4')
        head.append([idx,len(v),len(seq)])
        blocks.extend([encode(v),encode(np.diff(seq,prepend=np.int32(0)))])
    mesh=pack(head)+b''.join(blocks)
    tex=pack([r for r,b in pages[k]])+b''.join(b for r,b in pages[k])
    data=struct.pack('<I',len(mesh))+mesh+tex
    buf=gzip.compress(data,compresslevel=6,mtime=0)
    file='surface/%02d-%s.bin.gz'%(k,sha(buf)[:12])
    (base/file).write_bytes(buf)
    u,v=k%cols*size,k//cols*size
    manifest['cells'].append(dict(key=k,file=file,size=len(buf),bytes=len(data),bounds=[lo.tolist(),hi.tolist()],
        uv=[u/width,v/height,min(1,(u+size)/width),(v+size)/height]))
(out/('walk.json' if walk else 'index.json')).write_bytes(pack(manifest)[4:]+b'\n')
print(len(cells),'cells',sum(c['size'] for c in manifest['cells']),'bytes')
