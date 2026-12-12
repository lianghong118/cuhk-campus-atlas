// Precompute camera clearance from the exact source triangles. This buffer is
// only used for collision (never drawn). Same grid and pixel centres as the
// full GPU height pass. Round upwards, keeping an extra sample at thin walls.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),z=require('node:zlib');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),base=path.join(root,'stream');
const api={TextDecoder};
vm.runInNewContext(fs.readFileSync(path.join(root,'atlas-stream.js'),'utf8'),api);
const film=require('../stream/film.json'),W=2000,H=2200,grid=new Uint16Array(W*H);
function put(x,y,h){
  if(x<0||x>=W||y<0||y>=H)return;
  const k=y*W+x;
  grid[k]=Math.max(grid[k],Math.ceil((h+50)*10));
}
for(const part of film.parts.slice(0,5)){
  const data=z.gunzipSync(fs.readFileSync(path.join(base,part.file)));
  for(const {xyz:v,raw:f,batch} of api.unpackCampusBlock(Uint8Array.from(data).buffer,film)){
    assert(batch.family===0||batch.building);
    if(!batch.terrain)for(let i=0;i<v.length;i+=8)put(Math.floor(v[i]),Math.floor(v[i+1]),v[i+2]);
    for(let i=0;i<f.length;i+=3){
      const a=f[i]*8,b=f[i+1]*8,c=f[i+2]*8;
      const x=v[a],y=v[a+1],z=v[a+2],dx=v[b]-x,dy=v[b+1]-y,ex=v[c]-x,ey=v[c+1]-y;
      const det=dx*ey-dy*ex;if(Math.abs(det)<1e-10)continue;
      const minX=Math.ceil(Math.min(x,v[b],v[c])-.5),maxX=Math.floor(Math.max(x,v[b],v[c])-.5);
      const minY=Math.ceil(Math.min(y,v[b+1],v[c+1])-.5),maxY=Math.floor(Math.max(y,v[b+1],v[c+1])-.5);
      for(let r=minY;r<=maxY;r++)for(let q=minX;q<=maxX;q++){
        const u=q+.5-x,t=r+.5-y,p=(u*ey-t*ex)/det,s=(dx*t-dy*u)/det;
        if(p>=-1e-7&&s>=-1e-7&&p+s<=1.0000001)put(q,r,z+p*(v[b+2]-z)+s*(v[c+2]-z));
      }
    }
  }
}
const data=Buffer.alloc(32+grid.length*2);
Buffer.from(film.sourceSHA256,'hex').copy(data);
for(let i=0;i<grid.length;i++)data.writeUInt16LE(grid[i],32+2*i);
const bytes=z.gzipSync(data,{level:9}),hash=createHash('sha256').update(bytes).digest('hex');
const file='surface/flight-'+hash.slice(0,12)+'.bin.gz';
if(process.argv.includes('--check')){
  assert.deepEqual(fs.readFileSync(path.join(base,file)),bytes);
  assert(fs.readFileSync(path.join(root,'atlas-3d-layer.js'),'utf8').includes(file));
}else fs.writeFileSync(path.join(base,file),bytes);
console.log(file,bytes.length,grid.reduce((s,z)=>s+!!z,0),'occupied pixels');
