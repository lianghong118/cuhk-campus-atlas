"use strict";
/* 立體地圖的天空、日照與樹木（WebGL 2，與實景立面圖層共用同一個 GL 環境）。
   - 天空：按香港緯度計算太陽位置；藍天、積雲、夕陽與夜空均為程序生成的示意效果。
   - 日照：太陽方向的陰影貼圖（建築、樹木投影）、雲影、湖面反光。
   - 樹木：只種在地政總署三維模型地面紋理呈綠色、且無建築覆蓋之處；每棵樹的位置、品種和大小屬示意，
     不代表實地的個別樹木。季節顏色大致參照香港亞熱帶植物（春季洋紫荊、初夏鳳凰木、冬季烏桕轉紅等）。
   不改動任何建築或地形幾何。 */
const NATURE_GLSL=`
uniform vec3 sunDir,sunCol,ambCol,zenithCol,horizonCol,fogCol,eye,camFwd;
uniform float time,cloudCover,fogDen,exposure,night,golden;
uniform bool persp,shadowOn;
uniform highp sampler2DShadow shadowMap;uniform mat4 shadowMat;
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float hash13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cloudFbm(vec2 p,int oct){float v=0.,a=.5;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<6;i++){if(i>=oct)break;v+=a*noise2(p);p=r*p*2.03+11.7;a*=.5;}return v;}
// 雲層密度：world xy（米）投影到雲底高度 1800 m 的平面。
float cloudField(vec2 p,int oct){
 vec2 q=p/1400.+vec2(time*.004,time*.0016);
 float f=cloudFbm(q,oct)+.18*cloudFbm(q*3.1+4.,2)-.09;
 return smoothstep(1.-cloudCover,1.-cloudCover+.32,f);
}
vec3 skyBase(vec3 d){
 float h=clamp(d.z,0.,1.),mu=dot(d,sunDir);
 vec3 hz=mix(horizonCol*mix(vec3(1.),vec3(.78,.66,.95),golden),horizonCol,smoothstep(-.6,.9,mu));
 vec3 c=mix(hz,zenithCol,pow(h,.45));
 c+=sunCol*(pow(max(mu,0.),8.)*(.15+.3*golden)+pow(max(mu,0.),90.)*.45)*(1.-.6*h)*(1.-night);
 return c;
}
vec3 skyWithHills(vec3 d){
 vec3 c=skyBase(d);float mu=dot(d,sunDir);
 vec3 hz=mix(horizonCol*mix(vec3(1.),vec3(.78,.66,.95),golden),horizonCol,smoothstep(-.6,.9,mu));
 // 遠山與地平線下的陸地（程序生成的示意剪影，非實測地形）。
 float az=atan(d.y,d.x);
 float ridge=.012+.05*cloudFbm(vec2(az*2.2,1.3),4)+.03*cloudFbm(vec2(az*7.,4.1),3);
 vec3 hill=mix(vec3(.2,.29,.24),vec3(.06,.08,.12),night)*mix(vec3(1.),sunCol*1.6+.4,golden*.4);
 float far=smoothstep(ridge,ridge-.004,d.z);
 c=mix(c,mix(hill,hz,.55),far);
 if(d.z<0.)c=mix(mix(hill,hz,.5),mix(hill,hz,.25),smoothstep(0.,.2,-d.z));
 return c;
}
float sunShadow(vec3 w,vec3 n){
 if(!shadowOn)return 1.;
 vec4 s=shadowMat*vec4(w+n*.8,1.);vec3 p=s.xyz/s.w;
 if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 1.;
 vec2 texel=1./vec2(textureSize(shadowMap,0));float sum=0.;
 for(int i=0;i<2;i++)for(int j=0;j<2;j++)sum+=texture(shadowMap,vec3(p.xy+(vec2(i,j)-.5)*texel*1.5,p.z-.0009));
 return sum/4.;
}
float cloudShade(vec3 w){
 vec2 p=w.xy+sunDir.xy/max(sunDir.z,.2)*(1800.-w.z);
 return 1.-.6*smoothstep(.05,.7,cloudField(p,3))*(1.-night);
}
vec3 toEye(vec3 w){return persp?normalize(eye-w):-camFwd;}
vec3 applyFog(vec3 c,vec3 w){
 if(!persp)return c;
 float d=length(w-eye);float f=1.-exp(-d*fogDen);
 vec3 v=normalize(w-eye);
 return mix(c,skyBase(normalize(vec3(v.xy,max(v.z,.02)))),f);
}
vec3 lightSurface(vec3 albedo,vec3 w,vec3 n,float ao){
 float lam=max(dot(n,sunDir),0.);
 float sh=lam>0.?sunShadow(w,n)*cloudShade(w):0.;
 vec3 amb=ambCol*(.72+.28*n.z)*ao;
 return albedo*(amb+sunCol*lam*sh)*exposure;
}
`;

