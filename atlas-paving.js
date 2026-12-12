'use strict';
// Source geometry © OpenStreetMap contributors, 2026-12-01. ODbL 1.0.
// https://www.openstreetmap.org/copyright · https://opendatacommons.org/licenses/odbl/1-0/
// Only surface ways. Road widths, kerb profiles, material colours and joint
// spacing are illustrative. Neither route polylines nor lift/bridge overlays
// enter this texture. Atlas XY is east/south in metres. Input/output sRGB.
const PAVING_GLSL=`
uniform highp sampler2D pvIndex,pvAtlas;
uniform bool pvEnabled;
float pvRandom(vec2 p){
 vec3 h=fract(vec3(p.xyx)*vec3(.1031,.0973,.1099));
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
float pvNoise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(pvRandom(i),pvRandom(i+vec2(1,0)),f.x),
            mix(pvRandom(i+vec2(0,1)),pvRandom(i+vec2(1)),f.x),f.y)-.5;
}
float pvJoint(float s,float interval,float size,float aa){
 float d=abs(fract(s/interval+.5)-.5)*interval;
 return (1.-smoothstep(max(0.,size-aa),size+aa,d))*size/(size+.35*aa);
}
vec3 pave(vec3 albedo,vec3 w,vec3 n){
 vec2 xy=w.xy;
 float px=max(length(dFdx(xy)),length(dFdy(xy)));
 if(!pvEnabled||abs(n.z)<.60||px>4.||any(lessThan(xy,vec2(0)))||any(greaterThanEqual(xy,vec2(1799.,2059.95))))return albedo;
 // 6 m page, 15 samples plus one texel on each edge for continuous bilinear interpolation.
 vec2 grid=xy/6.;
 vec2 page=round(texelFetch(pvIndex,ivec2(grid),0).rg*255.)-1.;
 if(page.x<0.)return albedo;
 vec2 pos=page*17.+1.+fract(grid)*15.;
 vec4 data=textureLod(pvAtlas,pos/vec2(textureSize(pvAtlas,0)),0.);
 vec2 sd=(data.rg*255.-128.)/64.;
 if(max(sd.x,sd.y)<-.72)return albedo;
 float aa=clamp(.55*px,.012,.58);
 float along=data.b*1.2;
 int flags=int(round(texelFetch(pvAtlas,ivec2(pos),0).a*255.));
 int paving=flags&15;
 float fade=(1.-smoothstep(1.2,4.,px))*smoothstep(.60,.87,abs(n.z));
 float weather=pvNoise(xy*.53)*.058+pvNoise(xy*2.75)*.035;
 float grit=0.;
 if(px<.23){
  grit=pvNoise(xy*12.)*.072*(1.-smoothstep(.03,.23,px));
  grit+=pvNoise(xy*47.)*.135*(1.-smoothstep(.008,.06,px));
 }
 // Paving joints follow the nearest surveyed way's metric chainage.
 vec3 sidewalk=vec3(.694,.664,.606);
 if(paving==2)sidewalk=vec3(.697,.608,.527);
 if(paving==3)sidewalk=vec3(.646,.549,.460);
 if(paving==5)sidewalk=vec3(.503,.490,.462);
 float seams=0.;
 if(px<.55){
  if(paving==2||paving==3){
   seams=max(pvJoint(along,.30,.013,aa),pvJoint(sd.y,.20,.013,aa));
  }else if(paving==4){
   seams=pvJoint(along,.30,.028,aa);
  }else if(paving!=5){
   seams=max(pvJoint(along,1.20,.016,aa),.64*pvJoint(sd.y,.60,.012,aa));
  }
 }
 sidewalk+=weather+grit*.72-.16*seams;
 sidewalk-=.081*(1.-smoothstep(.0,.19,sd.y));
 vec3 colour=mix(albedo,sidewalk,smoothstep(-aa,aa,sd.y));
 // A low dark gutter, light kerb cap and shaded reveal. No generic
 // carriageway centreline. White/yellow markings need explicit OSM geometry.
 vec3 asphalt=vec3(.354,.356,.360)+weather+grit;
 if((flags&16)!=0)asphalt=vec3(.527,.485,.447)+weather+.65*grit-.09*seams;
 float d=sd.x;
 vec3 gutter=vec3(.298,.292,.278)+grit+weather;
 asphalt=mix(gutter,asphalt,smoothstep(.12-aa,.19+aa,d));
 asphalt-=.067*(1.-smoothstep(0.,.048+aa,abs(d-.16)));
 vec3 kerb=vec3(.764,.745,.695)+weather+grit-.15*pvJoint(along,.60,.016,aa);
 kerb-=.135*smoothstep(-.12-aa,-.035+aa,d);
 if((flags&224)!=0&&d>.0){
  vec3 stripe=(flags&128)!=0?vec3(.934,.776,.310):vec3(.873,.858,.792);
  asphalt=mix(asphalt,stripe+grit,.84*(1.-smoothstep(.16,.7,px)));
 }
 vec3 carriage=mix(kerb,asphalt,smoothstep(-aa,aa,d));
 float edge=.145+.065*smoothstep(-.45,.02,sd.y);
 colour=mix(colour,carriage,smoothstep(-edge-aa,-edge+aa,d));
 return mix(albedo,colour,fade);
}
`;

