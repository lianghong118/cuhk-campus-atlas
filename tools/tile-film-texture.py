"""Encode the original packed RGB texels into independently fetchable pages.
No colour or size transformation. Each texel appears exactly once.
Run with Python, Pillow and NumPy following export-film.py.
"""
from pathlib import Path
import numpy as np, gzip, json, struct, hashlib
from PIL import Image
D=Path(__file__).resolve().parents[1]/'stream'
m=json.loads((D/'film.json').read_text())
img=Image.open(D/'campus-albedo.png')
assert img.mode=='RGB'
src=np.asarray(img)
H,W,_=src.shape
tile=128
rows=[[] for _ in range(5)]
blocks=[bytearray() for _ in rows]
taken=set()
for i in [0,4,1,2,3]:
    buf=gzip.decompress((D/m['parts'][i]['file']).read_bytes())
    off=4+struct.unpack('<I',buf[:4])[0]
    for bid,n,v in json.loads(buf[4:off]):
        if m['batches'][bid]['terrain']:
            verts=np.frombuffer(buf,'u1',n*32,offset=off).reshape(32,n).T.copy().view('<f4')
            uv=np.floor(verts[:,3:5]*[W,H]/tile).astype('i4')
            for x,y in set(map(tuple,uv.tolist())):
                for col in range(x-1,x+2):
                    for row in range(y-1,y+2):
                        key=(col*tile,row*tile)
                        if min(key)<0 or key[0]>=W or key[1]>=H or key in taken:continue
                        taken.add(key)
                        a,b=key
                        pix=src[b:b+tile,a:a+tile]
                        encoded=np.diff(pix,axis=1,prepend=np.zeros_like(pix[:,:1]))
                        assert np.array_equal(np.cumsum(encoded,axis=1,dtype='u1'),pix)
                        blocks[i].extend(encoded.tobytes())
                        rows[i].append([a,b,pix.shape[1],pix.shape[0]])
        off+=n*32+v*4
for a in range(0,W,tile):
    for b in range(0,H,tile):
        if (a,b) in taken:continue
        pix=src[b:b+tile,a:a+tile]
        blocks[3].extend(np.diff(pix,axis=1,prepend=np.zeros_like(pix[:,:1])).tobytes())
        rows[3].append([a,b,pix.shape[1],pix.shape[0]])
assert sum(map(len,blocks))==src.size
m['texels']=hashlib.sha256(src.tobytes()).hexdigest()
m['tiles']=[]
for i,block in enumerate(blocks):
    head=json.dumps(rows[i],separators=(',',':')).encode()
    data=gzip.compress(struct.pack('<I',len(head))+head+block,compresslevel=5,mtime=0)
    file='ground-%d-'%i+hashlib.sha256(data).hexdigest()[:12]+'.bin.gz'
    print(file,len(data))
    (D/file).write_bytes(data)
    m['tiles'].append(file)
(D/'film.json').write_text(json.dumps(m,separators=(',',':'))+'\n')
