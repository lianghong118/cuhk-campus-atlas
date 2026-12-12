'use strict';
const el=id=>document.getElementById(id), canvas=el('scene'),places=new Map(ATLAS.places.map(p=>[p.key,p]));
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,stencil:true});
const terrainBase=createAtlasFoundation('../blender/foundation.gz?v=9a5b7f1c',schedule);
const camera={yaw:135,pitch:35.264,scale:1,target:[0,0,0],selected:'',pan:false};
let engine=null,pending=false,bounds=[],pinState=new Map(),gesture=null,reviewCases=[],activeCase=null;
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
  vec3 clean=mix(source,material,.79*strength);
  clean=mix(clean,vec3(cleanLum),.08*strength);
  outRgb=clamp(clean*vrgb,0.,1.);
 }
 if(relief)outRgb=vec3(.85,.86,.81)*(.40+.65*max(max(vrgb.r,vrgb.g),vrgb.b));outColor=vec4(outRgb,1.);
}`;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
async function asset(url,method){const res=await fetch('orbit-assets/'+url,{cache:'no-store'});if(!res.ok)throw Error(url+' '+res.status);return res[method]()}
async function texture(file){
  const im=new Image();im.src='orbit-assets/'+file;await im.decode();const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const anis=gl.getExtension('EXT_texture_filter_anisotropic');if(anis)gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));return t;
}
// The old exhibit extruded its outline exactly 32 m straight down. Keep
// the same source mesh for section review, skipping only the display skirt
// when the Blender ground is present. Real walls and bridge faces stay.
function withoutSkirt(vertices,triangles){
 const kept=[];
 function edge(a,b){
  const i=6*a,j=6*b;
  return vertices[i]===vertices[j]&&vertices[i+1]===vertices[j+1]&&Math.abs(Math.abs(vertices[i+2]-vertices[j+2])-32)<.001;
 }
 for(let i=0;i<triangles.length;i+=3){
  const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
  if(!edge(a,b)&&!edge(b,c)&&!edge(c,a))kept.push(a,b,c);
 }
 return new Uint32Array(kept);
}
async function init(){
 if(!gl)throw Error('瀏覽器未提供 WebGL 2，可返回等距圖幅。');
 const prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(prog);
 if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
 const meta=await asset('scene.json','json');
 const chunks=meta.chunks||[{file:'campus.bin',bytes:meta.bytes}];
 const parts=await Promise.all(chunks.map(async c=>{let data=await asset(c.gzip&&typeof DecompressionStream!=='undefined'?c.gzip:c.file,'arrayBuffer');if(c.gzip&&typeof DecompressionStream!=='undefined')data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();if(data.byteLength!==c.bytes)throw Error('幾何分檔未完整載入');return new Uint8Array(data)}));
 const joined=new Uint8Array(meta.bytes);let cursor=0;for(const p of parts){joined.set(p,cursor);cursor+=p.byteLength}const data=joined.buffer;
 if(cursor!==meta.bytes)throw Error('幾何檔未完整載入');
 const textures=await Promise.all(meta.pages.map(texture));const aiTexture=await texture('../evidence/ai/architectural-materials.png');const batches=[];
 for(const batch of meta.batches){
  const {vertices,offset,indices}=batch,vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(data,offset,vertices*24),gl.STATIC_DRAW);
  [[3,gl.FLOAT,false,0],[2,gl.FLOAT,false,12],[3,gl.UNSIGNED_BYTE,true,20],[1,gl.UNSIGNED_BYTE,false,23]].forEach(([num,type,norm,off],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,num,type,norm,24,off)});
  const idx=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,idx);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(data,offset+vertices*24,indices),gl.STATIC_DRAW);
  if(batch.family===0){const floats=new Float32Array(data,offset,vertices*6);for(let i=0;i<vertices;i+=7)bounds.push([floats[i*6],floats[i*6+1],floats[i*6+2]])}
  let open=null;
  if(batch.family===0&&batch.page<0){
   const tris=withoutSkirt(new Float32Array(data,offset,vertices*6),new Uint32Array(data,offset+vertices*24,indices));
   open={buffer:gl.createBuffer(),count:tris.length};
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,open.buffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,tris,gl.STATIC_DRAW);
  }
  batches.push({...batch,vao,idx,open});
 }
 engine={prog,textures,batches,aiTexture,u:Object.fromEntries(['axes','target','scale','relief','building','beautify','strength','atlasSlot','atlasGrid','tex','aiTex'].map(n=>[n,gl.getUniformLocation(prog,n)]))};
 gl.uniform1i(engine.u.tex,0);gl.uniform1i(engine.u.aiTex,1);gl.uniform1f(engine.u.atlasSlot,meta.atlasSlot||256);gl.uniform1f(engine.u.atlasGrid,meta.atlasGrid||8);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,aiTexture);gl.activeTexture(gl.TEXTURE0);
 gl.enable(gl.DEPTH_TEST);gl.enable(gl.STENCIL_TEST);gl.clearColor(244/255,244/255,235/255,1);el('load').hidden=true;
 const query=new URLSearchParams(location.search),caseId=query.get('case');
 if(caseId){const res=await fetch('evidence/14-model-review.json',{cache:'no-store'});if(!res.ok)throw Error('接點記錄未載入');reviewCases=(await res.json()).items}
 if(caseId&&reviewCases.some(r=>r.model===caseId))focusCase(caseId);else focus(query.get('place')||'');
 const accessId=query.get('accessCase');if(accessId){const r=await fetch('evidence/campus-access/review.json',{cache:'no-store'});if(r.ok){const row=(await r.json()).items.find(v=>v.id===accessId);if(row){el('card').hidden=false;el('title').textContent=row.name;el('note').textContent=row.status+' · '+row.note;el('note').classList.toggle('flag',/待核|衝突/.test(row.status));el('evidence').href='access.html';el('evidence').textContent='查看全校排查清單 ↗';history.replaceState(null,'',location.pathname+'?place='+encodeURIComponent(row.place)+'&accessCase='+encodeURIComponent(accessId));}}}
 canvas.dataset.ready='true';
 if(typeof DecompressionStream!=='undefined')createAtlasHD(gl,schedule,el('hd-status')).then(hd=>{engine.hd=hd;schedule()}).catch(e=>{el('hd-status').textContent='目前顯示基礎紋理。';console.warn(e)});
}
function axes(){
 const y=camera.yaw*Math.PI/180,p=camera.pitch*Math.PI/180,c=Math.cos(y),s=Math.sin(y),h=Math.cos(p),v=Math.sin(p);
 return [[s,-c,0],[c*v,s*v,-h],[c*h,s*h,v]];
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function schedule(){if(!pending){pending=true;requestAnimationFrame(draw)}}
function draw(){
 pending=false;if(!engine)return;const dpr=Math.min(devicePixelRatio||1,2),w=canvas.clientWidth,h=canvas.clientHeight;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 gl.viewport(0,0,canvas.width,canvas.height);gl.stencilMask(255);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
 const a=axes(),u=engine.u;
 if(el('ground').checked&&!el('relief').checked&&terrainBase.loaded){
  const scale=[2*camera.scale/w,-2*camera.scale/h,-1/24000],m=new Float32Array(16);
  for(let i=0;i<3;i++){
   for(let j=0;j<3;j++)m[j*4+i]=a[i][j]*scale[i];
   m[12+i]=-dot(a[i],camera.target)*scale[i];
  }
  m[15]=1;gl.disable(gl.STENCIL_TEST);terrainBase.paint(gl,m);gl.enable(gl.STENCIL_TEST);
  gl.useProgram(engine.prog);canvas.dataset.foundation='blender';
 }else delete canvas.dataset.foundation;
 gl.uniformMatrix3fv(u.axes,false,[a[0][0],a[1][0],a[2][0],a[0][1],a[1][1],a[2][1],a[0][2],a[1][2],a[2][2]]);
 gl.uniform3fv(u.target,camera.target);gl.uniform3f(u.scale,2*camera.scale/w,-2*camera.scale/h,-1/4500);gl.uniform1i(u.relief,el('relief').checked);gl.uniform1i(u.beautify,el('beautify').checked);gl.uniform1f(u.strength,Number(el('ai-strength').value)/100);canvas.dataset.appearance=el('beautify').checked?'ai-material':'original';
 let hdDrawn=false;if(engine.hd)engine.hd.select(camera,a,w,h);
 for(const b of engine.batches){
  if(b.family===2&&!hdDrawn){engine.hd?.draw(u);hdDrawn=true;}
  if((b.family===2&&!el('trees').checked)||(b.family===0&&!el('ground').checked))continue;
  gl.stencilFunc(b.family===2?gl.EQUAL:gl.ALWAYS,b.family===1?1:0,255);gl.stencilMask(b.family===1?255:0);gl.stencilOp(gl.KEEP,gl.KEEP,b.family===1?gl.REPLACE:gl.KEEP);
  gl.uniform1i(u.building,!!b.building);gl.bindTexture(gl.TEXTURE_2D,engine.textures[Math.max(0,b.page)]);gl.bindVertexArray(b.vao);
  const open=b.open&&canvas.dataset.foundation;
  if(b.open)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,open?b.open.buffer:b.idx);
  gl.drawElements(gl.TRIANGLES,open?b.open.count:b.indices,gl.UNSIGNED_INT,0);
 }
 if(!hdDrawn)engine.hd?.draw(u);
 const trace=el('access-trace');trace.replaceChildren();const chosen=(ATLAS.connections||[]).find(r=>r.key===camera.selected);
 if(chosen&&el('xray').checked){trace.setAttribute('viewBox',`0 0 ${w} ${h}`);const paths=chosen.tracePaths||[];for(const points of paths){const path=points.map((pt,i)=>{const d=pt.map((v,j)=>v-camera.target[j]);return (i?'L':'M')+(w/2+dot(d,a[0])*camera.scale)+','+(h/2+dot(d,a[1])*camera.scale)}).join(' ');for(let j=0;j<2;j++){const node=document.createElementNS('http://www.w3.org/2000/svg','path');node.setAttribute('d',path);node.setAttribute('class',j?'trace-over':'trace-under');trace.append(node)}}}
 const pins=el('entry-pins');pins.replaceChildren();const connection=(ATLAS.connections||[]).find(r=>r.key===camera.selected);
 if(connection&&el('entries').checked){const short={CHAN:['陳震夏 10/F','湯若望側'],ENG:['何善衡 5/F','蒙民偉工程 9/F'],CCLINK:['龔約翰連橋口','梁鳳儀連橋口'],YIAACCESS:['地下入口側','上層通道']};for(const [i,entry] of connection.entries.entries()){const d=entry.world.map((v,i)=>v-camera.target[i]),x=w/2+dot(d,a[0])*camera.scale,y=h/2+dot(d,a[1])*camera.scale;if(x<0||x>w||y<0||y>h)continue;const button=document.createElement('button');button.className='entry-pin';button.textContent=short[connection.key]?.[i]||entry.name;button.title=entry.name;button.setAttribute('aria-label',entry.name);button.style.left=Math.max(58,Math.min(w-58,x))+'px';button.style.top=y+'px';button.onclick=()=>{camera.target=[...entry.world];camera.target[2]+=1;camera.scale=Math.min(canvas.clientWidth/28,canvas.clientHeight/30);schedule()};pins.append(button)}}
 const angle=(Math.round(camera.yaw)%360+360)%360;el('bearing').value=angle;el('angle').value=angle+'°';canvas.dataset.bearing=angle;
 const p=activeCase?{world:activeCase.wall,name:activeCase.name+' · 原牆腳'}:connection?null:places.get(camera.selected),pin=el('pin');pin.hidden=!p;
 if(p){const delta=p.world.map((n,i)=>n-camera.target[i]);const x=w/2+dot(delta,a[0])*camera.scale,y=h/2+dot(delta,a[1])*camera.scale;
 pin.hidden=x<0||x>w||y<0||y>h;pin.textContent=p.name;pin.style.left=x+'px';pin.style.top=y+'px'}
}
function fit(){
 if(!bounds.length)return;const a=axes(),xs=[Infinity,-Infinity],ys=[Infinity,-Infinity];
 for(const p of bounds){const x=dot(p,a[0]),y=dot(p,a[1]);xs[0]=Math.min(xs[0],x);xs[1]=Math.max(xs[1],x);ys[0]=Math.min(ys[0],y);ys[1]=Math.max(ys[1],y)}
 const x=(xs[0]+xs[1])/2,y=(ys[0]+ys[1])/2;camera.target=a[0].map((v,i)=>v*x+a[1][i]*y);
 camera.scale=.94*Math.min(canvas.clientWidth/(xs[1]-xs[0]),canvas.clientHeight/(ys[1]-ys[0]));
}
const preferred={LSKLINK:250,PMHLINK:60,SCILINK:180,NALINK:230,THEOLINK:60,FIHLINK:220,ERBLOW:60,MMWNORTH:225,WMYACCESS:45,YIAACCESS:135,CHAN:215,ENG:75,CCLINK:135,C41A:135,C41B:135,U9:135,S7:125,U11:215,C39A:135,C31:272,N7A:315,ARENA:75,GATE:35,BEACON:35};
function focus(key,resetDirection=true){
 el('note').classList.remove('flag');el('evidence').textContent='查看實物圖及資料 ↗';activeCase=null;el('case-review').hidden=true;delete canvas.dataset.case;
 const p=places.get(key);camera.selected=p?.key||'';el('places').value=camera.selected;el('card').hidden=!p;
 if(p){
  if(resetDirection){camera.yaw=preferred[p.key]??135;camera.pitch=35.264}
  const axesNow=axes(), bb=p.bounds;
  camera.target=bb?bb[0].map((n,i)=>(n+bb[1][i])/2):[...p.world];
  let spanX=120,spanY=70;
  if(bb){
   const delta=bb[0].map((v,i)=>bb[1][i]-v);
   spanX=Math.max(p.type==='landmark'?29:62,delta.reduce((s,v,i)=>s+Math.abs(v*axesNow[0][i]),0)*1.45);
   spanY=Math.max(p.type==='landmark'?20:44,delta.reduce((s,v,i)=>s+Math.abs(v*axesNow[1][i]),0)*1.4);
  }
  camera.scale=Math.min(canvas.clientWidth/spanX,canvas.clientHeight/spanY);
  el('title').textContent=p.name;el('note').textContent=p.note||({H3A:'按校方實物圖重建拆網後白色外牆與橫窗；保留原模型幾何。',N12:'按已知占地、基底和高度建模；白色窗列參考新亞宿舍落成照片，分翼與連橋參考正射影像，橋底及各翼分層高度為示意。',C31:'原模型標高保留，可繞到背坡比較牆腳及屋頂。'}[p.key])||p.en;
  el('evidence').href='review.html?place='+encodeURIComponent(p.key);
 }else fit();
 const con=(ATLAS.connections||[]).find(r=>r.key===key);el('access-select').value=con?key:'';el('connection-note').textContent=con?con.elevationBasis+' 門框標示入口位置。':'選擇連橋，查看橋面和橋下空間。門框標示入口位置。';
 const suffix=p?'?place='+encodeURIComponent(p.key):'';el('fixed').href='index.html'+suffix;history.replaceState(null,'',location.pathname+suffix);schedule();
}
function focusCase(id,close=false){
 const row=reviewCases.find(r=>r.model===id);if(!row)return;
 focus(row.code||'');activeCase=row;el('case-review').hidden=false;el('card').hidden=false;
 el('title').textContent=row.name;el('note').textContent=row.finding;
 el('evidence').href='review.html?place='+encodeURIComponent(row.code||row.model);
 el('case-heading').textContent=row.number+' / 14 · '+row.status;
 el('case-status').textContent=row.category+'。外側最大差值 '+row.beforeMaxGapM.toFixed(3)+' → '+row.currentMaxGapM.toFixed(3)+' m。';
 el('case-profile').href=row.profileImage;
 // Face the local outward wall normal. Camera axes use Atlas north-down XY.
 camera.yaw=Math.atan2(row.direction[1],row.direction[0])*180/Math.PI;camera.pitch=30;
 if(close){camera.target=[...row.wall];camera.target[2]-=Math.min(row.beforeMaxGapM/2,13);camera.scale=Math.min(canvas.clientWidth/48,canvas.clientHeight/45)}
 else {camera.target=row.modelBounds[0].map((n,i)=>(n+row.modelBounds[1][i])/2);const delta=row.modelBounds[0].map((v,i)=>row.modelBounds[1][i]-v),ax=axes();camera.scale=Math.min(canvas.clientWidth/Math.max(55,delta.reduce((s,v,i)=>s+Math.abs(v*ax[0][i]),0)*1.35),canvas.clientHeight/Math.max(45,delta.reduce((s,v,i)=>s+Math.abs(v*ax[1][i]),0)*1.4))}
 canvas.dataset.case=id;history.replaceState(null,'',location.pathname+'?case='+encodeURIComponent(id));schedule();
}
for(const [id,delta] of [['case-prev',-1],['case-next',1]])el(id).onclick=()=>{if(activeCase)focusCase(reviewCases[(reviewCases.indexOf(activeCase)+delta+reviewCases.length)%reviewCases.length].model)};
el('case-close').onclick=()=>{if(activeCase)focusCase(activeCase.model,true)};
el('case-whole').onclick=()=>{if(activeCase)focusCase(activeCase.model,false)};
function options(q=''){
 const list=el('places');list.replaceChildren(new Option('全校總覽',''));q=q.toLowerCase();
 for(const p of places.values())if([p.key,p.name,p.en,...p.search].some(v=>String(v).toLowerCase().includes(q)))list.add(new Option(p.code+' · '+p.name,p.key));
 list.value=camera.selected;
}
options();el('places').onchange=e=>focus(e.target.value);el('search').oninput=e=>options(e.target.value);el('search').onkeydown=e=>{if(e.key==='Enter'&&el('places').options[1])focus(el('places').options[1].value)};
for(const k of ['C41A','C41B','U9','S7','N12','U11','C39A','C31','H3A']){const p=places.get(k);if(!p)continue;const b=document.createElement('button');b.textContent=({LION:'獅子亭',ARENA:'圓形廣場',N7A:'合一亭'}[k]||p.name);b.onclick=()=>{el('search').value='';options();focus(k)};el('shortcuts').append(b)}
for(const item of ATLAS.connections||[]){el('access-select').add(new Option(item.name,item.key));if(!['CHAN','ENG','YIAACCESS'].includes(item.key))continue;const b=document.createElement('button');b.textContent=({CHAN:'陳橋／十樓入口',ENG:'工程天橋',CCLINK:'崇基雙層天橋',YIAACCESS:'康本階梯／入口'}[item.key]||item.name);b.onclick=()=>focus(item.key);el('connection-links').append(b)}
el('access-select').onchange=e=>{if(e.target.value)focus(e.target.value)};
const turn=n=>{camera.yaw=(camera.yaw+n+360)%360;schedule()},zoom=f=>{camera.scale=Math.max(.075,Math.min(75,camera.scale*f));schedule()};
function pan(dx,dy){const a=axes();camera.target=camera.target.map((v,i)=>v-(a[0][i]*dx+a[1][i]*dy)/camera.scale);schedule()}
el('left').onclick=()=>turn(-30);el('right').onclick=()=>turn(30);el('plus').onclick=()=>zoom(1.4);el('minus').onclick=()=>zoom(1/1.4);
el('pan').onclick=()=>{camera.pan=!camera.pan;el('pan').setAttribute('aria-pressed',String(camera.pan))};
el('bearing').oninput=e=>{camera.yaw=Number(e.target.value);schedule()};el('xray').onchange=el('beautify').onchange=el('ground').onchange=el('trees').onchange=el('relief').onchange=el('entries').onchange=schedule;
el('ai-strength').oninput=schedule;
el('reset').onclick=()=>{if(activeCase){focusCase(activeCase.model);return}camera.pitch=35.264;camera.yaw=135;focus(camera.selected)};el('home').onclick=()=>{camera.pitch=35.264;camera.yaw=135;focus('')};
function pointers(){const p=[...pinState.values()];return {x:p.reduce((s,v)=>s+v[0],0)/p.length,y:p.reduce((s,v)=>s+v[1],0)/p.length,d:p.length===2?Math.hypot(p[0][0]-p[1][0],p[0][1]-p[1][1]):0}}
canvas.onpointerdown=e=>{canvas.focus();canvas.setPointerCapture(e.pointerId);pinState.set(e.pointerId,[e.clientX,e.clientY]);gesture=pointers()};
canvas.onpointermove=e=>{if(!pinState.has(e.pointerId))return;pinState.set(e.pointerId,[e.clientX,e.clientY]);const g=pointers(),dx=g.x-gesture.x,dy=g.y-gesture.y;if(g.d||camera.pan||e.shiftKey||e.buttons===2){pan(dx,dy);if(g.d&&gesture.d)zoom(g.d/gesture.d)}else{camera.pitch=Math.max(12,Math.min(72,camera.pitch+dy*.27));turn(-dx*.35)}gesture=g};
canvas.onpointerup=canvas.onpointercancel=e=>{pinState.delete(e.pointerId);gesture=pinState.size?pointers():null};canvas.oncontextmenu=e=>e.preventDefault();
canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015))};canvas.onkeydown=e=>{const key=e.key;if(['ArrowLeft','ArrowRight','+','-','Home'].includes(key)){e.preventDefault();if(key==='Home')el('reset').click();else if(key.startsWith('Arrow'))turn(key==='ArrowLeft'?-10:10);else zoom(key==='+'?1.25:.8)}};
new ResizeObserver(schedule).observe(canvas);init().catch(e=>{el('load').hidden=false;el('load').textContent=location.protocol==='file:'?'環視請透過本機 HTTP 預覽開啟。':e.message;console.error(e)});
