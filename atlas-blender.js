'use strict';
// Large assets may share a slow connection. A steady trickle of bytes is
// progress, so expire only a stalled transfer and retry a transient failure.
// Only the public content-addressed files use persistent storage. Unversioned
// manifests and route data continue to revalidate normally.
let atlasAssetStore;
async function atlasBytes(url,progress,priority='auto'){
  const key=url.match(/-([0-9a-f]{12})\.|[?&]sha=([0-9a-f]{16})/);
  let cache;
  if(key&&globalThis.isSecureContext&&globalThis.crypto?.subtle){
    try{
      cache=await (atlasAssetStore??=caches.open('cuhk-atlas-public-mesh-v1'));
      const response=await cache.match(url);
      if(response){
        const data=await response.arrayBuffer();
        progress?.(data.byteLength);return data;
      }
    }catch{cache=null}
  }
  const data=await atlasDownload(url,progress,priority);
  if(cache){
    const digest=key[1]||key[2];
    // Never cache a truncated or transparently transformed CDN response.
    crypto.subtle.digest('SHA-256',data).then(sum=>{
      const prefix=Array.from(new Uint8Array(sum,0,digest.length/2),b=>b.toString(16).padStart(2,'0')).join('');
      if(prefix===digest)return cache.put(url,new Response(data));
    }).catch(()=>{});
  }
  return data;
}
async function atlasDownload(url,progress,priority){
  for(let attempt=0;attempt<2;attempt++){
    const ctrl=new AbortController();
    let timer;
    function renew(){
      clearTimeout(timer);
      timer=setTimeout(()=>ctrl.abort(),90000);
    }
    try{
      renew();
      const res=await fetch(url,{signal:ctrl.signal,priority,
        cache:/[-?=][0-9a-f]{12}\./.test(url)||/[?&]sha=[a-f0-9]{16}/.test(url)?'force-cache':'default'});
      if(!res.ok)throw Object.assign(Error(url+' '+res.status),{status:res.status});
      if(!res.body)return await res.arrayBuffer();
      const reader=res.body.getReader(),parts=[];
      let n=0;
      while(true){
        const {done,value}=await reader.read();if(done)break;
        renew();parts.push(value);n+=value.byteLength;progress?.(n);
      }
      const joined=new Uint8Array(n);let offset=0;
      for(const part of parts){joined.set(part,offset);offset+=part.byteLength}
      return joined.buffer;
    }catch(e){
      if(attempt===1||(e.status&&e.status<500))throw e;
    }finally{clearTimeout(timer)}
  }
}
// Real Blender meshes in the existing Atlas frame (east, south, mPD).
// Shoreline and bridge geometry is already present in the native export.
async function createBlenderLayer(gl,shader,progress,regionInfo,deferred=false) {
  if(typeof DecompressionStream==='undefined')return null;
  const src='blender/';
  const manifest=async file=>JSON.parse(new TextDecoder().decode(await atlasBytes(src+file)));
  const [meta,packed]=await Promise.all([manifest('native/manifest.json?v=original'),
    manifest('native/packed.json?v=1').catch(()=>null)]),region=regionInfo;
  if(meta.stride!==20||meta.version!==1)throw Error('Blender asset version');
  const p=gl.createProgram();
  gl.attachShader(p,shader(gl.VERTEX_SHADER,`#version 300 es
  layout(location=0) in vec3 position;layout(location=1) in vec3 normal;
  layout(location=2) in float kind;layout(location=3) in vec4 color;
  uniform mat4 vp;out vec3 point,norm,base;flat out int material,slot;
  void main(){
    point=position;norm=normal;base=color.rgb;material=int(kind);
    slot=int(round(color.a*255.));gl_Position=vp*vec4(point,1.);
  }`));
  gl.attachShader(p,shader(gl.FRAGMENT_SHADER,`#version 300 es
  precision highp float;precision highp int;
  in vec3 point,norm,base;flat in int material,slot;out vec4 outColor;
  uniform bool daylight;
  // Six vec4s per Principled node. At 154 materials this needs 14,880 bytes.
  layout(std140) uniform AtlasNative { vec4 nativeRows[${6*((meta.materials?.length||0)+1)}]; };
  ${NATURE_GLSL}
  vec3 nativeSRGB(vec3 linearColor){
    vec3 c=max(linearColor,vec3(0.));
    return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,greaterThan(c,vec3(.0031308)));
  }
  // Normalized 3D fBm in Blender object space. Fade subpixel octaves.
  float nativeGrain(vec3 q,vec4 grain,float lacunarity,float footprint){
    float value=0.,weight=0.,amplitude=1.;
    for(int i=0;i<5;i++){
      float w=amplitude*clamp(grain.y+1.-float(i),0.,1.);
      if(w<=0.||footprint>=1.4)break;
      value+=w*(noise3(q)-.5)*(1.-smoothstep(.3,1.4,footprint));
      weight+=w;
      q*=lacunarity;footprint*=lacunarity;amplitude*=grain.z;
    }
    return .5+value/max(weight,.0001);
  }
  void main(){
    int row=slot<${(meta.materials?.length||0)+1}?6*slot:0;
    vec4 paint=nativeRows[row],bs=nativeRows[row+1],grain=nativeRows[row+2],detail=nativeRows[row+3];
    vec4 low=nativeRows[row+4],high=nativeRows[row+5];
    vec3 n=normalize(norm),v=toEye(point);
    if(daylight&&dot(v,n)<0.)n=-n;
    vec3 dx=dFdx(point),dy=dFdy(point);
    vec3 q=point*vec3(1.,-1.,1.);
    if(material==3&&row>0){
      float phase=time/(719./24.);
      q=q*low.xyz+high.xyz*(floor(phase)+smoothstep(0.,1.,fract(phase)));
    }
    float h=grain.x>0.?nativeGrain(q*grain.x,grain,detail.z,grain.x*max(length(dx),length(dy))):.5;
    vec2 slope=vec2(dFdx(h),dFdy(h))*grain.w*detail.x;
    if(grain.w!=0.){
      vec3 tx=cross(dy,n),ty=cross(n,dx);
      float det=dot(dx,tx);
      n=normalize(n-(slope.x*tx+slope.y*ty)*sign(det)/max(abs(det),1e-10));
    }
    vec3 colorLinear=paint.rgb;
    if(detail.w>0.)colorLinear=mix(low.rgb,high.rgb,clamp((h-low.w)/(high.w-low.w),0.,1.));
    vec3 albedo=row>0?nativeSRGB(colorLinear):base;
    vec3 c=albedo*(.77+.23*abs(n.z));
    if(daylight){
      c=lightSurface(albedo,point,n,1.);
      if(material==4)c=max(c,lightSurface(albedo,point,-n,.74)*.73);
      float rough=paint.w,metal=bs.x,ior=bs.y,trans=bs.z,coat=bs.w;
      if(rough<.54||metal>0.||coat>0.||trans>0.){
        vec3 r=reflect(-v,n);
        float ratio=(ior-1.)/(ior+1.);
        float fr=pow(1.-clamp(dot(v,n),0.,1.),5.);
        float fresnel=mix(ratio*ratio,1.,fr);
        float gloss=1.-rough*rough;
        vec3 reflection=skyBase(normalize(vec3(r.xy,abs(r.z)+.02)));
        float strength=gloss*mix(fresnel+(1.-fresnel)*trans*.38,.68+.32*fr,metal);
        strength+=coat*(.04+.96*fr)*(1.-strength);
        c=mix(c,reflection*mix(vec3(1.),albedo,metal),clamp(strength,0.,1.));
        float mu=clamp(dot(r,sunDir),0.,1.);
        float spec=pow(mu,2./max(.0009,rough*rough))*gloss;
        spec+=coat*pow(mu,2./max(.0009,detail.y*detail.y));
        if(spec>.001)c+=sunCol*spec*sunShadow(point,n)*(.24+.76*max(trans,metal));
      }
      if(material==8)c+=albedo*(.15+night*.72);
      c=applyFog(c,point);
    }
    outColor=vec4(c,1.);
  }`));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const vp=gl.getUniformLocation(p,'vp'),lighting=gl.getUniformLocation(p,'daylight');
  const groups=new Map();
  async function load(g){
    const normal=g.normals,total=g.compressedBytes+(normal?.compressedBytes||0),received=[0,0];
    async function fetchStream(desc,i){
      let bytes=await atlasBytes(src+desc.file,n=>{
        received[i]=Math.min(n,desc.compressedBytes);progress?.(g.id,received[0]+received[1],total);
      });
      const magic=new Uint8Array(bytes);
      if(magic[0]===31&&magic[1]===139)
        bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      if(bytes.byteLength!==desc.bytes)throw Error('Incomplete '+desc.file);
      return bytes;
    }
    const block=packed?.[g.id];
    let data;
    if(block&&normal&&block.mesh===g.sha256&&block.vectors===normal.sha256){
      try{
        const buf=await filmInflate(await atlasBytes(src+block.file));
        if(globalThis.crypto?.subtle){
          const digest=await crypto.subtle.digest('SHA-256',buf);
          if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==block.digest)throw Error('Site hash');
        }
        data=unpackAtlasSite(buf,g.vertices);
        progress?.(g.id,total,total);
      }catch(e){console.warn('Using original landmark files',e)}
    }
    const [bytes,vectors]=data||await Promise.all([fetchStream(g,0),normal&&fetchStream(normal,1)]);
    if(g.bytes!==g.vertices*20||g.vertices%3||(normal&&normal.bytes!==g.vertices*12)||
      (meta.materialSlotOffset===19&&!normal))throw Error('Invalid Blender layout '+g.id);
    if(!load.ubo){
      const mats=meta.materials||[],rows=new Float32Array((mats.length+1)*24);
      if(rows.byteLength>gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE))throw Error('Blender material table size');
      rows[3]=.8;rows[5]=1.5;
      for(const m of mats){
        const {noise,bump,ramp,flow}=m;
        const stops=flow?[[...flow.scale,0],[...flow.keys[1].slice(1),1]]:ramp?.stops;
        rows.set([
          ...m.base.slice(0,3),m.roughness,m.metallic,m.ior,m.transmission,m.coat,
          noise?.scale||0,noise?.detail||0,noise?.roughness||0,(bump?.strength||0)*(bump?.invert?-1:1),
          bump?.distance||0,m.coatRoughness,noise?.lacunarity||2,ramp?.connected?1:0,
          ...(stops?.flat()||[0,0,0,0,0,0,0,1])
        ],m.id*24);
      }
      load.ubo=gl.createBuffer();
      gl.bindBuffer(gl.UNIFORM_BUFFER,load.ubo);gl.bufferData(gl.UNIFORM_BUFFER,rows,gl.STATIC_DRAW);
      gl.uniformBlockBinding(p,gl.getUniformBlockIndex(p,'AtlasNative'),0);
      gl.bindBufferBase(gl.UNIFORM_BUFFER,0,load.ubo);
      gl.bindBuffer(gl.UNIFORM_BUFFER,null);
    }
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.STATIC_DRAW);
    [[3,gl.FLOAT,false,0],[3,gl.BYTE,true,12],[1,gl.UNSIGNED_BYTE,false,15],[4,gl.UNSIGNED_BYTE,true,16]].forEach(([num,type,norm,off],i)=>{
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,num,type,norm,20,off);
    });
    if(vectors){
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,vectors,gl.STATIC_DRAW);
      gl.vertexAttribPointer(1,3,gl.FLOAT,false,12,0);
    }
    gl.bindVertexArray(null);
    groups.set(g.id,{...g,vao});
  }
  // A historic visit may need only the square. Returning to the present
  // reuses its VAO, shader and material table, and adds the other sites.
  const pending=new Map();
  function request(id){
    if(!pending.has(id)){
      const g=meta.groups.find(m=>m.id===id);
      if(!g)throw Error('Unknown site '+id);
      pending.set(id,load(g).catch(e=>{pending.delete(id);throw e}));
    }
    return pending.get(id);
  }
  async function all(){
    const result=await Promise.allSettled(meta.groups.map(g=>request(g.id)));
    for(const r of result)if(r.status==='rejected')console.warn('Blender',r.reason);
  }
  if(!deferred)await all();
  function drawGeometry(){
    for(const b of groups.values()){
      gl.bindVertexArray(b.vao);gl.drawArrays(gl.TRIANGLES,0,b.vertices);
    }
  }
  // Only dated objects, never the rest of the modern plaza or planting.
  // The gate was unveiled in December 1987 (UL50, 1980s gallery). N7A
  // opened on 12 Dec 2003. H4/H6/H7 use their own atlas records.
  function drawPeriod(period){
    const names=[];
    const render=(year,ids)=>{
      const hits=[];
      for(const id of ['mall','harmony']){
        const g=groups.get(id);if(!g)continue;
        gl.bindVertexArray(g.vao);
        for(const r of g.ranges){
          const code=r.name.match(/· (H[467]) \//)?.[1];
          let tag;
          if(code&&ids.has({H4:'b7',H6:'b11',H7:'b12'}[code]))tag=code;
          // The sculpture rests on the stepped base at 101.22 mPD. Draw
          // the complete modern support as context, not as a date for the paving.
          if(year>=1987&&/Gate of Wisdom|The Beacon|Library Square/.test(r.name))tag='Gate';
          if(id==='harmony'&&year>=2003&&/^N7A [|] 0[1-8]/.test(r.name))tag='N7A';
          if(!tag)continue;
          if(!hits.includes(tag))hits.push(tag);
          gl.drawArrays(gl.TRIANGLES,r.firstTriangle*3,r.triangles*3);
        }
      }
      names.push(hits.join(','));
    };
    if(period.leftIds){
      const edge=Math.round(gl.drawingBufferWidth*period.split);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0,0,edge,gl.drawingBufferHeight);
      render(period.leftYear,period.leftIds);
      gl.scissor(edge,0,gl.drawingBufferWidth-edge,gl.drawingBufferHeight);
    }
    render(period.year,period.ids);
    gl.disable(gl.SCISSOR_TEST);
    return names.join('|');
  }
  function draw(matrix,cam,nature,lit,period){
    if(!groups.size)return;
    gl.useProgram(p);if(nature)nature.setEnv(p,cam);
    gl.uniform1i(gl.getUniformLocation(p,'shadowMap'),2);
    gl.uniformMatrix4fv(vp,false,matrix);gl.uniform1i(lighting,lit);
    gl.disable(gl.STENCIL_TEST);
    if(period)return drawPeriod(period);
    drawGeometry();gl.enable(gl.STENCIL_TEST);
  }
  return {draw,drawGeometry,region,request,all,get ids(){return [...groups.keys()].sort()},has:id=>groups.has(id)};
}
