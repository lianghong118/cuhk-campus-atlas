"""From the validated Blender project. Run in background with --python-exit-code 1.
No modifier, decimation, resampling or model substitution. Private source paths,
custom metadata, and unrelated objects are never included in the public packs.
"""
from pathlib import Path
import bpy, json, gzip, struct, hashlib, sys
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'stream'
src=ROOT/'isometric/orbit-assets'
hd=json.loads((src/'hd-index.json').read_text())
known={p['texture']['sha256']:p['texture']['file'] for m in hd['models'] for p in m['parts']}
prior=json.loads((ROOT/'blender/region.json').read_text())
def sha(x):return hashlib.sha256(x).hexdigest()
assert sha(Path(bpy.data.filepath).read_bytes())==prior['sourceSHA256']
AXIS=[[1202,1441],[1207,1407],[1158,1356],[1007,1275],[982,1257],[907,1161],[846,1154],[775,1074],[802,1024],[694,1017],[573,1000]]
RADIUS=160
def zone(centers):
    x, y = centers.T
    near = np.zeros(len(x), bool)
    for (u,v),(s,t) in zip(AXIS, AXIS[1:]):
        dx, dy = s-u, t-v
        f = np.clip(((x-u)*dx + (y-v)*dy)/(dx*dx+dy*dy), 0, 1)
        near |= (x-u-dx*f)**2+(y-v-dy*f)**2 < RADIUS**2
    # Remaining pieces can download concurrently. No clipping at boundaries.
    return np.where(near, np.where((x-1178)**2+(y-1397)**2<192**2,0,4), np.where(y<905, 1, np.where(x<855, 2, 3)))


def planes(values):
    return np.ascontiguousarray(values).view('u1').reshape(len(values),-1).T.tobytes()


def attr(seq,name,n,dtype='f'):
    a=np.empty(len(seq)*n,dtype)
    seq.foreach_get(name,a)
    return a.reshape(-1,n)
def pack(rows,body,name):
    header=json.dumps(rows,separators=(',',':')).encode()
    data=struct.pack('<I',len(header))+header+body
    z=gzip.compress(data,compresslevel=5,mtime=0)
    assert gzip.decompress(z)==data
    file=name+'-'+sha(z)[:12]+'.bin.gz'
    (OUT/file).write_bytes(z)
    print(file,len(z),flush=True)
    return dict(file=file,size=len(z),bytes=len(data),sha256=sha(z))
def surface(mat):
    s=mat.node_tree.nodes.get('Principled BSDF')
    key=mat.name
    info={'base':list(s.inputs['Base Color'].default_value[:3]),'roughness':s.inputs['Roughness'].default_value}
    if key.startswith('WATER'):
        info['water']=True
    if mat.get('source_file'):
        img=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
        data=img.packed_file.data
        digest=sha(data)
        if digest in known:
            assert sha((src/known[digest]).read_bytes())==digest
            file='isometric/orbit-assets/'+known[digest]
        else:
            assert img.name in ['campus-albedo.png','coast.png']+['sheet-%d.webp'%n for n in range(33,44)]
            file='stream/'+img.name
            (ROOT/file).write_bytes(data)
        info.update(file=file,bytes=len(data),sha256=digest,size=list(img.size))
    return info
def build():
    meta=dict(version=2,stride=32,axis=AXIS,radius=RADIUS,entry=[1178,1397,192],
              sourceSHA256=prior['sourceSHA256'],cameras=prior['cameras'],batches=[])
    blocks=[bytearray() for _ in range(6)]
    headers=[[] for _ in blocks]
    objects=triangles=0
    for co in bpy.context.scene.collection.children:
        if co.name[:2] not in ('01','02','03'):continue
        for o in co.objects:
            if o.type!='MESH' or o.hide_render or o.name.startswith('Weiyuan'):continue
            assert np.allclose(np.array(o.matrix_world),np.eye(4))
            me=o.data
            region=o.name.startswith(('Pat Sin','Tolo Harbour'))
            objects+=1
            p=attr(me.vertices,'co',3)
            p[:,1]*=-1
            normals=attr(me.vertices,'normal',3)
            normals[:,1]*=-1
            tri=attr(me.loop_triangles,'vertices',3,'i')
            material=attr(me.loop_triangles,'material_index',1,'i')[:,0]
            triangles+=len(tri)
            uv=np.zeros((len(p),2),np.float32)
            if me.uv_layers.active:
                ids=attr(me.loops,'vertex_index',1,'i').ravel()
                st=attr(me.uv_layers.active.data,'uv',2)
                uv[ids]=st
                assert np.array_equal(uv[ids],st)
                uv[:,1]=1-uv[:,1]
            vertex=np.column_stack((p,uv,normals)).astype('<f4')
            assert np.isfinite(vertex).all()
            ground=co.name.startswith('03') and not region
            terrain=o.name.startswith('Campus DTM')
            for im,mat in enumerate(me.materials):
                faces=tri[material==im][:,[0,2,1]]
                if not len(faces):continue
                record=surface(mat)
                record.update(family=3 if region else 0 if ground else 1,building=not region and not ground,
                              terrain=terrain,indices=int(faces.size))
                id=len(meta['batches'])
                meta['batches'].append(record)
                if region:zones=np.full(len(faces),5)
                elif not ground:zones=np.full(len(faces),zone(p[faces,:2].mean(axis=(0,1))[None,:])[0])
                else:zones=zone(p[faces,:2].mean(1))
                for i in np.unique(zones):
                    order=faces[zones==i].ravel()
                    keys,rev=np.unique(order,return_inverse=True)
                    v=vertex[keys]
                    idx=rev.astype('<i4').ravel()
                    assert np.array_equal(v[idx].view('u1'),vertex[order].view('u1'))
                    if not region and not ground:record['bounds']=[v[:,:3].min(0).tolist(),v[:,:3].max(0).tolist()]
                    headers[i].append([id,len(v),len(idx)])
                    blocks[i].extend(planes(v))
                    blocks[i].extend(planes(np.diff(idx,prepend=np.int32(0))))
            print(o.name,len(tri),flush=True) if ground or region else None
    assert triangles==181320+15775+3660080-65
    meta.update(objects=objects,triangles=triangles)
    meta['parts']=[pack(h,b,'film-'+str(i)) for i,(h,b) in enumerate(zip(headers,blocks))]
    (OUT/'film.json').write_text(json.dumps(meta,separators=(',',':'))+'\n')
    print('Matched',objects,triangles,len(meta['batches']),flush=True)
build()
