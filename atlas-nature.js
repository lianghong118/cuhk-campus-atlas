"use strict";
// Ported from the film lighting pass. Coordinates run south along +Y.
const NATURE_GLSL=`
uniform vec3 sunDir,sunCol,ambCol,zenithCol,horizonCol,fogCol,eye,camFwd;
uniform float time,cloudCover,fogDen,exposure,night,golden;
uniform bool morning;
uniform bool persp,shadowOn;
vec3 filmGrade(vec3 linearRgb){
 vec3 x=max(linearRgb*.6627,vec3(0.));
 vec3 c=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 c=mix(vec3(dot(c,vec3(.258,.639,.103))),c,.925);
 return pow(max(c,vec3(.0001)),vec3(.46))*vec3(1.015,.992,.971)+vec3(.007,.011,.016);
}
vec3 maritimeSky(vec3 d){
 float sun=clamp(dot(d,sunDir),0.,1.);
 vec3 sky=mix(vec3(1.27,1.398,1.57),vec3(.094,.291,.61),pow(clamp(d.z*1.8,0.,1.),.63));
 return sky+vec3(1.18,.68,.29)*pow(sun,8.)+vec3(1.,.8,.49)*(1.25*pow(sun,64.)+3.*pow(sun,800.));
}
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
 if(morning)return filmGrade(maritimeSky(d));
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
 float offset=length(shadowMat[0].xy)+length(shadowMat[1].xy)>.004?.068:.8;
 vec4 s=shadowMat*vec4(w+n*offset,1.);vec3 p=s.xyz/s.w;
 if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 1.;
 vec2 texel=1./vec2(textureSize(shadowMap,0));float sum=0.;
 for(int i=0;i<2;i++)for(int j=0;j<2;j++)sum+=texture(shadowMap,vec3(p.xy+(vec2(i,j)-.5)*texel*1.5,p.z-.00028*offset));
 return sum/4.;
}
float cloudShade(vec3 w){
 vec2 p=w.xy+sunDir.xy/max(sunDir.z,.2)*(1800.-w.z);
 return 1.-.6*smoothstep(.05,.7,cloudField(p,3))*(1.-night);
}
vec3 toEye(vec3 w){return persp?normalize(eye-w):-camFwd;}
vec3 applyFog(vec3 c,vec3 w){
 if(!persp)return c;
 float d=length(w-eye);
 if(morning){
   float opacity=1.-exp(-d*(w.z<.25?.000171:.000307)-min(1.,d*.0028)*.063);
   vec3 air=mix(vec3(.43,.584,.725),vec3(1.38,1.18,1.),pow(clamp(dot(normalize(w-eye),sunDir),0.,1.),5.));
   if(fogDen>.001)opacity=max(opacity,smoothstep(72.,140.,d));
   return mix(c,filmGrade(air),opacity);
 }
 float f=1.-exp(-d*fogDen);
 vec3 v=normalize(w-eye);
 return mix(c,skyBase(normalize(vec3(v.xy,max(v.z,.02)))),f);
}
vec3 lightSurface(vec3 albedo,vec3 w,vec3 n,float ao){
 float lam=max(dot(n,sunDir),0.);
 float sh=lam>0.?sunShadow(w,n)*cloudShade(w):0.;
 vec3 amb=ambCol*(.72+.28*n.z)*ao;
 if(morning){
   vec3 env=mix(vec3(.185,.156,.124),vec3(.49,.61,.818),.5+.5*n.z)*ao;
   return filmGrade(pow(max(albedo,vec3(.0)),vec3(2.2))*(env+vec3(2.47,1.863,1.286)*lam*sh));
 }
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
 vec3 d=normalize(ray);
 if(morning){
   vec3 rgb=maritimeSky(d);
   if(d.z>.004){
     vec2 q=d.xy/(d.z+.01)*1.22+vec2(time*.009,0.);
     float c=cloudFbm(q,4)+.18*cloudFbm(q*4.93,3);
     rgb=mix(rgb,vec3(1.71,1.60,1.45)*(.97-.55*(c-.62)),smoothstep(.595,.84,c)*smoothstep(.01,.22,d.z)*.87);
   }
   outColor=vec4(filmGrade(rgb),1.);return;
 }
 vec3 c=persp?skyBase(d):skyWithHills(d);float mu=dot(d,sunDir);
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

  let forest=null;
  let walkingSurface=null;
  function readSurface(drawMask,bounds=[2000,2200],center=null){
    // At a wall, a one-metre cell may contain both the roof and the footpath.
    const res=center?8:1,ox=center?center[0]-bounds[0]/2:0,oy=center?center[1]-bounds[1]/2:0;
    const W=Math.round(bounds[0]*res),H=Math.round(bounds[1]*res);
    gl.activeTexture(gl.TEXTURE0);gl.disable(gl.STENCIL_TEST);
    const fb=gl.createFramebuffer(),tex=gl.createTexture(),rb=gl.createRenderbuffer();
    gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
    gl.viewport(0,0,W,H);
    // 俯視正交：x 0..W 米 → -1..1，y 同；高程 -50..550 m，愈高愈近。
    const m=new Float32Array([2/bounds[0],0,0,0, 0,2/bounds[1],0,0, 0,0,-1/300,0, -1-2*ox/bounds[0],-1-2*oy/bounds[1],250/300,1]);
    const height=new Uint8Array(W*H*4);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    drawMask(m);
    gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,height);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteTexture(tex);gl.deleteRenderbuffer(rb);
    // 頂面高程（地面或屋頂，mPD）：供穿梭時防止穿牆。
    const grid={W,H,res,ox,oy,z:new Float32Array(W*H)};
    for(let q=0;q<W*H;q++){const k=q*4;grid.z[q]=height[k+3]?(height[k]*65536+height[k+1]*256+height[k+2])/16777215*600-50:-50}
    if(center)walkingSurface=grid;
    else{surface=grid;walkingSurface=null;shadowDirty=true}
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
    env.morning=time==='day'&&hour==null;
    if(env.morning){
      env.sunDir=norm([.74,.43,.50]);env.cloudCover=.1;
      env.sunCol=[1,.81,.61];env.ambCol=[.49,.61,.818];
    }
    env.fogCol=env.horizonCol;
    shadowDirty=true;
    return env;
  }


  // 每個程序一次性設定共用的環境 uniform。
  function setEnv(p,cam){
    gl.useProgram(p);const e=env;
    gl.uniform1i(loc(p,'morning'),e.morning);
    gl.uniform3fv(loc(p,'sunDir'),e.sunDir);gl.uniform3fv(loc(p,'sunCol'),e.sunCol);gl.uniform3fv(loc(p,'ambCol'),e.ambCol);
    gl.uniform3fv(loc(p,'zenithCol'),e.zenithCol);gl.uniform3fv(loc(p,'horizonCol'),e.horizonCol);gl.uniform3fv(loc(p,'fogCol'),e.fogCol);
    gl.uniform1f(loc(p,'time'),cam.time);gl.uniform1f(loc(p,'cloudCover'),e.cloudCover);gl.uniform1f(loc(p,'fogDen'),cam.local?.0038:cam.persp?.00017:0);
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
  environment();
  function updateShadow(drawScene,cam){
    // Focus the depth map on the path during a route rehearsal.
    if(!!cam.walk!==!!shadow.center||cam.walk&&Math.hypot(...sub(cam.eye,shadow.center))>30)shadowDirty=true;
    if(!shadowDirty)return;shadowDirty=false;
    shadow.center=cam.walk?cam.eye.slice():null;
    const back=norm(env.sunDir),right=norm(Math.abs(back[2])>.99?[1,0,0]:cross([0,0,1],back)),up=cross(back,right);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const x of [0,2000])for(const y of [0,2200])for(const z of [-20,420]){const p=[x,y,z];[right,up,back].forEach((a,i)=>{const v=dot(a,p);lo[i]=Math.min(lo[i],v);hi[i]=Math.max(hi[i],v)})}
    if(shadow.center)[right,up].forEach((v,i)=>{
      const center=dot(v,shadow.center);lo[i]=center-148;hi[i]=center+148;
    });
    const vp=orthoBasis(right,up,back,lo,hi);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);gl.viewport(0,0,shadow.size,shadow.size);
    gl.disable(gl.STENCIL_TEST);gl.enable(gl.DEPTH_TEST);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(2,4);
    drawScene(vp);
    forest?.drawShadow(vp,cam);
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
  return {GLSL:NATURE_GLSL,setEnv,environment,get env(){return env},readSurface,drawSky,updateShadow,
    primeSurface(samples){
      if(surface)return;
      const W=2000,H=2200;
      if(samples.length!==W*H)throw Error('Camera clearance size');
      const z=new Float32Array(samples.length);
      for(let i=0;i<z.length;i++)z[i]=samples[i]/10-50;
      surface={W,H,res:1,ox:0,oy:0,z};
    },
    useForest(value){forest=value;shadowDirty=true},
    drawTrees(vp,cam){forest?.draw(vp,cam,this)},
    markShadowDirty(){shadowDirty=true},perspective,invert,mul,orthoBasis,get treeCount(){return forest?.stats.loaded||0},
    // 某點（mPD）的頂面高程，取周邊半徑 r 米內最高者；無資料時為 null。
    walkPatch(x,y,draw){
      const a=walkingSurface;
      // Leave 42 metres around the walker for the trailing camera and its lookahead.
      if(!a||Math.abs(x-a.ox-64)>22||Math.abs(y-a.oy-64)>22)
        readSurface(draw,[128,128],[Math.round(x),Math.round(y)]);
    },
    walkAt(x,y,r=0){
      const grid=walkingSurface;
      if(!grid)return this.surfaceAt(x,y,r);
      const {W,H,res,ox,oy,z}=grid;
      const u=(x-ox)*res,v=(y-oy)*res,delta=r*res;
      let top=-Infinity;
      for(let i=Math.floor(u-delta);i<=u+delta;i++)for(let j=Math.floor(v-delta);j<=v+delta;j++){
        if(i<0||j<0||i>=W||j>=H)return this.surfaceAt(x,y,r);
        top=Math.max(top,z[j*W+i]);
      }
      return top;
    },
    surfaceAt(x,y,r=0){
      if(!surface)return null;const {W,H,res,z}=surface;let top=-Infinity;const n=Math.ceil(r*res);
      for(let dj=-n;dj<=n;dj++)for(let di=-n;di<=n;di++){const i=Math.floor(x*res)+di,j=Math.floor(y*res)+dj;if(i<0||j<0||i>=W||j>=H)continue;top=Math.max(top,z[j*W+i])}
      return top===-Infinity?null:top;
    }};
}
