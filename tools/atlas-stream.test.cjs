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
async function test(){
  assert.equal(scene.sourceSHA256,forest.sourceSHA256);
  assert.equal(scene.sourceSHA256,sites.sourceSHA256);
  assert.equal(scene.stride,32);assert.equal(scene.parts.length,6);
  const counts=scene.batches.map(()=>0);
  for(const part of scene.parts){
    const bytes=read('stream/'+part.file);
    assert.equal(hash(bytes),part.sha256);assert.equal(bytes.length,part.size);
    for(const {id,raw,xyz} of await api.campusBlock(part,scene)){
      counts[id]+=raw.length;
      assert.equal(xyz.length%8,0);
      for(const value of xyz)assert(Number.isFinite(value));
    }
  }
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
