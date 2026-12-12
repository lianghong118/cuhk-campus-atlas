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
async function campusBlock(meta,scene,onBytes){
  let data=await atlasBytes('stream/'+meta.file,onBytes);
  if(new Uint8Array(data)[0]===31&&new Uint8Array(data)[1]===139)
    data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(data.byteLength!==meta.bytes)throw Error('Incomplete campus block');
  return unpackCampusBlock(data,scene);
}
// Never show the cut edge of a tile as if it were the end of a walkway.
function campusInside(core,entryOnly,x,y){
  const [a,b,r]=core.entry;
  if(entryOnly&&Math.hypot(x-a,y-b)>r-86)return false;
  return core.axis.slice(1).some(([u,v],i)=>{
    const [s,t]=core.axis[i],dx=u-s,dy=v-t;
    const f=Math.min(1,Math.max(0,((x-s)*dx+(y-t)*dy)/(dx*dx+dy*dy)));
    return Math.hypot(x-s-f*dx,y-t-f*dy)<core.radius-86;
  });
}
async function filmGroundPages(file){
  let data=await atlasBytes('stream/'+file);
  if(new Uint8Array(data)[0]===31&&new Uint8Array(data)[1]===139)
    data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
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
  const entries=new Map(),limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let wanted=new Map(),busy=0,lastUpdate=-1e6,suspended=false,timer=0;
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
  function patch(pages){
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(unit,ground);
    for(const {x,y,w,h,pixels} of pages)gl.texSubImage2D(unit,0,x,y,w,h,gl.RGB,gl.UNSIGNED_BYTE,pixels);
    gl.generateMipmap(unit);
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
  async function load(e){
    e.loading=true;busy++;
    try{
      if(!e.source){
        const data=await atlasBytes(e.file);
        if(data.byteLength!==e.bytes)throw Error('Texture length');
        e.source=new Blob([data]);
      }
      if(suspended||!wanted.has(e.file))return;
      const image=await createImageBitmap(e.source,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
      try{
        if(!wanted.has(e.file)||suspended)return;
        const level=wanted.get(e.file).level;
        if(image.width!==e.size[0]||image.height!==e.size[1])throw Error('Texture dimensions');
        const tex=upload(image,level);
        if(e.tex)gl.deleteTexture(e.tex);
        e.tex=tex;e.level=level;redraw();
      }finally{image.close()}
    }catch(err){e.failed=true;console.warn('Original material unavailable',e.file,err)}
    finally{e.loading=false;busy--;pump()}
  }
  function pump(){
    if(suspended)return;
    let loaded=0,missing=0;
    for(const {entry:e,level} of wanted.values()){
      if(e.failed){missing++;continue}
      if(e.tex&&e.level<=level&&e.level+1>=level){loaded++;continue}
      if(e.loading||busy>=4)continue;
      load(e);
    }
    const count=wanted.size;
    canvas.dataset.textures=missing?'partial':loaded===count?'full':'loading';
    canvas.dataset.materials=loaded+'/'+count;
    report(loaded,count,missing);
  }
  function select(batches,cam,m,scale){
    if(suspended)return;
    const now=performance.now();
    if(now-lastUpdate<240){
      clearTimeout(select.retry);select.retry=setTimeout(()=>{lastUpdate=-1e6;schedule()},250);
      return;
    }
    lastUpdate=now;
    const items=new Map();
    for(const b of batches){
      if(!b.file||b.terrain||!b.inView)continue;
      const [lo,hi]=b.bounds||[[],[]];
      const d=b.bounds?Math.hypot(...lo.map((x,i)=>Math.max(0,x-cam.eye[i],cam.eye[i]-hi[i]))):0;
      const span=b.bounds?Math.max(...lo.map((x,i)=>hi[i]-x)):b.family===3?18070:100;
      const priority=cam.persp?d:1/(span*scale+.1);
      const pixels=cam.persp?Math.max(canvas.height,480)*span/Math.max(d,1):span*scale;
      // Keep at least four texels per projected pixel, with full-res
      // re-entry on approach. The browser handles filtering within this chain.
      const level=Math.max(0,Math.floor(Math.log2(Math.max(...b.size)/Math.max(128,pixels*4))));
      if(!entries.has(b.file))entries.set(b.file,{file:b.file,size:b.size,bytes:b.bytes});
      const old=items.get(b.file);
      items.set(b.file,{priority:Math.min(priority,old?.priority??Infinity),entry:entries.get(b.file),level:Math.min(level,old?.level??Infinity)});
    }
    wanted=new Map([...items].sort((a,b)=>a[1].priority-b[1].priority));
    for(const [file,e] of entries)if(e.tex){
      const next=wanted.get(file);
      if(!next){
        gl.deleteTexture(e.tex);e.tex=null;
      }
    }
    pump();
  }
  return {patch,select,get:b=>b.terrain?ground:entries.get(b.file)?.tex,
    suspend(on){suspended=on;lastUpdate=-1e6;if(on)clearTimeout(select.retry)},
    invalidate(){lastUpdate=-1e6}};
}
