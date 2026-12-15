// Read the same streams and run the same decoder used in the live WebGL layer.
// Only requires Node and the checked-in public assets.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),{gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f)),json=f=>JSON.parse(read(f));
const hash=data=>createHash('sha256').update(data).digest('hex');
const scene=json('stream/film.json'),forest=json('blender/forest/manifest.json'),sites=json('blender/native/manifest.json');
const api={TextDecoder,Uint8Array,Blob,Response,DecompressionStream,
  atlasBytes:async file=>{const b=read(file);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}};
vm.runInNewContext(read('atlas-stream.js').toString(),api);
vm.runInNewContext(read('atlas-foundation.js').toString(),api);
function checkGround(){
  const bytes=gunzipSync(read('blender/foundation.gz'));
  assert.equal(bytes.subarray(20,52).toString('hex'),scene.sourceSHA256);
  const data=Uint8Array.from(bytes).buffer,grid=api.decodeAtlasGround(data);
  assert.throws(()=>api.decodeAtlasGround(data.slice(0,-1)),/Ground grid/);
  assert.equal(grid.n,953);assert.equal(grid.sea,-.5);
  for(let i=0;i<grid.n;i++)assert.equal(grid.index(grid.offset(i)),i);
  const lake=vm.runInNewContext(read('osm-context.js').toString()+';osmContext.lake');
  const centroid=lake.reduce(([a,b],[x,y])=>[a+x/lake.length,b+y/lake.length],[0,0]);
  assert(Math.abs(grid.height(...centroid)-6.86)<=.125);
  assert.equal(grid.height(1900,1000),grid.sea);
  assert.equal(grid.height(815,1010),100.75);
  assert(grid.height(-3000,1000)>300);
  assert.equal(hash(read('blender/foothills.jpg')),'3ec3e62fecca6abc6b5bd36f659243e959ac05c971deda6be77cc877cca90947');
  console.log(grid.n**2,'ground samples matched Blender source, survey, grid spacing, hills, lake and harbour');
}
function checkRanges(xyz,raw){
  const {ordered,ranges}=api.filmRegionRanges(xyz,raw);
  let next=0;
  for(const r of ranges){
    assert.equal(r.offset,next*4);assert.equal(r.next,next+r.count);assert.equal(r.count%3,0);
    const [lo,hi]=r.bounds;
    for(let i=next;i<next+r.count;i++)for(let d=0;d<3;d++){
      const pos=xyz[ordered[i]*8+d];
      if(!(pos>=lo[d]&&pos<=hi[d]))throw Error('Face outside regional cell');
    }
    next+=r.count;
  }
  assert.equal(next,raw.length);
  // Compare all oriented faces, including multiplicity, independently of tile order.
  const faces=indices=>{
    const out=new BigUint64Array(indices.length/3);
    for(let k=0,i=0;k<out.length;k++,i+=3)out[k]=(BigInt(indices[i])<<42n)|(BigInt(indices[i+1])<<21n)|BigInt(indices[i+2]);
    return out.sort();
  };
  assert(xyz.length/8<2**21);
  assert.deepEqual(faces(raw),faces(ordered));
  console.log(ranges.length,'regions preserve',next/3,'faces');
}
// Validate every original building triangle, including triangles crossing
// a 48 m footprint bin. Never exclude a nearby vertex from the 86 m gate.
function checkBoxes({xyz,raw},boxes){
  for(let i=0;i<raw.length;i+=3){
    assert(boxes.some(([lo,hi])=>{
      for(let j=i;j<i+3;j++)for(let d=0;d<2;d++){
        const x=xyz[raw[j]*8+d];if(x<lo[d]||x>hi[d])return false;
      }
      return true;
    }),'Uncovered triangle');
  }
}
function checkN3(rows,index){
  const n3=vm.runInNewContext(read('atlas-n3.js').toString()+';atlasN3Early');
  const m=index.models.find(x=>x.model==='B395283134501063A1');
  assert.deepEqual(m.owners,['b84']);
  assert.deepEqual(m.ids,Object.keys(n3.ranges).map(Number));
  const edges=new Map(),roof=n3.cap[2];
  const tri=pts=>{
    for(let i=0;i<3;i++){
      const x=pts[i],y=pts[(i+1)%3];
      if(Math.max(x[2],y[2])<137.671||x.join()===y.join())continue;
      const key=[x.join(),y.join()].sort().join('/');
      edges.set(key,(edges.get(key)||0)+1);
    }
  };
  for(const id of m.ids){
    const {raw,xyz}=rows.get(id);
    for(const [a,b] of n3.ranges[id]){
      assert(a>=0&&b*3<=raw.length&&a<b);
      for(let t=a;t<b;t++){
        const pts=[0,1,2].map(k=>{const j=8*raw[t*3+k];return xyz.slice(j,j+3)});
        assert(pts.every(p=>p[2]<=roof+.0001));
        tri(pts);
      }
    }
  }
  for(let i=0;i<n3.cap.length;i+=9){
    const pts=[0,3,6].map(d=>n3.cap.slice(i+d,i+d+3));
    assert(pts.every(p=>p[2]===roof));tri(pts);
  }
  for(const [edge,n] of edges)assert.equal(n%2,0,'Open roof edge '+edge);
  assert(edges.size>10);
  console.log('N3 lower walls and roof closed above original base');
}
async function checkPriority(original){
  const n3=new Map();
  const index=json('stream/priority/index.json'),used=new Set(),images=new Set();
  assert.equal(index.source,scene.sourceSHA256);
  for(const cell of index.grid){
    assert(cell.file.includes(hash(read('stream/'+cell.file)).slice(0,12)));
    if(cell.walk){
      assert.deepEqual(cell.walk.flatMap(c=>c.ids).sort((a,b)=>a-b),cell.ids.slice().sort((a,b)=>a-b));
      for(const child of cell.walk){
        const bytes=read('stream/'+child.file);
        assert.equal(child.size,bytes.length);
        assert(child.file.includes(hash(bytes).slice(0,12)));
        const decoded=await api.campusBlock(child,scene);
        assert.deepEqual(Array.from(decoded,r=>r.id),child.ids);
        for(const {id,raw,xyz} of decoded){
          const source=original.get(id);assert(child.zones.includes(source.zone));
          assert.equal(hash(xyz),source.positions);assert.equal(hash(raw),source.indices);
        }
      }
    }
    const decoded=await api.campusBlock(cell,scene);
    assert.deepEqual(Array.from(decoded,r=>r.id),cell.ids);
    for(const {id,raw,xyz} of decoded){
      assert(!used.has(id));used.add(id);
      if(index.footprints[id])checkBoxes({xyz,raw},index.footprints[id]);
      if([304,305,306].includes(id))n3.set(id,{xyz,raw});
      const source=original.get(id);
      assert(cell.zones.includes(source.zone));
      assert.equal(hash(xyz),source.positions);assert.equal(hash(raw),source.indices);
    }
  }
  checkN3(n3,index);
  const north=[216.39,707.11];
  const cells=index.grid.filter(c=>c.ids.some(id=>api.filmBatchDistance({...scene.batches[id],footprints:index.footprints[id]},north,86)<=86));
  assert.equal(cells.length,2);
  for(const point of [north,[1143,1332],[815,1010],[586,994]]){
    const rank=c=>Math.min(...c.ids.map(id=>api.filmBatchDistance({...scene.batches[id],footprints:index.footprints[id]},point,86)));
    const chosen=api.filmWalkQueue(index.grid,rank,point);
    const bytes=q=>q.reduce((n,c)=>n+(rank(c)<=86?c.size:0),0);
    assert(bytes(chosen)<=bytes(index.grid));
    assert.deepEqual(Array.from(chosen.flatMap(c=>c.ids)).sort((a,b)=>a-b),[...used].sort((a,b)=>a-b));
  }
  assert.equal(used.size,original.size);
  for(const set of index.sets){
    const bytes=read(set.file);
    assert(set.file.includes(hash(bytes).slice(0,12)));
    let p=0;
    for(const id of set.ids){
      const b=scene.batches[id];
      assert(!images.has(b.file));images.add(b.file);
      assert.equal(hash(bytes.subarray(p,p+b.bytes)),b.sha256);
      p+=b.bytes;
    }
    assert.equal(p,bytes.length);
  }
  const hd=json('isometric/orbit-assets/hd-index.json');
  for(const m of index.models){
    assert(m.owners.length&&m.z[1]>m.z[0]);
    if(m.only){
      assert.deepEqual(m.owners,['b6']);assert.equal(m.only,407*3);
      assert(m.only<scene.batches[m.ids[0]].indices);continue;
    }
    assert.deepEqual(m.ids.map(i=>scene.batches[i].sha256),hd.models.find(x=>x.id===m.model).parts.map(p=>p.texture.sha256));
  }
  for(const [x,y,z] of [[1202,1441,0],[220,705,1],[440,1200,2],[1400,1310,3],[775,1074,4]]){
    assert.deepEqual(Array.from(api.filmZones(scene,x,y)),[z]);
    assert(api.filmZones(scene,x,y,86).includes(z));
  }
  const route=api.filmCorridor(scene,[{x:220,y:705},{x:1202,y:1441}]);
  assert(route.zones.has(0)&&route.zones.has(1));
  assert([...route.distances.values()].some(d=>d===0));
  console.log(used.size,'identical vertex/index buffers,',images.size,'identical source images,',index.models.length,'period links, 5 ground zones');
}
async function checkSurfaceCells(name){
  const cells=json('stream/surface/'+name),ids=new Set(),decoder=api.surfaceDecoder(scene);
  assert.equal(cells.source,scene.sourceSHA256);assert.equal(cells.texels,scene.texels);
  const counts=scene.batches.map(()=>0),atlas=Buffer.alloc(3520*4096*3);
  let size=0;
  for(const cell of cells.cells){
    assert(!ids.has(cell.key));ids.add(cell.key);
    const data=read('stream/'+cell.file);
    assert.equal(data.length,cell.size);assert(cell.file.includes(hash(data).slice(0,12)));
    const {rows,pages}=await decoder.load(cell);
    for(const {id,batch,xyz,raw} of rows){
      assert.equal(batch.family,0);counts[id]+=raw.length;
      for(let i=0;i<xyz.length;i+=8)for(let j=0;j<3;j++){
        assert(xyz[i+j]>=cell.bounds[0][j]&&xyz[i+j]<=cell.bounds[1][j]);
      }
    }
    for(const {x,y,w,h,pixels} of pages){
      size+=pixels.length;
      for(let j=0;j<h;j++)atlas.set(pixels.subarray(j*w*3,(j+1)*w*3),((y+j)*3520+x)*3);
    }
  }
  decoder.close();
  assert.deepEqual(counts,scene.batches.map(b=>b.family===0?b.indices:0));
  assert.equal(size,atlas.length);assert.equal(hash(atlas),scene.texels);
  const bad=cells.cells[0],bytes=Uint8Array.from(read('stream/'+bad.file)).buffer;
  await assert.rejects(api.decodeSurfaceCell(bytes,{...bad,bytes:bad.bytes+1},scene),/Incomplete surface/);
  console.log(ids.size,'surface cells decoded by the browser loader, page hash, bounds and index totals match');
}
function checkMaterialLevels(){
  const index=json('stream/mips/index.json');
  assert.equal(index.source,scene.sourceSHA256);
  const files=new Map(scene.batches.filter(b=>b.building&&b.file).map(b=>[b.file,b.sha256]));
  assert.equal(index.images,hash([...files.values()].join('')));
  const first=new Set(),details=new Set();
  for(const pack of [index.first,...index.packs]){
    const compressed=read('stream/mips/'+pack.file),raw=gunzipSync(compressed);
    assert(pack.file.includes(hash(compressed).slice(0,12)));
    assert.equal(pack.size,compressed.length);assert.equal(pack.sha256,hash(raw));
    let expected=0;
    for(const [id,level] of pack.items){
      const b=scene.batches[id],set=pack===index.first?first:details;
      assert(files.has(b.file)&&!set.has(b.file));set.add(b.file);
      assert(Number.isInteger(level)&&level>=0&&level<=Math.log2(Math.max(...b.size)));
      expected+=4*Math.max(1,b.size[0]>>level)*Math.max(1,b.size[1]>>level);
    }
    assert.equal(pack.bytes,expected);assert.equal(raw.length,expected);
  }
  assert.deepEqual(first,new Set(files.keys()));
  for(const group of index.sets){
    const bytes=read(group.file);
    assert(group.file.includes(hash(bytes).slice(0,12)));assert.equal(bytes.length,group.size);
    let offset=0;
    for(const id of group.ids){
      const b=scene.batches[id];
      assert(files.has(b.file)&&!details.has(b.file));details.add(b.file);
      assert.equal(hash(bytes.subarray(offset,offset+b.bytes)),b.sha256);offset+=b.bytes;
    }
    assert.equal(offset,bytes.length);
  }
  console.log(first.size,'native first levels,',index.first.size,'bytes,',index.packs.length,'detail packs');
}
async function test(){
  checkMaterialLevels();
  checkGround();
  await checkSurfaceCells('index.json');await checkSurfaceCells('walk.json');
  const overview=json('stream/surface/index.json'),walk=json('stream/surface/walk.json');
  assert.equal(api.filmSmallerGrid(overview,walk,[216.39,707.11]),true);
  assert.equal(api.filmSmallerGrid(walk,overview,[216.39,707.11]),false);
  assert.equal(api.filmSmallerGrid(overview,walk,[-2000,-2000]),false);
  const point=[216.39,707.11];
  api.isSecureContext=true;
  const cache=new Set();
  api.caches={open:async()=>({match:async key=>cache.has(key)})};
  assert(!await api.filmCachedGround(overview.cells,point));
  for(const cell of overview.cells)if(api.filmDistance(cell.bounds,point)<=86)cache.add('stream/'+cell.file);
  assert(await api.filmCachedGround(overview.cells,point));
  api.caches={open:async()=>{throw Error('Unavailable')}};
  assert(!await api.filmCachedGround(overview.cells,point));
  assert.equal(scene.sourceSHA256,forest.sourceSHA256);
  assert.equal(scene.sourceSHA256,sites.sourceSHA256);
  assert.equal(scene.stride,32);assert.equal(scene.parts.length,6);
  const counts=scene.batches.map(()=>0),original=new Map();
  for(const part of scene.parts){
    const bytes=read('stream/'+part.file);
    assert.equal(hash(bytes),part.sha256);assert.equal(bytes.length,part.size);
    for(const {id,raw,xyz} of await api.campusBlock(part,scene)){
      counts[id]+=raw.length;
      if(scene.batches[id].building)original.set(id,{zone:scene.parts.indexOf(part),positions:hash(xyz),indices:hash(raw)});
      if(scene.batches[id].family===3&&!scene.batches[id].water)checkRanges(xyz,raw);
      assert.equal(xyz.length%8,0);
      for(const value of xyz)assert(Number.isFinite(value));
    }
  }
  await checkPriority(original);
  assert.deepEqual(counts,scene.batches.map(b=>b.indices));
  assert.equal(counts.reduce((a,b)=>a+b)/3,scene.triangles);
  const pixels=Buffer.alloc(3520*4096*3);
  let size=0;
  for(const file of scene.tiles){
    assert(file.includes(hash(read('stream/'+file)).slice(0,12)));
    for(const page of await api.filmGroundPages(file)){
      const {x,y,w,h}=page;
      size+=page.pixels.length;
      assert(x>=0&&y>=0&&x+w<=3520&&y+h<=4096);
      for(let j=0;j<h;j++)pixels.set(page.pixels.subarray(j*w*3,(j+1)*w*3),((y+j)*3520+x)*3);
    }
  }
  assert.equal(pixels.length,size);assert.equal(hash(pixels),scene.texels);
  for(const b of scene.batches)if(b.file&&!b.terrain){
    const bytes=read(b.file);assert.equal(hash(bytes),b.sha256,b.file);assert.equal(bytes.length,b.bytes);
  }
  const models=forest.packs.flatMap(pack=>{
    const buf=read('blender/forest/'+pack.file);
    assert.equal(hash(buf),pack.sha256);assert.equal(gunzipSync(buf).length,pack.bytes);
    return pack.models;
  });
  assert.equal(models.length,forest.meshes);
  assert.equal(models.reduce((a,m)=>a+m.instances,0),forest.instances);
  assert.equal(models.reduce((a,m)=>a+m.instances*m.triangles,0),forest.triangles);
  assert.equal(scene.objects+forest.instances+sites.groups.reduce((a,g)=>a+g.objects,0),18875);
  const triangles=scene.triangles+forest.triangles+sites.groups.reduce((a,g)=>a+g.triangles,0);
  assert.equal(triangles,28070463);
  const ways=read('atlas-paving.js').toString().match(/[a-z]+-[0-9a-f]{12}\.bin\.gz/g);
  assert.equal(ways.length,3);let y=0,height;
  for(const file of ways){
    const bytes=read('blender/paving/'+file);
    assert(file.includes(hash(bytes).slice(0,12)));
    const surf=gunzipSync(bytes),W=surf.readUInt32LE(8),rows=surf.readUInt32LE(20);
    assert.equal(surf.readUInt32LE(16),y);
    assert.equal(surf.length,24+(y?0:300*344*2)+W*rows*4);
    height=surf.readUInt32LE(12);y+=rows;
  }
  assert.equal(y,height);
  console.log(triangles,'original triangles,',forest.instances,'plants,',scene.batches.filter(b=>b.file&&!b.terrain).length,'image assignments and',size/3,'RGB ground texels verified.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