function createAtlasNature(gl,{asset}={}){
  const programs={};
  function compile(vs,fs){
    const make=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
    const p=gl.createProgram();gl.attachShader(p,make(gl.VERTEX_SHADER,vs));gl.attachShader(p,make(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    p.loc={};return p;
  }
  const loc=(p,n)=>{p.loc??={};return n in p.loc?p.loc[n]:(p.loc[n]=gl.getUniformLocation(p,n))};

  // ---- 天空 ------------------------------------------------------------------------------
  programs.sky=compile(`#version 300 es
uniform mat4 invViewProj;out vec3 ray;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,.9999,1.);
 vec4 a=invViewProj*vec4(p,-1.,1.),b=invViewProj*vec4(p,1.,1.);ray=b.xyz/b.w-a.xyz/a.w;}`,
  `#version 300 es
precision highp float;in vec3 ray;out vec4 outColor;uniform vec3 skyEye;
${NATURE_GLSL}
void main(){
 vec3 d=normalize(ray);vec3 c=persp?skyBase(d):skyWithHills(d);float mu=dot(d,sunDir);
 c+=sunCol*smoothstep(.99975,.9999,mu)*3.*(1.-night);
 if(night>.01){vec3 g=floor(d*420.);float s=hash13(g);c+=vec3(.9,.92,1.)*step(.9975,s)*night*smoothstep(.0,.15,d.z)*(.5+.5*sin(time*2.+s*90.));
  c+=vec3(.85,.88,1.)*smoothstep(.9993,.9996,dot(d,normalize(vec3(-.4,.5,.75))))*night;}
 if(d.z>.005){
  float t=(1800.-skyEye.z)/d.z;vec2 p=skyEye.xy+d.xy*t;
  float dens=cloudField(p,6);
  if(dens>0.){
   float light=exp(-2.2*cloudField(p+sunDir.xy*160.,4));
   vec3 lit=sunCol*1.15+ambCol*.55,shade=ambCol*.85+zenithCol*.15;
   vec3 cc=mix(shade,lit,light);
   cc+=sunCol*pow(max(mu,0.),10.)*(1.-dens)*.8;
   float fade=exp(-t/26000.)*smoothstep(.005,.08,d.z);
   c=mix(c,cc,clamp(dens*1.15,0.,1.)*fade);
  }
 }
 outColor=vec4(c*mix(1.,exposure,.5),1.);
}`);

  // ---- 樹木幾何：單位高度 1 ---------------------------------------------------------------
  function icosphere(sub){
    const t=(1+Math.sqrt(5))/2;let v=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(p=>{const l=Math.hypot(...p);return p.map(x=>x/l)});
    let f=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
    for(let s=0;s<sub;s++){const cache=new Map(),mid=(a,b)=>{const k=a<b?a+'_'+b:b+'_'+a;if(cache.has(k))return cache.get(k);const p=v[a].map((x,i)=>(x+v[b][i])/2),l=Math.hypot(...p);v.push(p.map(x=>x/l));cache.set(k,v.length-1);return v.length-1};
      f=f.flatMap(([a,b,c])=>{const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);return [[a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]]});}
    return {v,f};
  }
  function treeMesh(detail){
    const pos=[],nrm=[],part=[],idx=[];
    const add=(p,n,k)=>{pos.push(...p);nrm.push(...n);part.push(k);return pos.length/3-1};
    if(detail){
      const sides=7,r0=.045,r1=.03;
      for(let i=0;i<=sides;i++){const a=i/sides*Math.PI*2,c=Math.cos(a),s=Math.sin(a);add([c*r0,s*r0,-.05],[c,s,0],0);add([c*r1,s*r1,.5],[c,s,0],0)}
      for(let i=0;i<sides;i++){const a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3)}
    }
    const blobs=detail?[[0,0,.68,.28,1],[.15,.07,.56,.21,1],[-.13,-.1,.58,.21,1],[.02,-.02,.84,.19,1]]:
      [[0,0,.66,.3,0],[.09,.05,.8,.2,0],[-.1,-.07,.55,.22,0]];
    for(const [x,y,z,r,sub] of blobs){
      const {v,f}=icosphere(sub),base=pos.length/3;
      for(const p of v){
        // 稍微壓扁並擾動，避免完美球體。
        const j=1+.12*Math.sin(p[0]*7.1+p[1]*4.3+z*20)+.08*Math.sin(p[2]*9.7+x*30);
        add([x+p[0]*r*j,y+p[1]*r*j,z+p[2]*r*.82*j],p,1);
      }
      for(const t of f)idx.push(base+t[0],base+t[1],base+t[2]);
    }
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    const buf=(data,location,size)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0)};
    buf(pos,0,3);buf(nrm,1,3);buf(part,2,1);
    const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
    const inst=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,inst);
    gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,4,gl.FLOAT,false,32,0);gl.vertexAttribDivisor(3,1);
    gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,4,gl.FLOAT,false,32,16);gl.vertexAttribDivisor(4,1);
    gl.bindVertexArray(null);
    return {vao,count:idx.length,inst,instances:0};
  }
  const treeVertex=`#version 300 es
layout(location=0) in vec3 pos;layout(location=1) in vec3 nrm;layout(location=2) in float part;
layout(location=3) in vec4 placeA;layout(location=4) in vec4 placeB;
uniform mat4 viewProj;uniform float time;uniform bool sway;
out vec3 world,vn,local;flat out float species,rnd,isLeaf;
void main(){
 float h=placeA.w,a=placeB.x,wd=placeB.y;float c=cos(a),s=sin(a);
 vec3 p=vec3(c*pos.x-s*pos.y,s*pos.x+c*pos.y,pos.z)*vec3(h*wd,h*wd,h);
 if(sway)p.xy+=vec2(sin(time*1.4+placeA.x*.13),cos(time*1.1+placeA.y*.11))*.012*h*max(pos.z-.3,0.);
 world=placeA.xyz+p;vn=normalize(vec3(c*nrm.x-s*nrm.y,s*nrm.x+c*nrm.y,nrm.z/.82));local=pos;
 species=placeB.z;rnd=placeB.w;isLeaf=part;
 gl_Position=viewProj*vec4(world,1.);
}`;
  programs.tree=compile(treeVertex,`#version 300 es
precision highp float;in vec3 world,vn,local;flat in float species,rnd,isLeaf;out vec4 outColor;
uniform vec3 leaf[4];uniform vec4 bloom[4];uniform float sparse[4];
${NATURE_GLSL}
void main(){
 vec3 n=normalize(vn),col;float ao=1.;
 if(isLeaf<.5){col=vec3(.28,.22,.17);ao=.75;}
 else{
  int k=int(species+.5);
  float big=noise3(world*.55+rnd*40.),fine=noise3(world*2.3);
  if(fine*.6+big*.4<sparse[k])discard;
  vec3 g=vec3(noise3(world*1.1),noise3(world*1.1+17.),noise3(world*1.1+31.))-.5;
  n=normalize(n+g*1.3);
  col=leaf[k]*(.78+.4*big+.18*(rnd-.5));
  col=mix(col,col*vec3(1.08,1.12,.86),smoothstep(.55,.9,fine));
  if(bloom[k].a>0.){float m=smoothstep(1.-bloom[k].a,1.-bloom[k].a+.12,noise3(world*1.7+rnd*9.)*.7+big*.3);col=mix(col,bloom[k].rgb*(.85+.3*fine),m);}
  ao=mix(.58,1.,smoothstep(.35,.95,local.z))*(.75+.25*fine);
 }
 vec3 c=lightSurface(col,world,n,ao);
 // 逆光時葉片透光。
 vec3 v=toEye(world);c+=col*sunCol*pow(max(dot(-v,sunDir),0.),4.)*.35*isLeaf*exposure;
 outColor=vec4(applyFog(c,world),1.);
}`);
  programs.treeDepth=compile(treeVertex,`#version 300 es
precision highp float;out vec4 o;void main(){o=vec4(1.);}`);

  const near=treeMesh(true),far=treeMesh(false),castMesh=treeMesh(false);
  let trees=new Float32Array(0),lastSplit=null;

  // 樹木分佈：俯視渲染模型地面一次（2 m 一像素），取綠色且無建築覆蓋的位置。
  function plantTrees(modelTrees,drawMask,bounds=[2000,2200],fromScene=false){
    const res=1,W=Math.round(bounds[0]*res),H=Math.round(bounds[1]*res);
    const fb=gl.createFramebuffer(),tex=gl.createTexture(),rb=gl.createRenderbuffer();
    gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
    gl.viewport(0,0,W,H);
    // 俯視正交：x 0..W 米 → -1..1，y 同；高程 -50..550 m，愈高愈近。
    const m=new Float32Array([2/bounds[0],0,0,0, 0,2/bounds[1],0,0, 0,0,-1/300,0, -1,-1,250/300,1]);
    const color=new Uint8Array(W*H*4),height=new Uint8Array(W*H*4);
    for(const [mode,out] of [[1,color],[2,height]]){
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      drawMask(m,mode);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,out);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteTexture(tex);gl.deleteRenderbuffer(rb);
    let seed=9127;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
    // 跑道（紅褐色）45 米範圍內不補種樹，避免球場中央長樹。
    const g4=4,gw=Math.ceil(W/g4),gh=Math.ceil(H/g4),track=new Uint8Array(gw*gh),near=new Uint8Array(gw*gh);
    for(let j=0;j<H;j+=2)for(let i=0;i<W;i+=2){const k=(j*W+i)*4,r=color[k],g=color[k+1],b=color[k+2];if(r>140&&r-g>38&&r-b>45&&g<150)track[Math.floor(j/g4)*gw+Math.floor(i/g4)]=1}
    const rad=Math.ceil(45/g4);
    for(let j=0;j<gh;j++)for(let i=0;i<gw;i++)if(track[j*gw+i])for(let dj=-rad;dj<=rad;dj++)for(let di=-rad;di<=rad;di++){const jj=j+dj,ii=i+di;if(jj>=0&&ii>=0&&jj<gh&&ii<gw&&di*di+dj*dj<=rad*rad)near[jj*gw+ii]=1}
    // 建築 10 米範圍內不種樹，免得樹冠遮住建築。
    const bld=new Uint8Array(gw*gh),nearB=new Uint8Array(gw*gh);
    for(let j=0;j<H;j+=2)for(let i=0;i<W;i+=2){const k=(j*W+i)*4;if(color[k]>200&&color[k+2]>200&&color[k+1]<60)bld[Math.floor(j/g4)*gw+Math.floor(i/g4)]=1}
    const rb2=Math.ceil(10/g4);
    for(let j=0;j<gh;j++)for(let i=0;i<gw;i++)if(bld[j*gw+i])for(let dj=-rb2;dj<=rb2;dj++)for(let di=-rb2;di<=rb2;di++){const jj=j+dj,ii=i+di;if(jj>=0&&ii>=0&&jj<gh&&ii<gw&&di*di+dj*dj<=rb2*rb2)nearB[jj*gw+ii]=1}
    // 頂面高程（地面或屋頂，mPD）：供穿梭時防止穿牆。
    surface={W,H,res,z:new Float32Array(W*H)};
    for(let q=0;q<W*H;q++){const k=q*4;surface.z[q]=height[k+3]?(height[k]*65536+height[k+1]*256+height[k+2])/16777215*600-50:-50}
    // 模型原有的樹：在原位置換上新樹，高度與冠幅沿用模型。
    const taken=new Uint8Array(gw*gh);
    const list=[],step=10;
    const dense=new Set();let kept=0;
    for(const [x,y,z,h,w] of modelTrees){
      // 模型樹很密（灌木也算一棵）：低於 3 m 的略去，每 4 m 格只留一棵。
      const key=Math.floor(x/7)+'_'+Math.floor(y/7),gc=Math.floor(y*res/g4)*gw+Math.floor(x*res/g4);
      if(!fromScene&&(h<3||dense.has(key)||nearB[gc]))continue;dense.add(key);kept++;
      const r=rand(),species=r<.45?0:r<.75?1:r<.87?2:3;
      list.push(x,y,fromScene?z:z-.2,fromScene?h:Math.min(12,Math.max(4,h*.95)),rand()*6.283,Math.min(1.6,Math.max(.7,w/(h*.6))),species,rand());
      const gi=Math.floor(x*res/g4),gj=Math.floor(y*res/g4);if(gi>=0&&gj>=0&&gi<gw&&gj<gh)taken[gj*gw+gi]=1;
    }

    if(!fromScene)for(let y=step/2;y<bounds[1];y+=step)for(let x=step/2;x<bounds[0];x+=step){
      const px=x+(rand()-.5)*step*.9,py=y+(rand()-.5)*step*.9,i=Math.floor(px*res),j=Math.floor(py*res);
      if(i<1||j<1||i>=W-1||j>=H-1){rand();rand();rand();rand();continue}
      // 周邊 7×7 米都須是綠地；草地球場等顏色均勻的地方（紋理變化小）不種樹。
      let ok=true,exg=0,sum=0,sq=0,n=0;
      for(let dj=-3;dj<=3&&ok;dj++)for(let di=-3;di<=3;di++){
        const jj=Math.min(H-1,Math.max(0,j+dj)),ii=Math.min(W-1,Math.max(0,i+di)),k=(jj*W+ii)*4,r=color[k],g=color[k+1],b=color[k+2],a=color[k+3];
        if(!a||(r>200&&b>200&&g<60)){ok=false;break}
        if(Math.abs(di)<=1&&Math.abs(dj)<=1)exg+=2*g-r-b;
        const l=.3*r+.6*g+.1*b;sum+=l;sq+=l*l;n++;
      }
      const cell=Math.floor(j/g4)*gw+Math.floor(i/g4);
      if(near[cell]||taken[cell]||nearB[cell])ok=false;
      const chance=ok?Math.min(1,Math.max(0,(exg/9-14)/34)):0;
      const r1=rand(),r2=rand(),r3=rand(),r4=rand();
      if(r1>chance*.7)continue;
      const k=(j*W+i)*4,z=(height[k]*65536+height[k+1]*256+height[k+2])/16777215*600-50;
      const species=r2<.5?0:r2<.8?1:r2<.88?2:3;
      list.push(px,py,z-.3,5+r3*6+(species===2?1.5:0), r4*6.283,.82+rand()*.45,species,rand());
    }
    trees=new Float32Array(list);lastSplit=null;shadowDirty=true;
    gl.bindBuffer(gl.ARRAY_BUFFER,castMesh.inst);gl.bufferData(gl.ARRAY_BUFFER,trees,gl.STATIC_DRAW);castMesh.instances=trees.length/8;
    console.info('樹木',{model:modelTrees.length,kept,total:list.length/8});
    return trees.length/8;
  }
  // 近處用細緻模型、遠處用簡化模型；鏡頭移動超過 25 m 才重新分組。
  function splitTrees(center,radius,fwd,persp,exclude){
    const yaw=persp?Math.atan2(fwd[1],fwd[0]):0;
    if(lastSplit&&lastSplit[5]===exclude&&Math.hypot(center[0]-lastSplit[0],center[1]-lastSplit[1])<20&&Math.abs(radius-lastSplit[2])<radius*.2&&lastSplit[3]===persp&&
      (!persp||Math.abs(Math.atan2(Math.sin(yaw-lastSplit[4]),Math.cos(yaw-lastSplit[4])))<.15))return;
    lastSplit=[center[0],center[1],radius,persp,yaw,exclude];
    const r2=radius*radius,fx=Math.cos(yaw),fy=Math.sin(yaw);
    const a=new Float32Array(trees.length),b=new Float32Array(trees.length);let na=0,nb=0;
    for(let i=0;i<trees.length;i+=8){
      const dx=trees[i]-center[0],dy=trees[i+1]-center[1],d2=dx*dx+dy*dy;
      if(persp){
        // 只畫鏡頭前方（水平視角約 ±75°）及 2 km 內的樹。
        const d=Math.sqrt(d2),along=dx*fx+dy*fy;
        if(d>30&&along<d*.26-20)continue;
        if(d2>4e6||exclude?.has(i/8))continue;
      }
      if(d2<r2){a.set(trees.subarray(i,i+8),na);na+=8}else{b.set(trees.subarray(i,i+8),nb);nb+=8}
    }
    for(const [mesh,data,n] of [[near,a,na],[far,b,nb]]){
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.inst);gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,n),gl.DYNAMIC_DRAW);mesh.instances=n/8;
    }
  }

  // ---- 環境：太陽位置與色調 -----------------------------------------------------------------
  const seasonDay={spring:105,summer:196,autumn:288,winter:15};
  const lat=22.42*Math.PI/180;
  function solar(day,hour){
    const d=23.44*Math.PI/180*Math.sin(2*Math.PI*(284+day)/365),H=(hour-.39-12)*15*Math.PI/180;
    const east=-Math.cos(d)*Math.sin(H),north=Math.sin(d)*Math.cos(lat)-Math.cos(d)*Math.cos(H)*Math.sin(lat),up=Math.sin(d)*Math.sin(lat)+Math.cos(d)*Math.cos(H)*Math.cos(lat);
    // 地圖坐標：x 向東，y 向南。
    return [east,-north,up];
  }
  function sunTimes(day){
    const d=23.44*Math.PI/180*Math.sin(2*Math.PI*(284+day)/365),h0=Math.acos(-Math.tan(lat)*Math.tan(d))*180/Math.PI/15;
    return {rise:12.39-h0,set:12.39+h0};
  }
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
  const palettes={
    spring:{leaf:[[.34,.5,.2],[.5,.64,.27],[.46,.6,.26],[.6,.72,.31]],bloom:[[0,0,0,0],[0,0,0,0],[.88,.5,.68,.42],[0,0,0,0]],sparse:[0,0,0,.08],cover:.5},
    summer:{leaf:[[.22,.4,.15],[.34,.53,.19],[.3,.5,.17],[.32,.51,.18]],bloom:[[0,0,0,0],[0,0,0,0],[.9,.24,.1,.45],[0,0,0,0]],sparse:[0,0,0,0],cover:.48},
    autumn:{leaf:[[.25,.38,.16],[.4,.5,.2],[.35,.47,.18],[.76,.55,.18]],bloom:[[0,0,0,0],[0,0,0,0],[0,0,0,0],[.74,.3,.12,.35]],sparse:[0,0,0,.12],cover:.36},
    winter:{leaf:[[.23,.34,.17],[.37,.44,.22],[.34,.43,.21],[.6,.32,.17]],bloom:[[0,0,0,0],[0,0,0,0],[.82,.5,.64,.3],[.48,.2,.12,.3]],sparse:[0,0,0,.42],cover:.4}
  };
  let env=null,shadowDirty=true,surface=null;
  function environment({season='summer',time='day',hour=null,day=null}={}){
    const N=day??seasonDay[season],times=sunTimes(N);
    const h=hour??{dawn:times.rise+.4,day:10.5,dusk:times.set-.28,night:21}[time];
    let sun=solar(N,h);const elev=Math.asin(sun[2])*180/Math.PI;
    const dayF=smooth(-7,10,elev),gold=elev>-6?1-smooth(1,24,elev):0,lit=smooth(-3,1.5,elev);
    let sunCol=mix([1,.96,.9],[1,.55,.26],gold).map(v=>v*((.55+.35*gold)*lit));
    if(elev<-3){const moon=[-.4,.5,.75],l=Math.hypot(...moon);sun=moon.map(v=>v/l);sunCol=[.1,.12,.19]}
    const pal=palettes[season];
    env={season,time,hour:h,elevation:elev,sunDir:sun,sunCol,golden:gold,night:1-smooth(-10,-2,elev),
      ambCol:mix([.11,.13,.22],mix([.64,.67,.74],[.56,.47,.5],gold),dayF),
      zenithCol:mix([.012,.02,.055],mix([.15,.35,.78],[.13,.2,.45],gold),dayF),
      horizonCol:mix([.035,.05,.11],mix([.68,.8,.93],[1,.63,.38],gold),dayF),
      cloudCover:pal.cover,leaf:pal.leaf,bloom:pal.bloom,sparse:pal.sparse,
      exposure:1};
    env.fogCol=env.horizonCol;
    shadowDirty=true;
    return env;
  }
  environment();

  // 每個程序一次性設定共用的環境 uniform。
  function setEnv(p,cam){
    gl.useProgram(p);const e=env;
    gl.uniform3fv(loc(p,'sunDir'),e.sunDir);gl.uniform3fv(loc(p,'sunCol'),e.sunCol);gl.uniform3fv(loc(p,'ambCol'),e.ambCol);
    gl.uniform3fv(loc(p,'zenithCol'),e.zenithCol);gl.uniform3fv(loc(p,'horizonCol'),e.horizonCol);gl.uniform3fv(loc(p,'fogCol'),e.fogCol);
    gl.uniform1f(loc(p,'time'),cam.time);gl.uniform1f(loc(p,'cloudCover'),e.cloudCover);gl.uniform1f(loc(p,'fogDen'),cam.persp?.00017:0);
    gl.uniform1f(loc(p,'exposure'),e.exposure);gl.uniform1f(loc(p,'night'),e.night);gl.uniform1f(loc(p,'golden'),e.golden);
    gl.uniform1i(loc(p,'persp'),cam.persp);gl.uniform3fv(loc(p,'eye'),cam.eye);gl.uniform3fv(loc(p,'camFwd'),cam.fwd);
    gl.uniform1i(loc(p,'shadowOn'),!!shadow.ready);gl.uniformMatrix4fv(loc(p,'shadowMat'),false,shadow.mat);
    gl.uniform1i(loc(p,'shadowMap'),2);
  }

  // ---- 太陽陰影貼圖：場景靜止，只在太陽方向或樹木改變時重畫 ---------------------------------
  const shadow={size:Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE)),mat:new Float32Array(16),ready:false};
  {
    shadow.tex=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,shadow.tex);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,shadow.size,shadow.size);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    shadow.fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow.tex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
  // 以三軸與範圍組成正交矩陣（列主序 → WebGL 欄主序）。
  function orthoBasis(right,up,back,lo,hi){
    const m=new Float32Array(16),axes=[right,up,back];
    for(let r=0;r<3;r++){const s=2/(hi[r]-lo[r]),o=-(hi[r]+lo[r])/(hi[r]-lo[r]);for(let c=0;c<3;c++)m[c*4+r]=axes[r][c]*s*(r===2?-1:1);m[12+r]=(r===2?-o:o)}
    m[15]=1;return m;
  }
  function updateShadow(drawScene){
    if(!shadowDirty)return;shadowDirty=false;
    const back=norm(env.sunDir),right=norm(Math.abs(back[2])>.99?[1,0,0]:cross([0,0,1],back)),up=cross(back,right);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const x of [0,2000])for(const y of [0,2200])for(const z of [-20,420]){const p=[x,y,z];[right,up,back].forEach((a,i)=>{const v=dot(a,p);lo[i]=Math.min(lo[i],v);hi[i]=Math.max(hi[i],v)})}
    const vp=orthoBasis(right,up,back,lo,hi);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);gl.viewport(0,0,shadow.size,shadow.size);
    gl.disable(gl.STENCIL_TEST);gl.enable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(2,4);
    drawScene(vp);
    gl.useProgram(programs.treeDepth);gl.uniformMatrix4fv(loc(programs.treeDepth,'viewProj'),false,vp);
    if(castMesh.instances){gl.bindVertexArray(castMesh.vao);gl.drawElementsInstanced(gl.TRIANGLES,castMesh.count,gl.UNSIGNED_SHORT,0,castMesh.instances)}
    gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.STENCIL_TEST);
    // 世界 → 貼圖 [0,1]
    const bias=new Float32Array([.5,0,0,0, 0,.5,0,0, 0,0,.5,0, .5,.5,.5,1]);shadow.mat=mul(bias,vp);shadow.ready=true;
  }
  function mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s}return o}
  function invert(m){
    const inv=new Float32Array(16),[a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33]=m;
    const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,
      b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
    const det=1/(b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06);
    inv.set([(a11*b11-a12*b10+a13*b09)*det,(a02*b10-a01*b11-a03*b09)*det,(a31*b05-a32*b04+a33*b03)*det,(a22*b04-a21*b05-a23*b03)*det,
      (a12*b08-a10*b11-a13*b07)*det,(a00*b11-a02*b08+a03*b07)*det,(a32*b02-a30*b05-a33*b01)*det,(a20*b05-a22*b02+a23*b01)*det,
      (a10*b10-a11*b08+a13*b06)*det,(a01*b08-a00*b10-a03*b06)*det,(a30*b04-a31*b02+a33*b00)*det,(a21*b02-a20*b04-a23*b00)*det,
      (a11*b07-a10*b09-a12*b06)*det,(a00*b09-a01*b07+a02*b06)*det,(a31*b01-a30*b03-a32*b00)*det,(a20*b03-a21*b01+a22*b00)*det]);
    return inv;
  }
  function perspective(fovy,aspect,nearZ,farZ,eye,fwd){
    const f=1/Math.tan(fovy/2),nf=1/(nearZ-farZ);
    const P=new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(farZ+nearZ)*nf,-1, 0,0,2*farZ*nearZ*nf,0]);
    const z=norm(fwd.map(v=>-v)),x=norm(cross(z,[0,0,1])),y=cross(x,z);
    const V=new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
    return mul(P,V);
  }

  function drawSky(invViewProj,skyEye,cam){
    if(window.__nd?.noSky)return;
    const p=programs.sky;setEnv(p,cam);
    gl.uniformMatrix4fv(loc(p,'invViewProj'),false,invViewProj);gl.uniform3fv(loc(p,'skyEye'),skyEye);
    gl.disable(gl.STENCIL_TEST);gl.depthMask(false);gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.depthMask(true);gl.depthFunc(gl.LESS);gl.enable(gl.STENCIL_TEST);
  }
  function drawTrees(viewProj,cam){
    if(!trees.length||window.__nd?.noTrees)return;
    splitTrees(cam.treeCenter,cam.treeRadius,cam.fwd,cam.persp,cam.excludeTrees);
    const p=programs.tree;setEnv(p,cam);
    gl.uniformMatrix4fv(loc(p,'viewProj'),false,viewProj);gl.uniform1i(loc(p,'sway'),cam.persp);
    gl.uniform3fv(loc(p,'leaf'),env.leaf.flat());gl.uniform4fv(loc(p,'bloom'),env.bloom.flat());gl.uniform1fv(loc(p,'sparse'),env.sparse);
    gl.disable(gl.STENCIL_TEST);gl.enable(gl.CULL_FACE);
    for(const mesh of [near,far]){if(!mesh.instances)continue;gl.bindVertexArray(mesh.vao);gl.drawElementsInstanced(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0,mesh.instances)}
    gl.disable(gl.CULL_FACE);gl.enable(gl.STENCIL_TEST);
  }
  return {GLSL:NATURE_GLSL,setEnv,environment,get env(){return env},plantTrees,drawSky,drawTrees,updateShadow,
    markShadowDirty(){shadowDirty=true},perspective,invert,mul,orthoBasis,get treeCount(){return trees.length/8},
    // 某點（mPD）的頂面高程，取周邊半徑 r 米內最高者；無資料時為 null。
    surfaceAt(x,y,r=0){
      if(!surface)return null;const {W,H,res,z}=surface;let top=-Infinity;const n=Math.ceil(r*res);
      for(let dj=-n;dj<=n;dj++)for(let di=-n;di<=n;di++){const i=Math.floor(x*res)+di,j=Math.floor(y*res)+dj;if(i<0||j<0||i>=W||j>=H)continue;top=Math.max(top,z[j*W+i])}
      return top===-Infinity?null:top;
    }};
}
