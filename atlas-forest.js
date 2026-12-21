'use strict';
// Film master, Blender collection 07. An instance always uses its own original
// mesh and site transform. The 21B close views use four additional shared meshes.
async function createFilmForest(gl,shader,onChange,background,graded) {
  const root='blender/forest/';
  async function bytes(path) {
    if(typeof atlasBytes==='function')return atlasBytes(root+path);
    const res=await fetch(root+path);
    if(!res.ok)throw Error('Forest '+res.status+' '+path);
    return res.arrayBuffer();
  }
  const meta=JSON.parse(new TextDecoder().decode(await bytes('manifest.json?v=1213f2')));
  if(meta.version!==1||meta.palette.length!==9||!meta.packs.length)throw Error('Unsupported Blender forest');
  async function unpack(pack) {
    let buffer=await bytes(pack.file);
    const header=new Uint8Array(buffer,0,2);
    if(header[0]===31&&header[1]===139) {
      const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
      buffer=await new Response(stream).arrayBuffer();
    }
    if(buffer.byteLength!==pack.bytes)throw Error('Truncated forest geometry: '+pack.file);
    return buffer;
  }
  const firstPackage=await unpack(meta.packs[0]);
  const programs=[],buffers=[],arrays=[],models=[],trees=[];
  let disposed=false;
  const stats={instances:meta.instances,meshes:meta.meshes,sourceTriangles:meta.triangles,
    uniqueTriangles:meta.uniqueTriangles,compressedBytes:meta.compressedBytes,loaded:0,loadedMeshes:0,visible:0,triangles:0,calls:0};
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const vao of arrays)gl.deleteVertexArray(vao);
    for(const buf of buffers)gl.deleteBuffer(buf);
    for(const p of programs)gl.deleteProgram(p);
  }
  function link(vs,fs) {
    const p=gl.createProgram();programs.push(p);
    for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
      const s=shader(type,src);gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Ficus: '+gl.getProgramInfoLog(p));
    return p;
  }
  const common=`#version 300 es
    precision highp float;
    layout(location=0) in vec4 xyzSlot;
    layout(location=1) in vec3 faceNormal;
    layout(location=2) in vec4 rowX;
    layout(location=3) in vec4 rowY;
    layout(location=4) in vec4 rowZ;
    uniform mat4 vp;
    vec3 applyInstance(vec3 p,float w){
      vec4 q=vec4(p,w);
      return vec3(dot(rowX,q),dot(rowY,q),dot(rowZ,q));
    }`;
  // Same two wind frequencies as the film. The camera and sun use Atlas y
  // south, but wind phase and procedural grain use Blender y north.
  const vs=common+`
    uniform float time;
    uniform vec3 pigment[16];
    out vec3 point;
    flat out vec3 N,linearColor;
    flat out int leaf;
    void main(){
      int slot=int(xyzSlot.w);
      leaf=slot>=2&&slot!=9?1:0;
      vec3 p=applyInstance(xyzSlot.xyz,1.);
      if(leaf!=0){
        float s=.045*sin(.69*p.x-.77*p.y+.17*p.z+1.51*time)
               +.012*sin(5.*p.x-7.*p.y+3.*p.z+4.*time);
        p+=vec3(s,.61*s,.39*s);
      }
      point=p;
      N=normalize(applyInstance(faceNormal,0.));
      linearColor=pigment[slot];
      gl_Position=vp*vec4(p,1.);
    }`;
  const fs=`#version 300 es
    precision highp float;
    precision highp int;
    in vec3 point;
    flat in vec3 N,linearColor;
    flat in int leaf;
    out vec4 color;
    ${NATURE_GLSL}
    float filmField(vec2 p){
      float k=.55*noise2(p);
      p=mat2(.8,.6,-.6,.8)*p*2.08;
      k+=.26*noise2(p);
      p=mat2(.8,.6,-.6,.8)*p*2.02;
      return k+.126*noise2(p)+.064*noise2(p*2.07);
    }
    ${NATURE_GLSL.includes('morning')?'':'const bool morning=false;'}
    ${NATURE_GLSL.includes('filmGrade(')?'':`vec3 filmGrade(vec3 c){
      // Filmic shoulder on linear Blender colours before display-space fog.
      vec3 x=max(c,vec3(0.))*.86;
      return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),vec3(.46));
    }`}
    void main(){
      vec3 v=toEye(point);
      vec3 n=dot(N,v)<0.?-N:N;
      float lam=dot(n,sunDir);
      vec3 albedo=linearColor;
      vec2 local=vec2(point.x,-point.y);
      vec2 g=local+vec2(.48,.71)*point.z;
      float d=length(eye-point);
      float detail=1.-smoothstep(18.,95.,d);
      float a=.5;
      if(detail>0.){
        float r=filmField(g*(leaf==1?vec2(4.3):vec2(1.3,24.)))+.31*noise2(g*97.);
        albedo*=1.+detail*(r-.66)*.45;
      }
      if(leaf==1){
        // Two-sided thin leaves. The reverse side transmits warm direct light.
        lam=max(lam,-lam*.73);
        if(d<95.)a=filmField(g*vec2(14.,23.));
        if(a<.324&&d<34.)discard;
        albedo*=vec3(1.04,1.,.89)*(.78+.37*noise2(local*.43));
      }else{
        lam=max(lam,0.);
        albedo*=.4+1.28*filmField(vec2((point.x-point.y)*25.,point.z*1.7));
      }
      float shadow=sunShadow(point,n);
      if(cloudCover>0.)shadow*=cloudShade(point);
      vec3 amb=morning?mix(vec3(.185,.156,.124),vec3(.49,.61,.818),.5+.5*n.z):
        ambCol*mix(vec3(.53,.47,.40),vec3(.94,1.03,1.14),.5+.5*n.z);
      if(leaf==1)amb*=.65+.58*a;
      // Skylight and ground bounce under the canopy at eye level.
      if(morning)amb+=vec3(.174,.191,.157)*(1.-smoothstep(12.,65.,d));
      vec3 key=morning?vec3(2.47,1.863,1.286):sunCol*vec3(2.28,1.98,1.66);
      float shine=max(dot(n,normalize(sunDir+v)),0.);
      float spec=leaf==1?.043*pow(shine,19.):.061*pow(shine,24.);
      vec3 c=filmGrade((albedo*(amb+key*lam*shadow)+key*spec*shadow)*(morning?1.:exposure));
      color=vec4(applyFog(c,point),1.);
    }`;
  let program,depth,view,depthView;
  const {crowns,clear}=atlasDetail.closeup;
  const hidden=new Set(graded?clear:[]),replacements=new Set();
  const palette=new Float32Array([...meta.palette.flatMap(m=>m.linear),...crowns.palette.flat()]);
  function buffer() {
    const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(gl.ARRAY_BUFFER,b);
    return b;
  }
  function attribute(i,n,stride,offset,instanced=false) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride,offset);
    if(instanced)gl.vertexAttribDivisor(i,1);
  }
  function recordSites(m,matrix) {
    m.first=trees.length;
    for(let j=0;j<matrix.length;j+=12){
      trees.push([matrix[j+3],matrix[j+7],matrix[j+11],
        10*matrix[j+10],6.54*Math.hypot(matrix[j],matrix[j+4])]);
    }
  }
  function install(m,buf,offset) {
    // Lossless byte planes of Blender's float32 rest coordinates. A tag with
    // bit 7 set reuses A,C of the preceding triangle (A,B,C) for (A,C,D).
    const matrix=new Float32Array(buf,offset,12*m.instances);
    if(!m.ids)atlasDetail.place(matrix,graded);
    offset+=matrix.byteLength;
    const tags=new Uint8Array(buf,offset,m.triangles);
    const planes=new Uint8Array(buf,offset+tags.length,12*m.positions);
    const xyz=new Float32Array(m.positions*3),raw=new Uint8Array(xyz.buffer);
    for(let j=0;j<12;j++){
      const row=j*m.positions;
      for(let i=0;i<m.positions;i++)raw[i*12+j]=planes[row+i];
    }
    // 21B stores shared positions and delta-coded corner indices.
    let corners;
    if(m.ids){
      const n=m.triangles*3,src=new Uint8Array(buf,offset+tags.length+planes.length,4*n);
      corners=new Uint32Array(n);
      for(let j=0,a=0;j<n;j++){
        a=corners[j]=a+(src[j]|src[n+j]<<8|src[2*n+j]<<16|src[3*n+j]<<24);
        if(a>=m.positions)throw Error('Invalid crown index');
      }
    }
    const v=new Float32Array(m.triangles*21);
    let k=0;
    for(let t=0,o=0;t<tags.length;t++,o+=21) {
      const tag=tags[t],slot=m.ids?(tag?tag+8:9):tag&127;
      if(slot>=(m.ids?16:meta.palette.length))throw Error('Invalid Ficus material');
      if(m.ids){
        for(let j=0;j<3;j++){
          const start=corners[t*3+j]*3;
          for(let a=0;a<3;a++)v[o+j*7+a]=xyz[start+a];
        }
      }else if(tag&128){
        for(let j=0;j<3;j++){v[o+j]=v[o-21+j];v[o+7+j]=v[o-7+j];}
      }else{
        for(let j=0;j<3;j++)v[o+j]=xyz[k++];
        for(let j=0;j<3;j++)v[o+7+j]=xyz[k++];
      }
      if(!m.ids)for(let j=0;j<3;j++)v[o+14+j]=xyz[k++];
      // Reconstruct the original flat face normal in model space before
      // any world-space translation. This avoids precision loss near trails.
      const a=v[o+7]-v[o],b=v[o+8]-v[o+1],c=v[o+9]-v[o+2];
      const x=v[o+14]-v[o],y=v[o+15]-v[o+1],z=v[o+16]-v[o+2];
      const nx=b*z-c*y,ny=c*x-a*z,nz=a*y-b*x;
      const scale=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
      for(let i=o;i<o+21;i+=7){
        v[i+3]=slot;v[i+4]=nx*scale;v[i+5]=ny*scale;v[i+6]=nz*scale;
      }
    }
    if(!m.ids&&k!==xyz.length)throw Error('Invalid Ficus topology');
    const vao=gl.createVertexArray();arrays.push(vao);gl.bindVertexArray(vao);
    buffer();gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);
    attribute(0,4,28,0);attribute(1,3,28,16);
    const inst=buffer(),active=new Float32Array(matrix.length);
    gl.bufferData(gl.ARRAY_BUFFER,active.byteLength,gl.DYNAMIC_DRAW);
    for(let i=0;i<3;i++)attribute(2+i,4,48,16*i,true);
    if(!m.ids&&m.first===undefined)recordSites(m,matrix);
    const first=m.first;
    const [lo,hi]=m.bounds,center=lo.map((a,i)=>(a+hi[i])*.5),extent=lo.map((a,i)=>(hi[i]-a)*.5);
    // Transform the original mesh's bounding box once. Expand the envelope
    // by the greatest possible leaf displacement before testing clip planes.
    const boxes=new Float32Array(m.instances*6);
    for(let i=0;i<m.instances;i++){
      const j=i*12;
      for(let a=0;a<3;a++){
        const r=j+4*a;
        boxes[i*6+a]=matrix[r+3]+matrix[r]*center[0]+matrix[r+1]*center[1]+matrix[r+2]*center[2];
        boxes[i*6+3+a]=.065+Math.abs(matrix[r])*extent[0]+Math.abs(matrix[r+1])*extent[1]+Math.abs(matrix[r+2])*extent[2];
      }
    }
    models.push({ids:m.ids,first,vao,inst,matrix:matrix.slice(),active,boxes,triangles:m.triangles,count:m.instances});
    if(!m.ids){stats.loaded+=m.instances;stats.loadedMeshes++;}
  }
  function submit(pack,buf) {
    let offset=0;
    for(const m of pack.models){install(m,buf,offset);offset+=m.bytes;}
    if(offset!==pack.bytes)throw Error('Invalid Ficus package');
  }
  const prevVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING),prevBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING),
        prevProgram=gl.getParameter(gl.CURRENT_PROGRAM);
  try{
    program=link(vs,fs);
    depth=link(common+`
      void main(){gl_Position=vp*vec4(applyInstance(xyzSlot.xyz,1.),1.);}`,
      `#version 300 es
      precision highp float;out vec4 depthColor;void main(){depthColor=vec4(1.);}`);
    view=gl.getUniformLocation(program,'vp');
    depthView=gl.getUniformLocation(depth,'vp');
    gl.useProgram(program);
    gl.uniform3fv(gl.getUniformLocation(program,'pigment[0]'),palette);
    gl.uniform1i(gl.getUniformLocation(program,'shadowMap'),2);
    // Package zero contains every station-area variant and its transforms.
    // Deferred placements are available now so passage indices never change.
    submit(meta.packs[0],firstPackage);
    for(const pack of meta.packs.slice(1))for(const m of pack.models){
      if(m.placement?.length!==12*m.instances)throw Error('Missing Ficus placements');
      const placement=m.placement.slice();
      atlasDetail.place(placement,graded);recordSites(m,placement);
    }
    if(trees.length!==meta.instances)throw Error('Incomplete Blender forest');
  }catch(e){dispose();throw e;}
  finally{gl.bindVertexArray(prevVAO);gl.bindBuffer(gl.ARRAY_BUFFER,prevBuffer);gl.useProgram(prevProgram);}

  const planes=new Float64Array(24);
  function render(vp,cam,nature,shadow){
    if(disposed)return;
    for(let i=0;i<6;i++){
      const row=i>>1,sign=i%2?1:-1;
      for(let j=0;j<4;j++)planes[4*i+j]=vp[j*4+3]+sign*vp[j*4+row];
    }
    const prev=gl.getParameter(gl.CURRENT_PROGRAM),vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING),
          saved=gl.getParameter(gl.ARRAY_BUFFER_BINDING),stencil=gl.isEnabled(gl.STENCIL_TEST),
          culling=gl.isEnabled(gl.CULL_FACE);
    let shown=0,calls=0,triangles=0,close=0;
    try{
      if(shadow){gl.useProgram(depth);gl.uniformMatrix4fv(depthView,false,vp);}
      else{nature.setEnv(program,cam);gl.uniformMatrix4fv(view,false,vp);}
      if(stencil)gl.disable(gl.STENCIL_TEST);
      if(culling)gl.disable(gl.CULL_FACE);
      const local=cam?.local,eye=cam?.eye,skip=cam?.excludeTrees;
      for(const m of models){
        const {count,matrix,active,boxes,first}=m;
        let n=0;
        test:for(let i=0;i<count;i++){
          const j=i*12,q=i*6;
          const id=m.ids?m.ids[i]:first+i;
          if(hidden.has(id)||skip?.has(id)||cam?.roadTrees?.has(id))continue;
          // Use a single crown per site. Keep the original stand for the
          // overview, for distant sites and until the full update is ready.
          if(m.ids||replacements.has(id)){
            const near=cam?.persp&&Math.hypot(matrix[j+3]-eye[0],matrix[j+7]-eye[1],matrix[j+11]-eye[2])<48;
            if(m.ids?!near:near)continue;
          }
          if(local&&(matrix[j+3]-eye[0])**2+(matrix[j+7]-eye[1])**2>85*85)continue;
          for(let r=0;r<24;r+=4){
            const a=planes[r],b=planes[r+1],c=planes[r+2];
            if(a*boxes[q]+b*boxes[q+1]+c*boxes[q+2]+planes[r+3]+
               Math.abs(a)*boxes[q+3]+Math.abs(b)*boxes[q+4]+Math.abs(c)*boxes[q+5]<0)continue test;
          }
          for(let k=0;k<12;k++)active[n++]=matrix[j+k];
        }
        if(!n)continue;
        gl.bindVertexArray(m.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,m.inst);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,active,0,n);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.triangles*3,n/12);
        if(m.ids)close+=n/12;shown+=n/12;triangles+=n/12*m.triangles;calls++;
      }
      if(!shadow)Object.assign(stats,{visible:shown,triangles,calls,close});
      else stats.shadowInstances=shown;
    }finally{
      if(culling)gl.enable(gl.CULL_FACE);
      if(stencil)gl.enable(gl.STENCIL_TEST);
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,saved);gl.useProgram(prev);
    }
  }
  // Two connections for background meshes leave bandwidth for façades.
  // Missing batches remain undrawn. Every finished group is immediately usable.
  let next=1;
  const failures=[];
  async function stream() {
    if(background)await background;
    while(next<meta.packs.length&&!disposed) {
      const pack=meta.packs[next++];
      try{
        const buf=await unpack(pack);
        if(disposed)return;
        const vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING),saved=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        try{submit(pack,buf);}
        finally{gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,saved);}
        onChange?.();
      }catch(e){failures.push(e);}
    }
  }
  const complete=Promise.all([stream(),stream()]).then(()=>{
    if(!disposed&&failures.length)throw failures[0];
    if(!disposed&&(stats.loaded!==trees.length||stats.loadedMeshes!==meta.meshes))throw Error('Incomplete Ficus batches');
    return stats;
  });
  async function closeup(){
    const buf=await filmInflate(await atlasBytes('stream/'+crowns.file,null,'low'));
    if(disposed)return;
    if(buf.byteLength!==crowns.bytes)throw Error('Truncated 21B crowns');
    const vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING),saved=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const start=models.length;
    try{
      let offset=0;
      for(const m of crowns.models){
        install(m,buf,offset);
        offset+=48*m.instances+13*m.triangles+12*m.positions;
      }
      if(offset!==buf.byteLength)throw Error('Crown data length');
      for(const m of crowns.models)for(const id of m.ids)if(id>=0)replacements.add(id);
      stats.closeSites=replacements.size+3;
    }catch(e){models.length=start;throw e}
    finally{gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,saved)}
  }
  return {closeup,draw:(vp,cam,nature)=>render(vp,cam,nature,false),drawShadow:(vp,cam)=>render(vp,cam,null,true),
    dispose,trees,count:trees.length,stats,complete};
}
