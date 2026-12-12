'use strict';
// Visual water mask traced on the 2560 px LandsD survey used in Blender.
// Each row is [pixel y, west bank x, east bank x]. Only adjust the local
// shore. The original DEM, native vertices and route heights remain intact.
const atlasHarbour=(()=>{
  // Continue north across the survey edge using Blender's coast.png,
  // registered to the same pixel axes (16x coarser in this section).
  const points=[
    [-840,0],[-806,79],[-774,127],[-742,303],[-710,431],[-678,255],[-646,319],
    [-582,383],[-550,431],[-518,415],[-454,543],[-422,559],[-358,687],[-326,687],
    [-294,735],[-230,863],[-166,975],[-134,991],[-102,1039],[-38,1119],
    [0,1158],[150,1360],[156,1389],[172,1406],[194,1411],[415,1700],[425,1728],
    [445,1745],[461,1747],[506,1791],[562,1834],[615,1865],[670,1888],[740,1907],
    [806,1911],[881,1898],[892,1877],[936,1886],[998,1851],[1045,1844],[1160,1853],
    [1303,1863],[1372,1846],[1487,1817],[1514,1854],[1613,1873],[1664,1874],
    [1745,1847,2560],[1790,1832,2554],[1871,1800,2539],[1960,1782,2512],
    [2032,1794,2480],[2110,1849,2449],[2203,1950,2409],[2267,2017,2372],
    [2349,2110,2331],[2394,2070,2300],[2431,2028,2284],[2472,2066,2290],
    [2510,2107,2324],[2560,2161,2365]
  ];
  const banks=new Float32Array(3400*2);
  for(let y=-840,i=1;y<2560;y++){
    while(y>points[i][0])i++;
    const [a,l,r=2560]=points[i-1],[b,u,v=2560]=points[i],w=(y-a)/(b-a);
    banks[2*(y+840)]=(l+(u-l)*w)/2560;banks[2*(y+840)+1]=(r+(v-r)*w)/2560;
  }
  return banks;
})();

// Height field sampled from the four Blender ground meshes, east / south / mPD.
// The transport grid changes spacing at a shared row/column, never at a cut edge.
function decodeAtlasGround(buffer){
  const v=new DataView(buffer),u=i=>v.getUint16(i,true);
  const edge=u(4),inner=u(6),wide=u(8),fine=u(10),cx=v.getInt16(12,true),cy=v.getInt16(14,true);
  const sea=v.getFloat32(16,true),n=2*edge+inner+1,mid=(n-1)/2;
  if(v.getUint32(0)!==0x43554831||!wide||!fine||!inner||!edge||buffer.byteLength!==52+n*n*2)throw Error('Ground grid');
  const offset=i=>(i-mid)*fine+(wide-fine)*(Math.min(0,i-edge)+Math.max(0,i-edge-inner));
  const index=x=>mid+Math.sign(x)*(Math.min(Math.abs(x)/fine,inner/2)+Math.max(0,Math.abs(x)-inner*fine/2)/wide);
  const raw=new Uint8Array(buffer,52),z=new Float32Array(n*n);
  for(let j=0,k=0;j<n;j++){
    let value=0;
    for(let i=0;i<n;i++,k++){
      const word=raw[k] | (raw[k+n*n]<<8);
      value+=word>=32768?word-65536:word;
      z[k]=value*.25;
      if(z[k]<sea||z[k]>1200)throw Error('Ground height');
    }
  }
  function height(x,y){
    const a=index(x-cx),b=index(y-cy);
    if(a<0||b<0||a>=n-1||b>=n-1)return sea;
    const i=Math.floor(a),j=Math.floor(b),u=a-i,w=b-j,k=i+j*n;
    return (1-w)*((1-u)*z[k]+u*z[k+1])+w*((1-u)*z[k+n]+u*z[k+n+1]);
  }
  return {n,z,edge,inner,sea,cx,cy,offset,index,height};
}

