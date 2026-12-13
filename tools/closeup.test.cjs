'use strict';
// Test with the same lake triangles, material slots and original camera
// coordinates as the real-time view. No GL context or network is needed.
const assert=require('node:assert/strict'),vm=require('node:vm');
const path=require('node:path'),fs=require('node:fs'),z=require('node:zlib');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name));
const meta=JSON.parse(read('blender/native/manifest.json'));
const scene=JSON.parse(read('stream/film.json'));
const lake=meta.groups.find(g=>g.id==='lake'),pool=meta.groups.find(g=>g.id==='harmony');
const water=meta.materials.find(m=>m.kind===3&&m.name==='WATER | Lake Ad Excellentiam');
const data=Uint8Array.from(z.gunzipSync(read('blender/'+lake.file))).buffer;
const api={};
for(const file of ['atlas-blender.js','atlas-stream.js'])vm.runInNewContext(read(file).toString(),api);
const plane=api.atlasLakePlane(lake,data,water.id);
const level=plane[0][2];
assert(Math.abs(level-6.86)<1e-5);
assert.equal(plane[1][2],level);
assert.equal(api.atlasLakePlane(lake,data,0),null);
assert.equal(api.atlasLakePlane(pool,data,water.id),null);
const mesh=new DataView(data);
let vertices=0,last;
for(let i=0;i<data.byteLength;i+=20){
  if(mesh.getUint8(i+19)!==water.id)continue;
  for(let axis=0;axis<3;axis++){
    const p=mesh.getFloat32(i+4*axis,true);
    assert(p>=plane[0][axis]&&p<=plane[1][axis]);
  }
  vertices++;last=i;
}
assert.equal(vertices,65*3);
assert.deepEqual(scene.cameras.map(c=>api.filmDistance(plane,c.eye)<80),[false,true,true,false,false,false]);
// If a re-export includes a sloping surface, skip the planar reflection.
mesh.setFloat32(last+8,level+.04,true);
assert.equal(api.atlasLakePlane(lake,data,water.id),null);
mesh.setFloat32(last+8,level,true);
const matrix=Float64Array.from([.7,.4,.5,.4, .5,.2,-.3,.21, .044,.94,.1,-.18, -1124,-786,-19,-772]);
const project=(m,[x,y,z])=>[0,1,2,3].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]);
const reflected=api.atlasLakeMatrix(matrix,level);
const check=(a,b)=>a.forEach((n,i)=>assert(Math.abs(n-b[i])<1e-10));
for(const [x,y,h] of [...plane,...scene.cameras.map(c=>c.eye)]){
  check(project(matrix,[x,y,level]),project(reflected,[x,y,level]));
  check(project(matrix,[x,y,2*level-h]),project(reflected,[x,y,h]));
}
check(matrix,api.atlasLakeMatrix(reflected,level));
console.log('PASS lake reflection',vertices/3,'water faces, cameras 1 & 2, mirror and non-planar fallback');
