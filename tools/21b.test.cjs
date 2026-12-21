// Check the public data with the same elevation and geometry decoders as the map.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),{gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f));
const sha=b=>createHash('sha256').update(b).digest('hex');
const buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
const api={Uint8Array,TextDecoder,atlasBytes:async file=>buffer(gunzipSync(read(file)))};
vm.runInNewContext(String(read('atlas-stream.js')),api);
const a=vm.runInNewContext(read('atlas-detail.js')+'\natlasDetail',api);
const {patch,crowns,dtm,maps,clear}=a.closeup;
function unpack(meta){
  const bytes=read('stream/'+meta.file);
  assert.equal(sha(bytes),meta.sha256);
  assert(meta.file.includes('-'+meta.sha256.slice(0,12)+'.'));
  assert.equal(bytes.length,meta.size);
  const data=gunzipSync(bytes);
  assert.equal(data.length,meta.bytes);
  return data;
}
assert.equal(a.views.length,18);
const sites='U11 U11 U11 C12 C12 H40A H40A C31 U3 U2 C11 H40 E10 WS2'.split(' ');
for(const [i,site] of sites.entries()){
  const view=a.views[i+4];
  assert(view.name.length===3&&view.name.every(n=>n.startsWith(site+' ')));
  assert(view.fovRad>0&&view.fovRad<Math.PI/2);
  assert(api.filmDistance(a.parts[site].bounds,view.target)<10);
}
const parts=Object.values(a.parts).filter(p=>p.file.startsWith('21b/'));
let count=0;
for(const p of parts){
  const rows=api.unpackCampusBlock(buffer(unpack(p)),p);
  for(const {batch:b,xyz,raw} of rows){
    assert.equal(b.family,2);
    assert(!b.building&&!b.file&&b.finish>=2&&b.finish<=12);
    for(let k=0;k<xyz.length;k+=8){
      assert(Number.isInteger(xyz[k+3])&&xyz[k+3]>=0&&xyz[k+3]<=16777215);
      assert(xyz[k+4]>=0&&xyz[k+4]<=1);
    }
    count+=raw.length/3;
  }
}
assert.equal(count,1959019);
assert.equal(new Set(Object.values(maps)).size,6);
for(const file of Object.values(maps))assert(file.includes(sha(read('stream/'+file)).slice(0,12)));
const buf=unpack(crowns),old=new Set(clear);
let pos=0,total=0;
for(const m of crowns.models){
  assert.equal(m.ids.length,m.instances);
  for(const id of m.ids){
    if(id>=0){assert(id<18217&&!old.has(id));old.add(id)}
    total++;
    for(let j=0;j<12;j++)assert(Number.isFinite(buf.readFloatLE(pos+4*j)));
    pos+=48;
  }
  const n=m.triangles;
  assert(buf.subarray(pos,pos+n).every(i=>i===0||i>=2&&i<=7));
  pos+=n+12*m.positions;
  for(let i=0,v=0;i<3*n;i++){
    v=(v+(buf[pos+i]|buf[pos+3*n+i]<<8|buf[pos+6*n+i]<<16|buf[pos+9*n+i]<<24))>>>0;
    assert(v<m.positions);
  }
  pos+=12*n;
}
assert.equal(total,163);
assert.equal(old.size,160+clear.length);
assert.equal(pos,buf.length);
(async()=>{
  const src=unpack(patch),n=src.length/16,raw=Buffer.alloc(src.length);
  for(let j=0;j<16;j++)for(let i=0;i<n;i++)raw[i*16+j]=src[j*n+i];
  const data=new Float32Array(buffer(raw)),apply=await a.elevations();
  for(const [start,end,terrain] of [[0,dtm,true],[dtm,n,false]]){
    const xyz=new Float32Array(8*(end-start));
    for(let i=start;i<end;i++)xyz.set(data.subarray(4*i,4*i+3),8*(i-start));
    apply(xyz,terrain);
    for(let i=start;i<end;i++){
      assert.equal(xyz[8*(i-start)+2],data[4*i+3]);
      assert.equal(xyz[8*(i-start)],data[4*i]);
      assert.equal(xyz[8*(i-start)+1],data[4*i+1]);
    }
  }
  assert.equal(n,13785);
  console.log('PASS 21B',sites.length,'views,',count,'triangles,',total,'tree sites,',n,'elevation updates');
})().catch(e=>{console.error(e);process.exitCode=1});
