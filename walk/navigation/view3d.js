'use strict';
// Orthographic camera. The overlay uses exactly the same projection in CSS pixels.
class CampusScene {
 constructor(canvas,tiles,paint,read){
  this.canvas=canvas;this.tiles=tiles;this.paint=paint;this.read=read;this.cache=new Map();this.tick=0;
 }
 init(){
  if(this.gl||this.disabled)return;
  this.disabled=true;
  const gl=this.canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
  if(!gl)return;
  const prog=gl.createProgram();
  function add(type,src){
   const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
   gl.attachShader(prog,s);gl.deleteShader(s);
  }
  add(gl.VERTEX_SHADER,`#version 300 es
   layout(location=0) in vec3 xyz;
   layout(location=1) in vec2 uv;
   uniform vec3 center;
   uniform vec4 rot;
   uniform vec2 scale;
   out vec2 st; out vec3 world;
   void main(){
    vec3 d=xyz-center;
    float rx=dot(d.xy,rot.xy),ry=dot(d.xy,vec2(-rot.y,rot.x));
    gl_Position=vec4(rx*scale.x,(d.z*rot.w-ry*rot.z)*scale.y,-(ry*rot.w+d.z*rot.z)/4000.,1.);
    st=uv;world=d;
   }`);
  add(gl.FRAGMENT_SHADER,`#version 300 es
   precision highp float;
   in vec2 st; in vec3 world;
   uniform sampler2D image;
   uniform int material;
   out vec4 color;
   void main(){
    if(material==3) {
      vec4 a=texture(image,st);
      if(a.a<0.5) discard;
      color=vec4(a.rgb,1.);
    } else {
      vec3 n=normalize(cross(dFdy(world),dFdx(world)));
      float light=dot(n,normalize(vec3(-.63,-.34,.76)));
      float f=.753+.203*light+.088*max(n.z,0.);
      vec3 base=material==0?vec3(.806,.85,.845):material==1?vec3(.932,.938,.916):vec3(1.,.998,.967);
      color=vec4(mix(vec3(.28,.38,.435),base,clamp((f-.44)*1.66,0.,1.)),1.);
    }
   }`);
  gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  this.uni=Object.fromEntries(['center','rot','scale','material'].map(k=>[k,gl.getUniformLocation(prog,k)]));
  this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.disabled=true;this.paint()});
  this.canvas.addEventListener('webglcontextrestored',()=>{this.lastKey=null;this.disabled=false;this.gl=null;this.white=null;this.cache.clear();this.paint()});
  this.gl=gl;this.disabled=false;
 }
 release(obj){
  const gl=this.gl;
  if(obj.buffer)gl.deleteBuffer(obj.buffer);
  for(const t of obj.textures?.values()||[])gl.deleteTexture(t);
 }
 async load(meta,entry,white){
  const gl=this.gl;
  try{
   const {bin,images}=await this.read(white?'white':meta.id);
   if(bin.byteLength!==meta.parts.reduce((v,p)=>v+p.count,0)*(white?12:20))throw Error('数据长度不符');
   if(!white&&this.cache.get(meta.id)!==entry)return;
   entry.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,entry.buffer);
   gl.bufferData(gl.ARRAY_BUFFER,bin,gl.STATIC_DRAW);
   if(!white){
    entry.textures=new Map();
    for(const file of new Set(meta.parts.map(p=>p.image))){
     const image=new Image();image.src=images[file];await image.decode();
     if(this.cache.get(meta.id)!==entry)return;
     const tex=gl.createTexture();entry.textures.set(file,tex);
     gl.bindTexture(gl.TEXTURE_2D,tex);
     gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
     gl.generateMipmap(gl.TEXTURE_2D);
    }
   }
   if(gl.getError()!==gl.NO_ERROR)throw Error('图形资源不足');
   entry.ready=true;
  }catch(e){entry.error=e.message;this.release(entry)}
  this.paint();
 }
 // A long route can cross a whole photo interval between slow frames.
 // Prefetch only upcoming focus tiles. Never borrow an image for another step.
 warm(route,c){
  if(!this.gl||this.disabled)return;
  let slots=2-[...this.cache.values()].filter(e=>!e.error&&!e.ready).length;
  if(slots<=0)return;
  const wanted=new Set();
  for(let i=c.s.i;i<route.steps.length&&wanted.size<4;i++){
   const s=route.steps[i];if(!s.aerial.eligible)continue;
   for(const [x,y] of s.xyz)for(const meta of this.tiles){
    const [l,t,r,b]=meta.bounds;
    if(x<l-1||x>r+1||y<t-1||y>b+1)continue;
    wanted.add(meta.id);
    let e=this.cache.get(meta.id);
    if(!e){
     if(this.cache.size>=10){
      const old=[...this.cache].filter(([id,v])=>!wanted.has(id)&&v.time<this.tick-1&&(v.ready||v.error)).sort((a,b)=>a[1].time-b[1].time)[0];
      if(!old)return;
      this.release(old[1]);this.cache.delete(old[0]);
     }
     e={meta};this.cache.set(meta.id,e);this.load(meta,e,false);slots--;
    }
    e.time=this.tick;if(slots<=0||wanted.size>=4)return;
   }
  }
 }
 renderMesh(entry,isWhite){
  const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,entry.buffer);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,isWhite?12:20,0);
  if(isWhite)gl.disableVertexAttribArray(1);
  else{gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12)}
  for(const part of entry.meta.parts){
   if(part.box&&!this.inView(part.box))continue;
   if(!isWhite)gl.bindTexture(gl.TEXTURE_2D,entry.textures.get(part.image));
   gl.uniform1i(this.uni.material,isWhite?{building:2,road:1,terrain:0}[part.kind]:3);
   gl.drawArrays(gl.TRIANGLES,part.start,part.count);
  }
 }
 draw(cam,p,w,h,ratio,wantPhoto,longRoute=false){
  try{this.init()}catch(e){this.disabled=true}
  if(this.disabled)return {actual:'map',warning:'此设备无法运行 WebGL 2，保留二维进度'};
  const gl=this.gl,cv=this.canvas;this.tick++;
  const W=Math.round(w*ratio),H=Math.round(h*ratio);
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
  const startDrawing=(key)=>{
   const sig=[key,W,H,cam.scale,...cam.center,cam.c,cam.s,cam.t].join('/');
   if(this.lastKey===sig)return false;
   this.lastKey=sig;
   gl.viewport(0,0,W,H);gl.clearColor(.82,.87,.88,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   this.inView=([l,t,z,r,b,hz])=>{
     const [x,y]=cam.project([(l+r)/2,(t+b)/2,(z+hz)/2]);
     const dx=(r-l)*.5,dy=(b-t)*.5,dz=(hz-z)*.5;
     return Math.abs(x-w/2)<=w/2+cam.scale*(dx*Math.abs(cam.c)+dy*Math.abs(cam.s))&&
       Math.abs(y-h/2)<=h/2+cam.scale*((dx*Math.abs(cam.s)+dy*Math.abs(cam.c))*cam.t+dz*cam.u);
   };return true;
  };
  gl.uniform3fv(this.uni.center,cam.center);
  gl.uniform4fv(this.uni.rot,[cam.c,cam.s,cam.t,cam.u]);
  gl.uniform2f(this.uni.scale,2*cam.scale/w,2*cam.scale/h);
  let warning='';
  if(wantPhoto){
   const [x,y]=p;
   const dist=({bounds:[l,t,r,b]})=>Math.hypot(Math.max(l-x,x-r,0),Math.max(t-y,y-b,0));
   const radius=Math.min(longRoute?175:360,Math.hypot(w,h/cam.t)/cam.scale*.51+28);
   const visible=this.tiles.filter(t=>dist(t)<radius).sort((a,b)=>dist(a)-dist(b)).slice(0,longRoute?7:18);
   this.focus=visible.filter(t=>dist(t)<1);
   const active=[];
   let running=[...this.cache.values()].filter(e=>!e.error&&!e.ready).length;
   for(const meta of visible){
    let e=this.cache.get(meta.id);
    if(!e&&running<(longRoute?2:3)){
     e={meta};this.cache.set(meta.id,e);running++;this.load(meta,e,false);
    }
    if(e){e.time=this.tick;if(e.ready)active.push(e)}
   }
   for(const [id,e] of this.cache)if(this.cache.size>(longRoute?10:20)&&e.time<this.tick-1){this.release(e);this.cache.delete(id)}
   const focus=this.focus.map(t=>this.cache.get(t.id));
   if(!focus.length||focus.some(e=>e?.error))warning='当前航拍瓦片缺失或读取失败';
   else if(focus.some(e=>!e?.ready))warning='航拍瓦片载入中';
   else{
    if(startDrawing('air'+active.map(e=>e.meta.id).sort().join(',')))for(const e of active)this.renderMesh(e,false);
    return {actual:'aerial',tiles:active.map(e=>e.meta.id),focus:this.focus.map(t=>t.id),
     partial:active.length<visible.length?'周边瓦片未齐':w/cam.scale>540?'仅载入当前位置附近航拍，灰底为未显示区域':''};
   }
  }
  if(warning==='航拍瓦片载入中'&&!this.white)return {actual:'map',warning};
  if(!this.white){
   this.white={meta:window.atlasMeta.white};
   this.load(this.white.meta,this.white,true);
  }
  if(this.white.ready){if(startDrawing("white"))this.renderMesh(this.white,true);return {actual:'white',warning}}
  return {actual:'map',warning:[warning,this.white.error?'白模读取失败':'白模载入中'].filter(Boolean).join(' · ')};
 }
}
