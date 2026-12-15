// Rebuild the pre-2012 University Library section from the real packed asset.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),{gunzipSync}=require('node:zlib');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f)),text=f=>read(f).toString();
const root={TextDecoder};
for(const f of ['atlas-stream.js','atlas-n3.js','atlas-rephoto.js'])vm.runInNewContext(text(f),root);
const scene=JSON.parse(text('stream/film.json')),index=JSON.parse(text('stream/priority/index.json'));
const m=index.models.find(e=>e.model==='B391603112401063A0');
assert.deepEqual(m.ids,[98]);assert.deepEqual(m.owners.slice().sort(),['b171','b5']);
const cell=index.grid.find(c=>c.ids.includes(98));
const bytes=Uint8Array.from(gunzipSync(read('stream/'+cell.file)));
const {xyz,raw}=root.unpackCampusBlock(bytes.buffer,scene).find(b=>b.id===98);
const a=xyz.slice(),b=raw.slice();
assert.equal(raw.length,8298);
const {data,walls,cap}=root.universityLibrarySection(xyz,raw);
assert.deepEqual(xyz,a);assert.deepEqual(raw,b);
assert.equal(walls,7569);assert.equal(cap,90);
assert.equal(data.length,(walls+cap)*8);assert(data.every(Number.isFinite));
const faces=new Set();
for(let i=0;i<walls*8;i+=24)faces.add(data.slice(i,i+24).join());
let preserved=0;
for(let i=0;i<raw.length;i+=3){
  const tri=Array.from(raw.slice(i,i+3),j=>xyz.subarray(j*8,j*8+8));
  if(!tri.every(p=>p[0]>=578.1&&p[1]>=988.24))continue;
  assert(faces.has(tri.join()));preserved++;
}
assert(preserved>2400);
for(let i=0;i<data.length;i+=8)assert(data[i]>578.099&&data[i+1]>988.239);
const eps=.001;
for(const [axis,edge,start,end] of [[0,578.1,988.24,992.082],[1,988.24,578.10,618.827]]){
  const spans=[];
  for(let i=walls*8;i<data.length;i+=48){
    if(Math.abs(data[i+axis]-edge)>eps||Math.abs(data[i+8+axis]-edge)>eps)continue;
    assert(data[i+2]>118.5&&Math.abs(data[i+16+2]-97.22)<eps);
    spans.push([data[i+1-axis],data[i+9-axis]].sort((a,b)=>a-b));
  }
  let t=start;
  for(const [x,y] of spans.sort(([a],[b])=>a-b)){assert(Math.abs(x-t)<eps&&x<y);t=y}
  assert(Math.abs(t-end)<eps,'gap in cover');
}
for(const lang of ['zh-Hans','zh-Hant','en']){
  const entries=root.atlasRephotos(lang),h3=entries.find(e=>e.code==='H3'),u2=entries.find(e=>e.code==='U2');
  assert(h3.from===1972&&h3.to===2012&&h3.uncertainty);
  assert(u2.from===1972&&u2.to===2018&&u2.uncertainty);
}
console.log('PASS H3',preserved,'unchanged faces,',walls/3,'retained after clipping and',cap/3,'section triangles. Source arrays intact.');
