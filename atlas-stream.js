'use strict';
// Exact copies of complete triangles, partitioned for progressive display.
// Each block has a little-endian header length, JSON batch counts, then
// transposed vertex bytes and transposed first differences of the indices.
function unpackCampusBlock(buffer,scene){
  const src=new Uint8Array(buffer),n=new DataView(buffer).getUint32(0,true);
  let offset=4+n;
  const rows=JSON.parse(new TextDecoder().decode(src.subarray(4,offset)));
  function read(count,width){
    const end=offset+count*width;
    if(!Number.isSafeInteger(count)||count<=0||end>src.length)throw Error('Truncated mesh');
    const out=new Uint8Array(count*width);
    for(let j=0;j<width;j++)for(let k=j;k<out.length;k+=width)out[k]=src[offset++];
    return out.buffer;
  }
  const result=rows.map(([id,vertices,indices])=>{
    const batch=scene.batches[id];
    if(!batch||vertices>indices||indices>batch.indices||indices%3)throw Error('Invalid mesh batch');
    const xyz=new Float32Array(read(vertices,scene.stride)),raw=new Uint32Array(read(indices,4));
    for(let i=0,last=0;i<raw.length;i++){
      last=raw[i]=(raw[i]+last)>>>0;
      if(last>=vertices)throw Error('Invalid vertex reference');
    }
    return {batch,xyz,raw,id};
  });
  if(offset!==src.length)throw Error('Unexpected mesh length');
  return result;
}
async function campusBlock(meta,scene,onBytes,priority){
  let data=await atlasBytes('stream/'+meta.file,onBytes,priority);
  if(new Uint8Array(data)[0]===31&&new Uint8Array(data)[1]===139)
    data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(data.byteLength!==meta.bytes)throw Error('Incomplete campus block');
  return unpackCampusBlock(data,scene);
}
// Re-expand positional and shading dictionaries in the exact original
// triangle order. Preserve signed zero and every bit of the Float32 normals.
function unpackAtlasSite(buffer,count){
  const src=new Uint8Array(buffer),dv=new DataView(buffer);
  const p=dv.getUint32(0,true),q=dv.getUint32(4,true);
  if(!p||!q||p>count||q>count||8+12*p+20*q+8*count!==src.length)throw Error('Invalid site size');
  let off=8;
  function planes(n,w,delta){
    const out=new Uint32Array(n*w);
    for(let j=0;j<w;j++){
      let v=0;
      for(let i=j;i<out.length;i+=w){
        const bits=src[off]|src[off+n]<<8|src[off+2*n]<<16|src[off+3*n]<<24;
        out[i]=v=delta?(v+bits)>>>0:bits;off++;
      }
      off+=3*n;
    }
    return out;
  }
  const points=planes(p,3,true),appearance=planes(q,5,false);
  const a=planes(count,1,true),b=planes(count,1,true);
  const mesh=new Uint32Array(count*5),vectors=new Uint32Array(count*3);
  for(let i=0;i<count;i++){
    if(a[i]>=p||b[i]>=q)throw Error('Invalid site reference');
    const x=a[i]*3,y=b[i]*5;
    for(let j=0;j<3;j++){
      mesh[i*5+j]=points[x+j];vectors[i*3+j]=appearance[y+j];
    }
    mesh[i*5+3]=appearance[y+3];mesh[i*5+4]=appearance[y+4];
  }
  return [mesh.buffer,vectors.buffer];
}
// Same partition as tools/export-film.py. The 86 m margin covers the
// camera, high-resolution walking patch and the next step on a bend.
function filmZones(core,x,y,margin=0){
  const [a,b,r]=core.entry,station=Math.hypot(x-a,y-b);
  let distance=Infinity;
  for(let i=1;i<core.axis.length;i++){
    const [u,v]=core.axis[i],[s,t]=core.axis[i-1],dx=u-s,dy=v-t;
    const f=Math.min(1,Math.max(0,((x-s)*dx+(y-t)*dy)/(dx*dx+dy*dy)));
    distance=Math.min(distance,Math.hypot(x-s-f*dx,y-t-f*dy));
  }
  const zones=[];
  if(distance<core.radius+margin){
    if(station<r+margin)zones.push(0);
    if(station>=r-margin)zones.push(4);
  }
  if(distance>=core.radius-margin){
    if(y<905+margin)zones.push(1);
    if(y>=905-margin){
      if(x<855+margin)zones.push(2);
      if(x>=855-margin)zones.push(3);
    }
  }
  return zones;
}
function filmDistance([lo,hi],[x,y]){
  return Math.hypot(Math.max(lo[0]-x,x-hi[0],0),Math.max(lo[1]-y,y-hi[1],0));
}
// The camera and clearance radius are identical for either partition.
function filmWalkQueue(grid,rank,origin){
  if(!origin)return grid.slice();
  return grid.flatMap(cell=>{
    if(!cell.walk||rank(cell)>86)return [cell];
    const near=cell.walk.filter(c=>rank(c)<=86);
    // Account for extra round trips when only a few bytes would be saved.
    const bytes=near.reduce((n,c)=>n+c.size,0);
    return near.length&&bytes+24000*(near.length-1)<cell.size*.85?cell.walk:[cell];
  });
}
function filmSmallerGrid(overview,fine,point){
  const transfer=grid=>grid.cells.reduce((sum,cell)=>
    sum+(filmDistance(cell.bounds,point)<=86?cell.size:0),0);
  const bytes=transfer(fine);
  return bytes>0&&bytes<transfer(overview);
}
async function filmCachedGround(cells,point){
  if(!globalThis.caches||!globalThis.isSecureContext)return false;
  const local=cells.filter(c=>filmDistance(c.bounds,point)<=86);
  if(!local.length)return false;
  try{
    const cache=await caches.open('cuhk-atlas-public-mesh-v1');
    const matches=await Promise.all(local.map(c=>cache.match('stream/'+c.file)));
    return matches.every(Boolean);
  }catch{return false}
}
function filmBatchDistance(b,point,limit=Infinity){
  let d=filmDistance(b.bounds,point);
  if(!b.footprints||d>limit)return d;
  d=Infinity;
  for(const box of b.footprints){
    d=Math.min(d,filmDistance(box,point));
    if(!d)break;
  }
  return d;
}
// Cache along-route distances per itinerary. Sampling every 12 metres also
// covers long edges without requiring nodes at every façade.
function filmCorridor(core,route){
  const points=[];
  for(let i=0;i<route.length;i++){
    const a=route[i-1]||route[i],b=route[i],dx=b.x-a.x,dy=b.y-a.y;
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/12));
    for(let k=1;k<=n;k++)points.push([a.x+dx*k/n,a.y+dy*k/n]);
  }
  const zones=new Set(),distances=new Map();
  for(const p of points)for(const i of filmZones(core,...p,12))zones.add(i);
  for(const b of core.batches)if(b.building){
    let d=Infinity;
    for(const p of points)d=Math.min(d,filmBatchDistance(b,p,d));
    distances.set(b,d);
  }
  return {route,zones,distances,points};
}
async function filmGroundPages(file,priority){
  let data=await atlasBytes('stream/'+file,null,priority);
  if(new Uint8Array(data)[0]===31&&new Uint8Array(data)[1]===139)
    data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return unpackGroundPages(data);
}
function unpackGroundPages(data){
  const length=new DataView(data).getUint32(0,true);
  const tiles=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,length)));
  let start=length+4;
  const result=tiles.map(([x,y,w,h])=>{
    const pixels=new Uint8Array(data,start,w*h*3);start+=pixels.length;
    for(let row=0;row<h;row++)for(let q=row*w*3+3;q<(row+1)*w*3;q++)pixels[q]+=pixels[q-3];
    return {x,y,w,h,pixels};
  });
  if(start!==data.byteLength)throw Error('Ground texture incomplete');
  return result;
}
async function filmInflate(bytes){
  return new Uint8Array(bytes)[0]===31&&new Uint8Array(bytes)[1]===139?
    new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():bytes;
}
async function decodeSurfaceCell(bytes,meta,scene){
  const data=await filmInflate(bytes);
  if(data.byteLength!==meta.bytes)throw Error('Incomplete surface');
  const end=4+new DataView(data).getUint32(0,true);
  const rows=unpackCampusBlock(data.slice(4,end),scene),pages=unpackGroundPages(data.slice(end));
  if(rows.some(row=>row.batch.family!==0))throw Error('Surface family');
  return {rows,pages};
}
// The page and its dedicated worker run one decoder. Array buffers move
// directly to the renderer. No third-party script, data URL or eval.
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  let scene;
  self.onmessage=async({data:{config,id,bytes,meta}})=>{
    if(config){scene=config;return}
    try{
      const result=await decodeSurfaceCell(bytes,meta,scene);
      const transfer=new Set(result.pages.map(p=>p.pixels.buffer));
      for(const row of result.rows){
        delete row.batch;transfer.add(row.xyz.buffer);transfer.add(row.raw.buffer);
      }
      self.postMessage({id,result},[...transfer]);
    }catch(e){self.postMessage({id,error:String(e)})}
  };
}
function surfaceDecoder(scene){
  let worker,serial=0;
  const jobs=new Map();
  function close(){
    worker?.terminate();worker=null;
    for(const job of jobs.values())job.reject(Error('Worker stopped'));
    jobs.clear();
  }
  try{
    worker=new Worker('atlas-stream.js?v=surface1');
    worker.onerror=close;
    worker.onmessage=({data:{id,error,result}})=>{
      const job=jobs.get(id);if(!job)return;
      jobs.delete(id);
      if(error)job.reject(Error(error));
      else{
        for(const row of result.rows)row.batch=scene.batches[row.id];
        job.resolve(result);
      }
    };
    worker.postMessage({config:{batches:scene.batches,stride:scene.stride}});
  }catch{close()}
  return {close,async load(meta,progress,priority){
    const bytes=await atlasBytes('stream/'+meta.file,progress,priority);
    if(worker){
      const id=serial++;
      try{
        return await new Promise((resolve,reject)=>{
          jobs.set(id,{resolve,reject});
          // Retain source bytes for a CSP/worker failure and for hash checking.
          worker.postMessage({id,bytes,meta});
        });
      }catch{close()}
    }
    return decodeSurfaceCell(bytes,meta,scene);
  }};
}
// Group whole *regional* triangles into ranges of one element buffer.
// Group by the first vertex, bound by all three: a face crossing a cell
// edge remains visible from either side. No welding or resampling.
function filmRegionRanges(xyz,indices){
  const cells=new Map(),ranges=[],groups=new Uint16Array(indices.length/3);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*8,x=xyz[a],y=xyz[a+1];
    const near=Math.abs(x-815)<3000&&Math.abs(y-1010)<3000,size=near?480:2400;
    const key=(near?65536:0)+(Math.floor(x/size)+128)*256+Math.floor(y/size)+128;
    let range=cells.get(key);
    if(!range){
      range={id:ranges.length,count:0,bounds:[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]]};
      cells.set(key,range);ranges.push(range);
    }
    groups[i/3]=range.id;range.count+=3;
    const [lo,hi]=range.bounds;
    for(let j=i;j<i+3;j++){
      const k=indices[j]*8;
      for(let d=0;d<3;d++){
        lo[d]=Math.min(lo[d],xyz[k+d]);hi[d]=Math.max(hi[d],xyz[k+d]);
      }
    }
  }
  let start=0;
  for(const range of ranges){range.offset=start*4;range.next=start;start+=range.count}
  const ordered=new Uint32Array(indices.length);
  for(let i=0;i<indices.length;i+=3){
    const r=ranges[groups[i/3]];
    ordered[r.next++]=indices[i];ordered[r.next++]=indices[i+1];ordered[r.next++]=indices[i+2];
  }
  return {ordered,ranges};
}
function filmInFrame(m,box){
  if(!box)return true;
  const [lo,hi]=box;
  for(let k=0;k<3;k++)for(let f=-1;f<=1;f+=2){
    let a=m[15]+f*m[12+k];
    for(let j=0;j<3;j++){
      const n=m[4*j+3]+f*m[4*j+k];
      a+=n*(n>0?hi[j]:lo[j]);
    }
    if(a<0)return false;
  }
  return true;
}
// Standard texture minification with GPU mipmaps built from the original
// packed images. Keep levels observable in this viewport resident. Reload
// the unmodified source on zoom. Never select a replacement facade atlas.
function createFilmTextures(gl,canvas,schedule,report){
  const packs=new Map();
  // Reserve the first transfer window for geometry, terrain and first colour.
  // Ten simultaneous detail requests could delay the first visible cell.
  let waitingForCell=false;
  function cellReady(){
    if(!waitingForCell)return;
    waitingForCell=false;
    pump();
  }
  // An early mip for every material prevents untextured white shells. This
  // is separate from the selected level and never qualifies as HD-ready.
  async function prepare(scene,index){
    canvas.dataset.preview='loading';
    try{
      const catalog=index;
      if(catalog.source!==scene.sourceSHA256)throw Error('Material index mismatch');
      waitingForCell=true;
      if(catalog.sets){packs.clear();group(catalog,scene)}
      const decode=async(pack,priority)=>{
        const bytes=await filmInflate(await atlasBytes('stream/mips/'+pack.file,null,priority));
        if(bytes.byteLength!==pack.bytes)throw Error('Material pack length');
        if(globalThis.crypto?.subtle){
          const digest=await crypto.subtle.digest('SHA-256',bytes);
          if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==pack.sha256)throw Error('Material hash');
        }
        let offset=0;
        const rows=pack.items.map(([id,level])=>{
          const e=entry(scene.batches[id]),w=Math.max(1,e.size[0]>>level),h=Math.max(1,e.size[1]>>level);
          const pixels=new Uint8Array(bytes,offset,w*h*4);offset+=pixels.length;
          return {e,level,w,h,pixels};
        });
        if(offset!==bytes.byteLength)throw Error('Material offsets');
        return rows;
      };
      for(const pack of catalog.packs){
        const group={read(priority){
          return this.pending??=decode(pack,priority).then(rows=>{
            for(const row of rows)row.e.mip=row;
          }).catch(()=>{this.failed=true});
        }};
        for(const [id,level] of pack.items)Object.assign(entry(scene.batches[id]),{group,packed:level});
      }
      const rows=await decode(catalog.first,'high');
      for(const row of rows)row.e.first=uploadMip(row);
      canvas.dataset.preview=String(rows.length);schedule();
    }catch(e){cellReady();canvas.dataset.preview='originals';console.warn('Loading directly from source images',e)}
  }
  function uploadMip({w,h,pixels}){
    const tex=setup();gl.texImage2D(unit,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    gl.generateMipmap(unit);return tex;
  }
  // Same LOD calculation as direct source upload. A closer camera always
  // requests the original image if the selected level is finer than packed.
  const useMip=(e,level)=>e.group&&!e.group.failed&&level>=e.packed;
  function group(index,core){
    for(const pack of index.sets){
      pack.files=pack.ids.map(id=>core.batches[id]);
      for(const b of pack.files)packs.set(b.file,pack);
    }
  }
  // A sparse view (e.g. one early campus building) needs only its individual
  // source. Coalesce adjacent full files when the view needs most of a pack.
  async function source(e,priority){
    const pack=packs.get(e.file);
    if(pack?.pending)await pack.pending;
    if(e.source)return;
    if(pack&&!pack.failed){
      let count=0,bytes=0;
      for(const b of pack.files)if((wanted.has(b.file)||preload.has(b.file))&&!entries.get(b.file)?.source){count++;bytes+=b.bytes}
      if(count>=2&&(bytes>=pack.size*.55||count>=6)){
        pack.pending=atlasBytes(pack.file,null,priority).then(data=>{
          if(data.byteLength!==pack.size)throw Error('Image pack length');
          let off=0;
          for(const b of pack.files){
            entry(b).source=new Blob([new Uint8Array(data,off,b.bytes)]);
            off+=b.bytes;
          }
        }).catch(()=>{pack.failed=true}).finally(()=>{pack.pending=null});
        await pack.pending;
        if(e.source)return;
      }
    }
    const data=await atlasBytes(e.file+'?sha='+e.sha256.slice(0,16),null,priority);
    if(data.byteLength!==e.bytes)throw Error('Texture length');
    e.source=new Blob([data]);
  }
  function entry(b){
    if(!entries.has(b.file))entries.set(b.file,{file:b.file,sha256:b.sha256,size:b.size,bytes:b.bytes});
    return entries.get(b.file);
  }
  let preload=new Map(),background=0,holdDistant=false;

  const entries=new Map(),limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let wanted=new Map(),busy=0,suspended=false,timer=0;
  const unit=gl.TEXTURE_2D,anis=gl.getExtension('EXT_texture_filter_anisotropic');
  function setup(){
    const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(unit,texture);
    gl.texParameteri(unit,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(unit,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(anis)gl.texParameterf(unit,anis.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return texture;
  }
  const ground=setup();
  gl.texStorage2D(unit,13,gl.RGB8,3520,4096);
  let needsMips=false;
  function patch(pages){
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(unit,ground);
    for(const {x,y,w,h,pixels} of pages)gl.texSubImage2D(unit,0,x,y,w,h,gl.RGB,gl.UNSIGNED_BYTE,pixels);
    needsMips=true;
  }
  function flush(){
    if(!needsMips)return;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(unit,ground);
    gl.generateMipmap(unit);needsMips=false;
  }
  function upload(image,level){
    const w=image.width,h=image.height;
    if(Math.max(w,h)>limit)throw Error('Source exceeds GPU texture limit');
    const full=setup();
    gl.texImage2D(unit,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(unit);
    if(!level)return full;
    // Copy the selected GPU mip chain, releasing unused large levels. Level
    // zero stays resident at street distance. No pre-scaled images on disk.
    const dest=setup(),fb=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,unit,full,level);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteTexture(dest);
      return full;
    }
    gl.copyTexImage2D(unit,0,gl.RGBA8,0,0,Math.max(1,w>>level),Math.max(1,h>>level),0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteTexture(full);
    gl.generateMipmap(unit);return dest;
  }
  function redraw(){
    if(timer)return;
    timer=setTimeout(()=>{timer=0;schedule()},160);
  }
  async function load(e,priority){
    e.loading=true;busy++;
    try{
      const target=wanted.get(e.file);
      if(target&&useMip(e,target.level)){
        // A sibling may already have decoded this pack. Always yield before
        // finishing, so the outer pump cannot overwrite a newer ready count.
        if(e.mip)await Promise.resolve();
        else await e.group.read(priority);
        const next=wanted.get(e.file);
        if(!next||suspended)return;
        if(e.mip&&useMip(e,next.level)){
          const tex=uploadMip(e.mip);
          if(e.tex)gl.deleteTexture(e.tex);
          e.tex=tex;e.level=e.mip.level;e.seen=performance.now();redraw();return;
        }
      }
      if(!e.source)await source(e,priority);
      if(suspended||!wanted.has(e.file))return;
      const image=await createImageBitmap(e.source,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
      try{
        if(!wanted.has(e.file)||suspended)return;
        const level=wanted.get(e.file).level;
        if(image.width!==e.size[0]||image.height!==e.size[1])throw Error('Texture dimensions');
        const tex=upload(image,level);
        if(e.tex)gl.deleteTexture(e.tex);
        e.tex=tex;e.level=level;e.seen=performance.now();redraw();
      }finally{image.close()}
    }catch(err){e.failed=true;console.warn('Original material unavailable',e.file,err)}
    finally{e.loading=false;busy--;pump()}
  }
  function pump(){
    if(suspended)return;
    let loaded=0,missing=0,near=0,ready=0,originals=0,nativeLevels=0;
    for(const {entry:e,level,priority} of wanted.values()){
      const focus=priority<1000;
      if(focus)near++;
      if(e.failed){missing++;continue}
      if(e.tex&&e.level<=level&&(e.level+1>=level||e.level===e.packed)){
        loaded++;if(focus)ready++;
        if(e.level===e.packed&&e.mip)nativeLevels++;else originals++;
        continue;
      }
      // The 86 m start area and the walk corridor share the first window.
      // A distant upload must not displace a focus image on a busy link.
      if(waitingForCell||e.loading||busy>=(focus?10:7)||(!focus&&holdDistant&&near>ready))continue;
      // Do not occupy multiple request slots waiting for the same pack.
      if(useMip(e,level)){
        if(!e.mip&&e.group.pending)continue;
      }else if(!e.source&&packs.get(e.file)?.pending)continue;
      load(e,focus?'high':priority<3000?'auto':'low');
    }
    const count=wanted.size;
    if(!waitingForCell&&loaded+missing===count){
      for(const e of preload.values()){
        if(background>=2)break;
        if(e.source||e.loading||e.failed||packs.get(e.file)?.pending)continue;
        background++;e.loading=true;
        source(e,'low').catch(()=>{preload.delete(e.file)}).finally(()=>{background--;e.loading=false;pump()});
      }
    }
    canvas.dataset.textures=missing?'partial':loaded===count?'full':'loading';
    canvas.dataset.nativeMips=String(nativeLevels);canvas.dataset.directTextures=String(originals);
    canvas.dataset.materials=loaded+'/'+count;
    canvas.dataset.focusMaterials=ready+'/'+near;
    report(loaded,count,missing);
  }
  function select(batches,cam,scale,current){
    if(suspended)return;
    const items=new Map();preload=new Map();
    for(const b of batches){
      if(!b.file||b.terrain)continue;
      if(b.rank===Infinity){
        if(b.next)preload.set(b.file,entry(b));
        continue;
      }
      const priority=b.rank;
      if(cam.waiting&&priority>=300)continue;
      if((!b.inView||cam.waiting)&&priority>=1000){
        // The complete first pass is resident for fast turns. Do not
        // saturate a phone connection with HD files behind the camera.
        if(current&&!cam.waiting&&priority<3000&&!cam.persp)preload.set(b.file,entry(b));
        continue;
      }
      const [lo,hi]=b.bounds||[[],[]];
      const d=b.bounds?Math.hypot(...lo.map((x,i)=>Math.max(0,x-cam.eye[i],cam.eye[i]-hi[i]))):0;
      const span=b.bounds?Math.max(...lo.map((x,i)=>hi[i]-x)):b.family===3?18070:100;
      const pixels=cam.persp?Math.max(canvas.height,480)*span/Math.max(d,1):span*scale;
      const level=Math.max(0,Math.floor(Math.log2(Math.max(...b.size)/Math.max(128,pixels*4))));
      const old=items.get(b.file);
      items.set(b.file,{priority:Math.min(priority,old?.priority??Infinity),entry:entry(b),level:Math.min(level,old?.level??Infinity)});
    }
    wanted=new Map([...items].sort((a,b)=>a[1].priority-b[1].priority));
    // Briefly keep full uploads behind the camera to avoid a white flash
    // when turning back. Bounded by GPU bytes including the mip chain.
    const now=performance.now(),recent=[];
    for(const [file,e] of entries)if(e.tex){
      if(wanted.has(file))e.seen=now;
      else recent.push(e);
    }
    let spare=cam.persp?32*1024*1024:0;
    for(const e of recent.sort((a,b)=>(b.seen||0)-(a.seen||0))){
      const bytes=Math.max(1,e.size[0]>>e.level)*Math.max(1,e.size[1]>>e.level)*16/3;
      if(now-e.seen<4000&&bytes<=spare){spare-=bytes;continue}
      gl.deleteTexture(e.tex);e.tex=null;
    }
    pump();
  }
  return {group,prepare,cellReady,patch,flush,select,
    reserveFocus(active){holdDistant=active;if(!active)pump()},
    get:b=>{
      if(b.terrain)return ground;
      const e=entries.get(b.file);return e?.tex||e?.first;
    },
    suspend(on){suspended=on}};
}
