// Repackage whole Blender batches without touching even the order of their bytes.
// Run after export-film.py. The six original zones remain a standalone fallback.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),z=require('node:zlib');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const hash=b=>createHash('sha256').update(b).digest('hex');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p)),json=p=>JSON.parse(read(p));
const scene=json('stream/film.json'),hd=json('isometric/orbit-assets/hd-index.json'),iso=json('isometric/manifest.json');
const atlas=vm.runInNewContext(read('atlas-data.js').toString()+';atlasData');
const output=path.join(__dirname,'../stream/priority');
const check=process.argv.includes('--check');
if(!check)fs.mkdirSync(output,{recursive:true});
function write(file,data){
  const p=path.join(output,file);
  if(check)assert.deepEqual(hash(fs.readFileSync(p)),hash(data),file);
  else fs.writeFileSync(p,data);
}
const owners=new Map();
for(const b of atlas.buildings){
  const link=iso.atlasAssignments[b.code+'-'+b.id]||iso.atlasAssignments[b.code];
  for(const id of link?.models||[]){
    if(!owners.has(id))owners.set(id,[]);
    owners.get(id).push(b.id);
  }
}
const rows=new Map();
for(const meta of scene.parts.slice(0,5)){
  const bytes=read('stream/'+meta.file);
  assert.equal(hash(bytes),meta.sha256);
  const src=z.gunzipSync(bytes);
  let pos=4+src.readUInt32LE();
  for(const header of JSON.parse(src.subarray(4,pos))){
    const [id,n,l]=header,end=pos+n*scene.stride+l*4;
    if(scene.batches[id].building){
      assert(!rows.has(id));assert.equal(scene.batches[id].indices,l);
      rows.set(id,{header,zone:scene.parts.indexOf(meta),data:src.subarray(pos,end)});
    }
    pos=end;
  }
  assert.equal(pos,src.length);
}
const cells=new Map(),models=[];
function add(ids,bounds,model,only){
  const [a,b]=bounds,x=Math.floor((a[0]+b[0])/640),y=Math.floor((a[1]+b[1])/640),k=x+'-'+y;
  if(!cells.has(k))cells.set(k,{ids:[],x,y});
  cells.get(k).ids.push(...ids);
  if(owners.has(model))models.push({model,ids,owners:owners.get(model),z:[a[2],b[2]],only});
}
// The source Blender collection stores one object per HD part. Verify *every*
// material AND its index count before assigning an archive ID. Filenames repeat.
let i=0;
for(const model of hd.models){
  const ids=model.parts.map(p=>{
    const b=scene.batches[i];
    assert.equal(b.sha256,p.texture.sha256);assert.equal(b.indices,p.indices);
    return i++;
  });
  add(ids,model.bounds,model.id);
}
for(;i<scene.batches.length;i++){
  const b=scene.batches[i];
  if(!b.building)continue;
  if(b.file==='stream/sheet-43.webp'){
    // H3A (Tin Ka Ping Building) shares a sheet with unrelated later additions.
    // Verify the contiguous 407 faces in the H3A footprint before indexing.
    const id=iso.atlasAssignments.H3A.models[0],n=iso.models[id].triangles*3;
    const {header,data}=rows.get(i),xyz=Buffer.alloc(header[1]*32),idx=Buffer.alloc(header[2]*4);
    let p=0,lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
    for(const [out,w] of [[xyz,32],[idx,4]])for(let d=0;d<w;d++)for(let j=d;j<out.length;j+=w)out[j]=data[p++];
    for(let j=0,v=0;j<header[2];j++){
      v=(v+idx.readUInt32LE(j*4))>>>0;
      const q=lo.map((_,d)=>xyz.readFloatLE(v*32+d*4));
      assert.equal(q[0]<700&&q[1]>950,j<n);
      if(j<n)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],q[k]);hi[k]=Math.max(hi[k],q[k])}
    }
    assert.equal(n,1221);add([i],[lo,hi],id,n);
  }else add([i],b.bounds);
}
const grid=[],sets=[],seen=new Set();
const sorted=Array.from(cells.values()).sort((a,b)=>a.y-b.y||a.x-b.x);
for(const {ids,x,y} of sorted){
  const header=Buffer.from(JSON.stringify(ids.map(id=>rows.get(id).header))),n=Buffer.alloc(4);
  n.writeUInt32LE(header.length);
  const raw=Buffer.concat([n,header,...ids.map(id=>rows.get(id).data)]);
  const bytes=z.gzipSync(raw,{level:9}),file='priority/'+x+'-'+y+'-'+hash(bytes).slice(0,12)+'.gz';
  write(path.basename(file),bytes);
  grid.push({file,size:bytes.length,bytes:raw.length,ids,zones:[...new Set(ids.map(id=>rows.get(id).zone))]});
  // Nearby small photos share one HTTP request, with no transcoding.
  let photos=[],size=0;
  function flush(){
    if(photos.length<2)return;
    const data=Buffer.concat(photos.map(id=>{
      const b=scene.batches[id],src=read(b.file);assert.equal(hash(src),b.sha256);return src;
    }));
    const name='images-'+hash(data).slice(0,12)+'.bin';
    write(name,data);sets.push({file:'stream/priority/'+name,ids:photos,size});
  }
  for(const id of ids){
    const b=scene.batches[id];
    if(!b.file||b.bytes>350000||seen.has(b.file))continue;
    seen.add(b.file);
    if(size+b.bytes>1500000){flush();size=0;photos=[]}
    photos.push(id);size+=b.bytes;
  }
  flush();
}
assert.deepEqual(grid.flatMap(c=>c.ids).sort((a,b)=>a-b),[...rows.keys()].sort((a,b)=>a-b));
const manifest={source:scene.sourceSHA256,grid,sets,models};
write('index.json',Buffer.from(JSON.stringify(manifest)+'\n'));
console.log(rows.size,'original batches in',grid.length,'cells;',sets.flatMap(s=>s.ids).length,'original images in',sets.length,'packs;',models.length,'meshes for',new Set(models.flatMap(m=>m.owners)).size,'records.');
