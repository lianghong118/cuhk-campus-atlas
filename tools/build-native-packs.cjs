// Lossless transport only. Decode and compare both complete source buffers,
// including material slots, duplicate faces and original Float32 bit patterns.
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const vm=require('node:vm'),assert=require('node:assert/strict');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const root=path.join(__dirname,'../blender'),file=name=>path.join(root,name);
const api={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../atlas-stream.js'),'utf8'),api);
const check=process.argv.includes('--check'),index='native/packed.json';
const out=check?JSON.parse(fs.readFileSync(file(index))):{};
function unique(n,width,fill){
  const keys=new Map(),rows=Buffer.alloc(n*width),ids=Buffer.alloc(n*4);
  let pos=0;
  for(let i=0;i<n;i++){
    fill(rows,pos,i);
    const key=rows.toString('latin1',pos,pos+width);
    let id=keys.get(key);
    if(id===undefined){id=keys.size;keys.set(key,id);pos+=width}
    ids.writeUInt32LE(id,i*4);
  }
  return {rows:rows.subarray(0,pos),ids,n:keys.size};
}
function planes(src,w,delta=true){
  const n=src.length/w,out=Buffer.alloc(src.length);
  for(let j=0;j<w;j+=4){
    let v=0;
    for(let i=0;i<n;i++){
      const x=src.readUInt32LE(i*w+j),b=delta?(x-v)>>>0:x;
      for(let k=0;k<4;k++)out[(j+k)*n+i]=b>>>(8*k);
      v=x;
    }
  }
  return out;
}
function read(item){
  const bytes=fs.readFileSync(file(item.file));
  assert.equal(hash(bytes),item.sha256);
  const raw=z.gunzipSync(bytes);assert.equal(raw.length,item.bytes);return raw;
}
let original=0,packed=0;
for(const g of JSON.parse(fs.readFileSync(file('native/manifest.json'))).groups){
  const a=read(g),b=read(g.normals),n=g.vertices;
  if(!check){
    const x=unique(n,12,(r,p,i)=>a.copy(r,p,i*20,i*20+12));
    const y=unique(n,20,(r,p,i)=>{
      b.copy(r,p,i*12,i*12+12);a.copy(r,p+12,i*20+12,i*20+20);
    });
    const head=Buffer.alloc(8);head.writeUInt32LE(x.n);head.writeUInt32LE(y.n,4);
    const raw=Buffer.concat([head,planes(x.rows,12),planes(y.rows,20,false),planes(x.ids,4),planes(y.ids,4)]);
    const bytes=z.gzipSync(raw,{level:9}),name='native/'+g.id+'-pack-'+hash(bytes).slice(0,12)+'.bin.gz';
    out[g.id]={file:name,mesh:g.sha256,vectors:g.normals.sha256,digest:hash(raw)};
    fs.writeFileSync(file(name),bytes);
  }
  const e=out[g.id],bytes=fs.readFileSync(file(e.file)),raw=z.gunzipSync(bytes);
  assert(e.mesh===g.sha256&&e.vectors===g.normals.sha256&&hash(raw)===e.digest&&e.file.includes(hash(bytes).slice(0,12)));
  const wire=Uint8Array.from(raw).buffer;
  const [m,v]=api.unpackAtlasSite(wire,n);
  assert(Buffer.from(m).equals(a)&&Buffer.from(v).equals(b));
  assert.throws(()=>api.unpackAtlasSite(wire.slice(0,-1),n));
  console.log(g.id,n,'vertices and normals identical',bytes.length);
  packed+=bytes.length;original+=g.compressedBytes+g.normals.compressedBytes;
}
if(!check)fs.writeFileSync(file(index),JSON.stringify(out)+'\n');
console.log('Landmarks',original,'to',packed,'bytes');