async function createPaving(gl,program,onChange,background){
  const files=['station-db458d30ea79.bin.gz','hills-358b4cfcf962.bin.gz','campus-94d51c9bd888.bin.gz'];
  const id=gl.getUniformLocation(program,'pvIndex'),data=gl.getUniformLocation(program,'pvAtlas');
  const enabled=gl.getUniformLocation(program,'pvEnabled');
  if(enabled===null||typeof DecompressionStream==='undefined')return {bind(){}};
  const target=gl.TEXTURE_2D;
  let index,atlas,w,h,pages;
  const masks=[],roadTrees=new Set();
  // Only the walking camera clears illustrative trunks inside a carriageway.
  // Use the same page coordinates as the fragment shader. Keep original transforms.
  function checkRoots(trees){
    if(!trees)return;
    for(let i=0;i<trees.length;i++){
      const [x,y]=trees[i];
      if(x<0||x>=1800||y<0||y>=2060)continue;
      const u=x/6,v=y/6,k=(Math.floor(u)+300*Math.floor(v))*2;
      if(!pages[k])continue;
      const X=(pages[k]-1)*17+1+Math.floor((u%1)*15);
      const Y=(pages[k+1]-1)*17+1+Math.floor((v%1)*15);
      for(const strip of masks)if(Y>=strip.y&&Y<strip.end&&strip.red[(Y-strip.y)*w+X]>128)roadTrees.add(i);
    }
  }
  async function read(file){
    const url='blender/paving/'+file;
    let bytes;
    if(typeof atlasBytes==='function')bytes=await atlasBytes(url);
    else {
      const r=await fetch(url);
      if(!r.ok)throw Error(file+' '+r.status);
      bytes=await r.arrayBuffer();
    }
    if(new Uint8Array(bytes)[0]===31){
      const flow=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes=await new Response(flow).arrayBuffer();
    }
    return bytes;
  }
  function allocate(unit,format,width,height,filter){
    const t=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(target,t);
    gl.texStorage2D(target,1,format,width,height);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return t;
  }
  function upload(bytes,first){
    const [nx,ny,width,height,y,rows]=new Uint32Array(bytes,0,6);
    const start=24+(first?nx*ny*2:0),area=width*rows;
    if(nx!==300||ny!==344||!rows||y+rows>height||bytes.byteLength!==start+area*4||
       (first?(y!==0||Math.max(width,height)>gl.getParameter(gl.MAX_TEXTURE_SIZE)):(width!==w||height!==h)))
      throw Error('Pavement data size');
    // Undo horizontal deltas directly into interleaved RGBA for one strip.
    const packed=new Uint8Array(bytes,start),pixels=new Uint8Array(area*4);
    for(let row=0;row<rows;row++){
      let r=0,g=0,b=0,a=0;
      for(let i=row*width,end=i+width;i<end;i++){
        pixels[4*i]=r+=packed[i];
        pixels[4*i+1]=g+=packed[i+area];
        pixels[4*i+2]=b+=packed[i+area*2];
        pixels[4*i+3]=a+=packed[i+area*3];
      }
    }
    const red=new Uint8Array(area);
    for(let i=0;i<area;i++)red[i]=pixels[i*4];
    masks.push({y,end:y+rows,red});
    try{
      if(first){
        pages=new Uint8Array(bytes,24,nx*ny*2).slice();
        w=width;h=height;
        index=allocate(4,gl.RG8,nx,ny,gl.NEAREST);
        gl.texSubImage2D(target,0,0,0,nx,ny,gl.RG,gl.UNSIGNED_BYTE,new Uint8Array(bytes,24,nx*ny*2));
        atlas=allocate(5,gl.RGBA8,w,h,gl.LINEAR);
      }else{
        gl.activeTexture(gl.TEXTURE0+5);
        gl.bindTexture(target,atlas);
      }
      gl.texSubImage2D(target,0,0,y,width,rows,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    }finally{gl.activeTexture(gl.TEXTURE0);}
  }
  upload(await read(files[0]),true);
  // Empty strips have zero coverage, so the original terrain is visible
  // until their own upload. No change to the depth or shadow programs.
  const ready=(async()=>{
    if(background)await background;
    let failure;
    for(const file of files.slice(1)){
      try{
        const bytes=await read(file);
        if(gl.isContextLost())return;
        upload(bytes,false);
        onChange?.();
      }catch(e){failure=e;console.warn('Pavement',file,e);}
    }
    if(failure)throw failure;
  })();
  return {ready,checkRoots,roadTrees,bind(){
    gl.activeTexture(gl.TEXTURE0+4);gl.bindTexture(target,index);gl.uniform1i(id,4);
    gl.activeTexture(gl.TEXTURE0+5);gl.bindTexture(target,atlas);gl.uniform1i(data,5);
    gl.uniform1i(enabled,1);
    gl.activeTexture(gl.TEXTURE0);
  }};
}
