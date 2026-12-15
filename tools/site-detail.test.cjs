// Verify the public additions with the production mesh and forest formats.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p)),json=p=>JSON.parse(read(p));
const api={TextDecoder,Uint8Array};
vm.runInNewContext(read('atlas-stream.js').toString(),api);
const detail=vm.runInNewContext(read('atlas-detail.js').toString()+'\natlasDetail',api);
const film=json('stream/film.json');
const old=film.batches.slice(541,552);
assert.equal(old.reduce((n,b)=>n+b.indices,0),1478*3);
assert(old.every(b=>b.building&&b.bounds[0][0]>920&&b.bounds[1][0]<972&&b.bounds[0][1]>807&&b.bounds[1][1]<859));
for(const view of detail.views){
  assert.equal(view.name.length,3);
  assert([...view.eye,...view.target,view.fovRad].every(Number.isFinite));
}
for(const [group,meta] of Object.entries(detail.parts)){
  const blob=read('stream/'+meta.file);
  assert.equal(createHash('sha256').update(blob).digest('hex'),meta.sha256);
  const bytes=gunzipSync(blob);
  assert.equal(bytes.length,meta.bytes);
  const rows=api.unpackCampusBlock(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),meta);
  assert.equal(rows.length,meta.batches.length);
  assert.equal(rows.reduce((n,r)=>n+r.raw.length,0),meta.triangles*3);
  for(const {batch,xyz,raw} of rows){
    assert.equal(batch.accent,group);assert.equal(raw.length,batch.indices);
    assert(xyz.every(Number.isFinite));
    for(let i=0;i<xyz.length;i+=8){
      for(let j=0;j<3;j++)assert(xyz[i+j]>=batch.bounds[0][j]&&xyz[i+j]<=batch.bounds[1][j]);
    }
  }
  console.log(group,meta.triangles,'triangles');
}
let moved=0,total=0,near=0;
for(const part of json('blender/forest/manifest.json').packs){
 const b=gunzipSync(read('blender/forest/'+part.file));let offset=0;
 for(const model of part.models){
  const source=new Float32Array(b.buffer,b.byteOffset+offset,model.instances*12),clone=source.slice();offset+=model.bytes;
  detail.place(clone);assert(clone.every(Number.isFinite));
  if(model.placement){
    const deferred=Float32Array.from(model.placement);
    detail.place(deferred);assert.deepEqual(deferred,clone);
  }
  for(let i=0;i<source.length;i+=12){
    total++;
    const [x,y]=[clone[i+3],clone[i+7]];
    for(const j of [0,1,2,4,5,6,8,9,10])assert.equal(clone[i+j],source[i+j]);
    if(Math.hypot(source[i+3]-946,source[i+7]-832.68)<21)near++;
    assert(Math.hypot(x-946,y-832.68)>21);
    if(x!==source[i+3]||y!==source[i+7])moved++;
  }
 }
}
assert.equal(total,18217);assert.equal(near,8);assert(moved>=near);
console.log('Verified',total,'trees,',moved,'moved, all rotations and scales preserved');
