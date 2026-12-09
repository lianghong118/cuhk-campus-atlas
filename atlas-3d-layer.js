"use strict";
/* 實景立面圖層：在主地圖 2D 畫布之下，用與主地圖相同的正交相機繪製
   isometric/orbit-assets 的地政總署原生模型。頂點、UV、紋理均原樣使用，
   著色器與 isometric/orbit.js 相同（含 AI 材質美化）。 */
function createAtlas3DLayer({canvas,base='isometric/',status,onReady,groundRef}){
  const vertex=`#version 300 es
layout(location=0) in vec3 position;layout(location=1) in vec2 uv;layout(location=2) in vec3 rgb;layout(location=3) in float cell;
uniform mat3 axes;uniform vec3 target,scale;out vec2 vuv;out vec3 vrgb;out vec3 world;flat out int slot;
void main(){vec3 p=axes*(position-target);gl_Position=vec4(p*scale,1.);vuv=uv;vrgb=rgb;world=position;slot=int(cell+.5);}`;
  const fragment=`#version 300 es
precision highp float;in vec2 vuv;in vec3 vrgb;in vec3 world;flat in int slot;
uniform sampler2D tex,aiTex;uniform bool relief,building,beautify;uniform float atlasSlot,atlasGrid,strength;out vec4 outColor;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
void main(){
 vec4 c=vec4(1.);vec2 p=fract(vuv),factor=vec2(1.);
 if(slot!=255){
  if(slot<254){float grid=atlasGrid;p=(vec2(float(slot%int(grid)),float(slot/int(grid)))*atlasSlot+1.+p*(atlasSlot-2.))/(atlasSlot*grid);factor=vec2((atlasSlot-2.)/(atlasSlot*grid));}
  c=textureGrad(tex,p,dFdx(vuv)*factor,dFdy(vuv)*factor);if(c.a<.39)discard;
 }
 vec3 source=c.rgb;
 if(building&&beautify&&!relief&&slot!=255){
  // Local detail enhancement follows the existing UV pixels, never adds windows.
  vec2 texel=1./vec2(textureSize(tex,0));vec2 uvMin=vec2(0.),uvMax=vec2(1.);
  if(slot<254){vec2 origin=vec2(float(slot%int(atlasGrid)),float(slot/int(atlasGrid)))/atlasGrid;uvMin=origin+texel;uvMax=origin+vec2(1./atlasGrid)-texel;}
  vec3 l=textureGrad(tex,clamp(p-vec2(texel.x,0.),uvMin,uvMax),dFdx(vuv)*factor,dFdy(vuv)*factor).rgb;
  vec3 r=textureGrad(tex,clamp(p+vec2(texel.x,0.),uvMin,uvMax),dFdx(vuv)*factor,dFdy(vuv)*factor).rgb;
  vec3 t=textureGrad(tex,clamp(p-vec2(0.,texel.y),uvMin,uvMax),dFdx(vuv)*factor,dFdy(vuv)*factor).rgb;
  vec3 b=textureGrad(tex,clamp(p+vec2(0.,texel.y),uvMin,uvMax),dFdx(vuv)*factor,dFdy(vuv)*factor).rgb;
  vec3 average=(l+r+t+b)*.25,lo=min(c.rgb,min(min(l,r),min(t,b))),hi=max(c.rgb,max(max(l,r),max(t,b)));
  source=clamp(c.rgb+(c.rgb-average)*1.65*strength,lo-.035,hi+.035);
 }
 vec3 outRgb=source*vrgb;
 if(building&&beautify&&!relief){
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));float lum=luma(source);
  vec2 quadrant=abs(n.z)>.72?vec2(1.,1.):lum<.25?vec2(0.,1.):(source.b>source.r*1.08||lum<.48)?vec2(1.,0.):vec2(0.,0.);
  vec2 grain=fract((world.xy+vec2(world.z*.73,world.z*.29))*.17);
  vec3 material=texture(aiTex,(quadrant+.08+grain*.84)*.5).rgb;
  // Stronger common palette, with restrained original hue retained for landmarks.
  float cleanLum=mix(lum,smoothstep(.06,.92,lum),.7*strength);
  material*=cleanLum/max(luma(material),.01);
  // 主地圖版：保留更多原圖色相、提高飽和並略為暖調，減少整體偏灰；不加任何窗格或細部。
  vec3 clean=mix(source,material,.5*strength);
  clean=mix(vec3(luma(clean)),clean,1.+.85*strength);
  // 日光分級：受光面偏暖、背光面偏冷，加強明暗對比，取代原來一片灰白。
  float sun=smoothstep(.45,.95,luma(vrgb));
  vec3 grade=mix(vec3(.9,.95,1.06),vec3(1.08,1.02,.9),sun);
  vec3 light=pow(vrgb,vec3(1.+.25*strength));
  outRgb=clamp(clean*light*mix(vec3(1.),grade,strength)*(1.+.04*strength),0.,1.);
 }
 if(relief)outRgb=vec3(.85,.86,.81)*(.40+.65*max(max(vrgb.r,vrgb.g),vrgb.b));outColor=vec4(outRgb,1.);
}`;
  let gl=null,engine=null,loading=null,error='',frame=null,pending=false,hd=null;
  let depthProgram=null,depthTarget=null,depthMap=null,depthFrame=null,paintCount=0,groundGrid=null;
  const depthFragment=`#version 300 es
precision highp float;out vec4 outColor;
void main(){float d=gl_FragCoord.z*16777215.;outColor=vec4(floor(d/65536.)/255.,mod(floor(d/256.),256.)/255.,mod(d,256.)/255.,1.);}`;
  const look={beautify:true,strength:.85};
  const report=text=>{if(status)status(text)};
  function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
  async function asset(url,method){const res=await fetch(base+'orbit-assets/'+url);if(!res.ok)throw Error(url+' '+res.status);return res[method]()}
  async function texture(url){
    // fetch + createImageBitmap：背景分頁中也能解碼（Image.decode 會等到分頁可見）。
    const res=await fetch(url);if(!res.ok)throw Error(url+' '+res.status);
    const im=await createImageBitmap(await res.blob(),{premultiplyAlpha:'none'});const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);im.close();gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const anis=gl.getExtension('EXT_texture_filter_anisotropic');if(anis)gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }
  async function init(){
    gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,stencil:true});
    if(!gl)throw Object.assign(Error('no-webgl2'),{code:'no-webgl2'});
    const prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
    const meta=await asset('scene.json','json');
    const zip=typeof DecompressionStream!=='undefined';
    const total=meta.chunks.length+meta.pages.length+1;let done=0;
    const tick=()=>{done++;report({key:'loading',percent:Math.round(done/total*100)})};
    report({key:'loading',percent:0});
    const parts=await Promise.all(meta.chunks.map(async c=>{
      let data=await asset(zip&&c.gzip?c.gzip:c.file,'arrayBuffer');
      if(zip&&c.gzip)data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(data.byteLength!==c.bytes)throw Error('幾何分檔未完整載入');tick();return new Uint8Array(data);
    }));
    const joined=new Uint8Array(meta.bytes);let cursor=0;for(const p of parts){joined.set(p,cursor);cursor+=p.byteLength}
    if(cursor!==meta.bytes)throw Error('幾何檔未完整載入');const data=joined.buffer;
    // 圖集頁限 6 個並行、失敗重試一次，避免一次發出 45 個請求。
    const textures=new Array(meta.pages.length);let next=0;
    await Promise.all(Array.from({length:6},async()=>{
      while(next<meta.pages.length){const i=next++,url=base+'orbit-assets/'+meta.pages[i];
        textures[i]=await texture(url).catch(()=>texture(url));tick();}
    }));
    const aiTexture=await texture(base+'evidence/ai/architectural-materials.png');tick();
    const batches=[];
    for(const batch of meta.batches){
      const {vertices,offset,indices}=batch,vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(data,offset,vertices*24),gl.STATIC_DRAW);
      [[3,gl.FLOAT,false,0],[2,gl.FLOAT,false,12],[3,gl.UNSIGNED_BYTE,true,20],[1,gl.UNSIGNED_BYTE,false,23]].forEach(([num,type,norm,off],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,num,type,norm,24,off)});
      const idx=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,idx);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(data,offset+vertices*24,indices),gl.STATIC_DRAW);
      batches.push({...batch,vao});
      if(batch.family===0&&groundRef)collectGround(new Float32Array(data,offset,vertices*6),new Uint32Array(data,offset+vertices*24,indices));
    }
    finishGround();
    depthProgram=gl.createProgram();gl.attachShader(depthProgram,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(depthProgram,shader(gl.FRAGMENT_SHADER,depthFragment));gl.linkProgram(depthProgram);
    if(!gl.getProgramParameter(depthProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(depthProgram));
    gl.useProgram(prog);
    engine={prog,du:Object.fromEntries(['axes','target','scale'].map(n=>[n,gl.getUniformLocation(depthProgram,n)])),batches,textures,u:Object.fromEntries(['axes','target','scale','relief','building','beautify','strength','atlasSlot','atlasGrid','tex','aiTex'].map(n=>[n,gl.getUniformLocation(prog,n)]))};
    gl.uniform1i(engine.u.tex,0);gl.uniform1i(engine.u.aiTex,1);gl.uniform1f(engine.u.atlasSlot,meta.atlasSlot||256);gl.uniform1f(engine.u.atlasGrid,meta.atlasGrid||8);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,aiTexture);gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.STENCIL_TEST);gl.clearColor(0,0,0,0);
    report({key:'ready'});
    if(zip&&typeof createAtlasHD==='function'){
      createAtlasHD(gl,schedule,{set textContent(text){report({key:'hd',text})},dataset:{}},base+'orbit-assets/')
        .then(h=>{hd=h;schedule()}).catch(e=>{report({key:'hd-failed'});console.warn(e)});
    }
  }
  // 模型地面高程網格（4 m）：每格取最接近 DTM 的地面三角形高程，避免把橋下路線抬到橋面。
  const cell=4;let groundBest=null,groundCols=0,groundRows=0;
  function collectGround(floats,index){
    if(!groundBest){groundCols=Math.ceil(2000/cell);groundRows=Math.ceil(2200/cell);groundBest=new Float32Array(groundCols*groundRows).fill(NaN)}
    for(let t=0;t<index.length;t+=3){
      const a=index[t]*6,b=index[t+1]*6,c=index[t+2]*6;
      const ax=floats[a],ay=floats[a+1],az=floats[a+2],bx=floats[b],by=floats[b+1],bz=floats[b+2],cx=floats[c],cy=floats[c+1],cz=floats[c+2];
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<1e-6)continue;
      const i0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)/cell-.5)),i1=Math.min(groundCols-1,Math.floor(Math.max(ax,bx,cx)/cell-.5));
      const j0=Math.max(0,Math.ceil(Math.min(ay,by,cy)/cell-.5)),j1=Math.min(groundRows-1,Math.floor(Math.max(ay,by,cy)/cell-.5));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=(i+.5)*cell,y=(j+.5)*cell;
        const l1=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det,l2=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det,l3=1-l1-l2;
        if(l1<-1e-5||l2<-1e-5||l3<-1e-5)continue;
        const z=l1*az+l2*bz+l3*cz,k=j*groundCols+i,old=groundBest[k],ref=groundRef(x,y);
        if(Number.isNaN(old)||Math.abs(z-ref)<Math.abs(old-ref))groundBest[k]=z;
      }
    }
  }
  function finishGround(){
    if(!groundBest)return;
    const delta=new Float32Array(groundBest.length);
    for(let j=0;j<groundRows;j++)for(let i=0;i<groundCols;i++){const k=j*groundCols+i,z=groundBest[k];delta[k]=Number.isNaN(z)?0:z-groundRef((i+.5)*cell,(j+.5)*cell)}
    groundGrid={delta,cols:groundCols,rows:groundRows};groundBest=null;
  }
  // 模型地面與 DTM 的差（m），雙線性插值；無模型地面處為 0。
  function groundDelta(x,y){
    if(!groundGrid)return 0;const {delta,cols,rows}=groundGrid;
    const u=Math.min(Math.max(x/cell-.5,0),cols-1.001),v=Math.min(Math.max(y/cell-.5,0),rows-1.001),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*cols+i;
    return (delta[k]*(1-a)+delta[k+1]*a)*(1-b)+(delta[k+cols]*(1-a)+delta[k+cols+1]*a)*b;
  }
  // 深度圖：以 1/3 解像度畫一遍地面與建築的深度，用於判斷路線／電梯是否在模型後方或樓內。
  const depthScale=3;
  function readDepth(){
    if(!engine||!frame)return null;
    if(depthMap&&depthFrame===paintCount)return depthMap;
    const f=frame,w=Math.max(1,Math.ceil(f.width/depthScale)),h=Math.max(1,Math.ceil(f.height/depthScale));
    if(!depthTarget||depthTarget.w!==w||depthTarget.h!==h){
      if(depthTarget){gl.deleteFramebuffer(depthTarget.fb);gl.deleteTexture(depthTarget.tex);gl.deleteRenderbuffer(depthTarget.rb)}
      const fb=gl.createFramebuffer(),tex=gl.createTexture(),rb=gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
      depthTarget={fb,tex,rb,w,h,pixels:new Uint8Array(w*h*4)};
    }
    const {a,target}=cameraFor(f),du=engine.du;
    gl.bindFramebuffer(gl.FRAMEBUFFER,depthTarget.fb);gl.viewport(0,0,w,h);gl.disable(gl.STENCIL_TEST);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(depthProgram);
    gl.uniformMatrix3fv(du.axes,false,[a[0][0],a[1][0],a[2][0],a[0][1],a[1][1],a[2][1],a[0][2],a[1][2],a[2][2]]);
    gl.uniform3fv(du.target,target);gl.uniform3f(du.scale,2*f.scale/f.width,-2*f.scale/f.height,-1/4500);
    for(const b of engine.batches){if(b.family===2)continue;gl.bindVertexArray(b.vao);gl.drawElements(gl.TRIANGLES,b.indices,gl.UNSIGNED_INT,0)}
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,depthTarget.pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.useProgram(engine.prog);gl.enable(gl.STENCIL_TEST);
    depthMap={w,h,pixels:depthTarget.pixels,a,pivot:f.pivot};depthFrame=paintCount;return depthMap;
  }
  // world 為 mPD 坐標；screen 為主地圖 CSS 像素。返回 true 表示有模型表面擋在前面。
  function hidden(world,screen,tolerance=.9){
    const m=readDepth();if(!m)return false;
    const i=Math.floor(screen[0]/depthScale),j=m.h-1-Math.floor(screen[1]/depthScale);
    if(i<0||j<0||i>=m.w||j>=m.h)return false;
    const k=(j*m.w+i)*4,p=m.pixels;if(!p[k+3])return false;
    const ndc=((p[k]*65536+p[k+1]*256+p[k+2])/16777215)*2-1,surface=-ndc*4500;
    const d=world.map((v,n)=>v-m.pivot[n]),point=d[0]*m.a[2][0]+d[1]*m.a[2][1]+d[2]*m.a[2][2];
    return surface>point+tolerance;
  }
  function ensure(){
    if(!loading)loading=init().then(()=>{if(onReady)onReady()},e=>{error=e.code||'failed';report({key:error});console.warn('實景立面未能載入',e)});
    return loading;
  }
  function schedule(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint()})}}
  // frame: {width,height,scale,angle,tilt,pivot:[x,y,zMpd],centerY}，與主地圖 project() 同一投影。
  function render(next){frame=next;canvas.hidden=!next;if(next)paint()}
  function axesFor(f){
    const c=Math.cos(f.angle),s=Math.sin(f.angle),st=Math.sin(f.tilt),ct=Math.cos(f.tilt);
    return [[c,-s,0],[s*st,c*st,-ct],[s*ct,c*ct,st]];
  }
  function cameraFor(f){
    const a=axesFor(f);
    // 主地圖畫面中心在 0.54 高度；把目標點沿畫面縱軸移動，使 GL 的中心與之重合。
    const shift=(f.centerY-f.height/2)/f.scale,target=f.pivot.map((v,i)=>v-a[1][i]*shift);
    return {a,target};
  }
  function paint(){
    if(!engine||!frame)return;
    paintCount++;
    const f=frame,dpr=Math.min(devicePixelRatio||1,2),w=f.width,h=f.height;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    const {a,target}=cameraFor(f),u=engine.u;
    gl.viewport(0,0,canvas.width,canvas.height);gl.stencilMask(255);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
    gl.uniformMatrix3fv(u.axes,false,[a[0][0],a[1][0],a[2][0],a[0][1],a[1][1],a[2][1],a[0][2],a[1][2],a[2][2]]);
    gl.uniform3fv(u.target,target);gl.uniform3f(u.scale,2*f.scale/w,-2*f.scale/h,-1/4500);
    gl.uniform1i(u.relief,false);gl.uniform1i(u.beautify,look.beautify);gl.uniform1f(u.strength,look.strength);
    canvas.dataset.appearance=look.beautify?'ai-material':'original';
    let hdDrawn=false;if(hd)hd.select({target,scale:f.scale},a,w,h);
    for(const b of engine.batches){
      if(b.family===2&&!hdDrawn){hd?.draw(u);hdDrawn=true}
      gl.stencilFunc(b.family===2?gl.EQUAL:gl.ALWAYS,b.family===1?1:0,255);gl.stencilMask(b.family===1?255:0);gl.stencilOp(gl.KEEP,gl.KEEP,b.family===1?gl.REPLACE:gl.KEEP);
      gl.uniform1i(u.building,!!b.building);gl.bindTexture(gl.TEXTURE_2D,engine.textures[Math.max(0,b.page)]);gl.bindVertexArray(b.vao);gl.drawElements(gl.TRIANGLES,b.indices,gl.UNSIGNED_INT,0);
    }
    if(!hdDrawn)hd?.draw(u);
    canvas.dataset.ready='true';
  }
  function setLook(next){Object.assign(look,next);schedule()}
  function release(){if(hd?.releaseAll)hd.releaseAll()}
  return {ensure,render,setLook,release,hidden,groundDelta,get ready(){return Boolean(engine)},get error(){return error},get look(){return {...look}}};
}