function createAtlasFoundation(url,ready){
  let grid=null,chart=null,offscreen=null;
  const gpu=new WeakMap();
  async function load(){
    const response=await fetch(url);
    if(!response.ok)throw Error('Ground '+response.status);
    let bytes=await response.arrayBuffer();
    if(new DataView(bytes).getUint16(0)===0x1f8b)
      bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    grid=decodeAtlasGround(bytes);
    const {n,cx,cy,offset,z,sea}=grid;
    for(let j=0;j<n;j++){
      const row=840+Math.floor((cy+offset(j)+303.472)*2560/2811.943);
      if(row<0||row>=atlasHarbour.length/2)continue;
      for(let i=0;i<n;i++){
        const u=(cx+offset(i)+458.374)/2823.487,k=j*n+i;
        if(u<0||u>=1)continue;
        if(u>=atlasHarbour[row*2]&&u<atlasHarbour[row*2+1])z[k]=sea;
        else if(z[k]===sea)z[k]=1;
      }
    }
    ready();
  }
  load().catch(e=>console.warn('Atlas terrain',e));
  // One shaded chart for the plan, minimap, and non-WebGL browsers. No
  // present-day façades or streets are burned into the historical terrain.
  function palette(){
    const {z,n,offset,sea}=grid;
    const c=document.createElement('canvas');c.width=c.height=n;
    const ctx=c.getContext('2d'),im=ctx.createImageData(n,n),d=im.data;
    const stride=Array.from({length:n},(_,i)=>offset(i+1)-offset(i-1));
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      const h=z[k],east=((z[k+1]??h)-(z[k-1]??h))/stride[i],south=((z[k+n]??h)-(z[k-n]??h))/stride[j];
      const slope=Math.sqrt(1+east*east+south*south);
      const tone=Math.min(22,Math.max(-54,61*((.65*east+.55*south+.76)/slope-.76)-Math.min(27,h*.051)));
      const water=h<=sea;
      d[4*k]=water?152:198+tone;d[4*k+1]=water?197:216+tone;d[4*k+2]=water?203:173+tone;d[4*k+3]=255;
    }
    ctx.putImageData(im,0,0);return c;
  }
  function plan(ctx,x,y,scale,angle,cx,cy,alpha=1){
    if(!grid)return false;
    const {edge,inner,n,offset}=grid;
    chart??=palette();
    ctx.save();ctx.globalAlpha*=alpha;ctx.translate(cx,cy);ctx.rotate(angle);ctx.scale(scale,scale);
    ctx.translate(grid.cx-x,grid.cy-y);
    const cut=[0,edge,edge+inner,n-1];
    for(let j=0;j<3;j++)for(let i=0;i<3;i++){
      const u=cut[i],v=cut[j],w=cut[i+1],h=cut[j+1];
      ctx.drawImage(chart,u+.5,v+.5,w-u,h-v,offset(u),offset(v),offset(w)-offset(u)+.55/scale,offset(h)-offset(v)+.55/scale);
    }
    ctx.restore();return true;
  }
  // A single row strip instanced across the grid. This pass only writes
  // background colour. Campus mesh depth, lift levels and route tests stay independent.
  function setup(gl){
    const {z,n,offset,cx,cy}=grid;
    const vertices=new Float32Array(n*n*4);
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      const e=((z[k+1]??z[k])-(z[k-1]??z[k]))/(offset(i+1)-offset(i-1));
      const s=((z[k+n]??z[k])-(z[k-n]??z[k]))/(offset(j+1)-offset(j-1));
      vertices[4*k]=cx+offset(i);vertices[4*k+1]=cy+offset(j);
      vertices[4*k+2]=z[k];vertices[4*k+3]=(.64*e+.53*s+.74)/Math.sqrt(1+e*e+s*s);
    }
    const p=gl.createProgram();
    function compile(type,src){
      const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER,`#version 300 es
uniform mat4 projection;
uniform highp sampler2D data;
out vec2 relief,surveyUV;
void main(){
  vec4 point=texelFetch(data,ivec2(gl_VertexID/2,gl_InstanceID+gl_VertexID%2),0);
  relief=point.zw;surveyUV=(point.xy-vec2(-458.374,-303.472))/vec2(2823.487,2811.943);
  gl_Position=projection*vec4(point.xyz,1.);
}`);
    compile(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;
uniform bool aerial,hasPhoto;
uniform sampler2D photo;
uniform float sea;
in vec2 relief,surveyUV;
out vec4 color;
void main(){
  float h=relief.x,s=relief.y-.74;
  vec3 water=aerial?vec3(.30,.55,.62):vec3(.59,.77,.80);
  vec3 land=aerial?vec3(.36,.46,.32)+.24*s:vec3(.78,.85,.69)+.25*s;
  land-=min(.115,max(0.,h)*.00021);
  if(hasPhoto){
    vec2 u=min(surveyUV,1.-surveyUV);
    vec3 survey=texture(photo,surveyUV).rgb;
    land=mix(land,survey*(.96+.28*s),smoothstep(.001,.115,min(u.x,u.y))*.83);
  }
  color=vec4(mix(water,land,smoothstep(sea,sea+.8,h)),1.);
}`);
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,n,n,0,gl.RGBA,gl.FLOAT,vertices);
    return {p,tex,photo:gl.getUniformLocation(p,'photo'),hasPhoto:gl.getUniformLocation(p,'hasPhoto'),projection:gl.getUniformLocation(p,'projection'),sea:gl.getUniformLocation(p,'sea'),aerial:gl.getUniformLocation(p,'aerial')};
  }
  function paint(gl,matrix,aerial=false,photo=null){
    if(!grid)return false;
    gl.activeTexture(gl.TEXTURE0);
    if(!gpu.has(gl))gpu.set(gl,setup(gl));
    const r=gpu.get(gl);
    gl.useProgram(r.p);gl.bindVertexArray(null);gl.bindTexture(gl.TEXTURE_2D,r.tex);
    gl.uniform1i(r.hasPhoto,!!photo);
    gl.uniform1i(r.photo,photo?3:0);
    if(photo){
      gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,photo);gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniformMatrix4fv(r.projection,false,matrix);gl.uniform1f(r.sea,grid.sea);gl.uniform1i(r.aerial,aerial);
    gl.enable(gl.DEPTH_TEST);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*grid.n,grid.n-1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    return true;
  }
  function relief(ctx,{width,height,pivot,angle,tilt,scale,centerY},vertical){
    if(!grid)return false;
    const c=Math.cos(angle),s=Math.sin(angle),st=Math.sin(tilt),ct=Math.cos(tilt);
    const [x,y,z]=pivot;
    if(ct<.001)return plan(ctx,x,y,scale,angle,width/2,centerY);
    if(!offscreen){
      const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{antialias:false});
      offscreen={canvas,gl};
      canvas.onwebglcontextlost=e=>{e.preventDefault();gpu.delete(gl)};
      canvas.onwebglcontextrestored=ready;
    }
    const {gl,canvas}=offscreen;
    if(!gl||gl.isContextLost()){
      ctx.save();ctx.translate(0,centerY+ct*scale*z);ctx.scale(1,st);
      plan(ctx,x,y,scale,angle,width/2,0);ctx.restore();return true;
    }
    const sx=2*scale/width,sy=-2*scale/height;
    const m=[c*sx,s*st*sy,-s*ct/24000,0, -s*sx,c*st*sy,-c*ct/24000,0, 0,-ct*vertical*sy,-st*vertical/24000,0,
      (s*y-c*x)*sx,1-2*centerY/height+((s*x+c*y)*-st+z*ct)*sy,0,1];
    if(canvas.width!==ctx.canvas.width||canvas.height!==ctx.canvas.height){canvas.width=ctx.canvas.width;canvas.height=ctx.canvas.height}
    gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.59,.77,.8,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    paint(gl,m);ctx.drawImage(canvas,0,0,width,height);return true;
  }
  return {paint,plan,relief,get loaded(){return !!grid},height:(x,y)=>grid?.height(x,y)};
}
