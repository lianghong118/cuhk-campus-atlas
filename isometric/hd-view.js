'use strict';
/* Native HD overlays reuse exact source XYZ/UV. Only visible close-up models load. */
async function createAtlasHD(gl,requestDraw,status,base='orbit-assets/'){
 const response=await fetch(base+'hd-index.json');if(!response.ok)throw Error('HD index '+response.status);
 const meta=await response.json(),cache=new Map(),failed=new Set();let wanted=[],loading=0,timer=0,version=0;
 const limit=192*1024*1024,modelLimit=5,maxTexture=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE));
 for(const record of meta.models){const unique=new Map(record.parts.map(p=>[p.texture.file,p.texture]));record.gpuBytes=[...unique.values()].reduce((s,t)=>{const scale=Math.min(1,maxTexture/Math.max(t.width,t.height));return s+Math.round(t.width*scale)*Math.round(t.height*scale)*4*4/3},0);}
 function release(item){for(const p of item.parts){gl.deleteBuffer(p.vbo);gl.deleteBuffer(p.ibo);gl.deleteVertexArray(p.vao)}for(const t of item.textures)gl.deleteTexture(t);cache.delete(item.id)}
 function evict(needed=0){let used=[...cache.values()].reduce((s,x)=>s+x.gpuBytes,0);for(const item of [...cache.values()].sort((a,b)=>a.time-b.time)){if(used+needed<=limit)break;if(wanted.includes(item.id))continue;used-=item.gpuBytes;release(item)}}
 async function load(record){
  const res=await fetch(base+record.file);if(!res.ok)throw Error(res.status);
  const packed=await res.arrayBuffer();const data=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(data.byteLength!==record.bytes)throw Error('Incomplete native geometry');
  const textures=[],unique=new Map(),parts=[],item={id:record.id,parts,textures,gpuBytes:record.gpuBytes,time:performance.now()};
  try{
   for(const part of record.parts){
    const file=part.texture.file;let t=unique.get(file);
    if(!t){const img=new Image();img.src=base+file;await img.decode();t=gl.createTexture();textures.push(t);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);let upload=img;if(Math.max(img.width,img.height)>maxTexture){const scale=maxTexture/Math.max(img.width,img.height);upload=await createImageBitmap(img,{resizeWidth:Math.round(img.width*scale),resizeHeight:Math.round(img.height*scale),resizeQuality:'high'})}gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,upload);if(upload!==img)upload.close();gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const anis=gl.getExtension('EXT_texture_filter_anisotropic');if(anis)gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));unique.set(file,t)}
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(data,part.offset,part.vertices*24),gl.STATIC_DRAW);
    [[3,gl.FLOAT,false,0],[2,gl.FLOAT,false,12],[3,gl.UNSIGNED_BYTE,true,20],[1,gl.UNSIGNED_BYTE,false,23]].forEach(([n,type,norm,off],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,norm,24,off)});
    const ibo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(data,part.offset+part.vertices*24,part.indices),gl.STATIC_DRAW);parts.push({vao,vbo,ibo,indices:part.indices,texture:t});
   }
   if(!wanted.includes(record.id)){release(item);return}evict(record.gpuBytes);cache.set(record.id,item);
  }catch(e){release(item);throw e}
 }
 function updateStatus(){const shown=wanted.filter(id=>cache.has(id)).length;status.textContent=loading?'正在補入原始高清紋理…':shown?`近景高清 · ${shown} 個建築模型`:'放大或選擇建築，載入原始高清紋理';status.dataset.loaded=shown}
 async function pump(){
  for(const id of wanted){if(loading>=2)break;if(cache.has(id)||failed.has(id)||pending.has(id))continue;const rec=meta.models.find(x=>x.id===id);loading++;pending.add(id);updateStatus();load(rec).catch(e=>{failed.add(id);console.warn('HD texture unavailable',id,e.message)}).finally(()=>{loading--;pending.delete(id);updateStatus();requestDraw();pump()})}
 }
 const pending=new Set();
 function select(camera,axes,w,h){
  const ranks=[];
  for(const model of meta.models){const lo=model.bounds[0],hi=model.bounds[1];let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;for(let i=0;i<8;i++){const p=[i&1?hi[0]:lo[0],i&2?hi[1]:lo[1],i&4?hi[2]:lo[2]].map((v,j)=>v-camera.target[j]);const x=w/2+p.reduce((s,v,j)=>s+v*axes[0][j],0)*camera.scale,y=h/2+p.reduce((s,v,j)=>s+v*axes[1][j],0)*camera.scale;xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)}
   if(xmax<0||xmin>w||ymax<0||ymin>h||Math.max(xmax-xmin,ymax-ymin)<110)continue;
   const area=Math.max(0,Math.min(w,xmax)-Math.max(0,xmin))*Math.max(0,Math.min(h,ymax)-Math.max(0,ymin)),distance=Math.hypot((xmin+xmax-w)/2,(ymin+ymax-h)/2);if(area<8000||model.gpuBytes>limit)continue;ranks.push({model,score:area/(1+distance/Math.min(w,h))});
  }
  ranks.sort((a,b)=>b.score-a.score);let bytes=0;const next=[];for(const {model} of ranks){if(next.length>=modelLimit)break;if(bytes+model.gpuBytes>limit)continue;bytes+=model.gpuBytes;next.push(model.id)}
  if(next.join()===wanted.join()){updateStatus();return}
  wanted=next;for(const id of wanted)if(cache.has(id))cache.get(id).time=performance.now();evict();updateStatus();clearTimeout(timer);timer=setTimeout(pump,140);version++;
 }
 function draw(u){
  gl.uniform1i(u.building,1);gl.depthFunc(gl.LEQUAL);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-1);gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilMask(255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
  for(const id of wanted){const item=cache.get(id);if(!item)continue;for(const p of item.parts){gl.bindTexture(gl.TEXTURE_2D,p.texture);gl.bindVertexArray(p.vao);gl.drawElements(gl.TRIANGLES,p.indices,gl.UNSIGNED_INT,0)}}
  gl.disable(gl.POLYGON_OFFSET_FILL);gl.depthFunc(gl.LESS);
 }
 function releaseAll(){wanted=[];clearTimeout(timer);for(const item of [...cache.values()])release(item);updateStatus()}
 return {select,draw,releaseAll};
}
