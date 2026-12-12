'use strict';
// Large assets may share a slow connection. A steady trickle of bytes is
// progress, so expire only a stalled transfer and retry a transient failure.
async function atlasBytes(url,progress){
  for(let attempt=0;attempt<2;attempt++){
    const ctrl=new AbortController();
    let timer;
    function renew(){
      clearTimeout(timer);
      timer=setTimeout(()=>ctrl.abort(),90000);
    }
    try{
      renew();
      const res=await fetch(url,{signal:ctrl.signal});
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
// A failed group keeps its original geometry, including its shoreline and bridges.
async function createBlenderLayer(gl,shader,progress) {
  if(typeof DecompressionStream==='undefined')return null;
  const src='blender/';
  const manifest=async file=>JSON.parse(new TextDecoder().decode(await atlasBytes(src+file)));
  const [meta,region]=await Promise.all([manifest('manifest.json?v=1213'),manifest('region.json?v=1213').catch(()=>null)]);
  if(meta.stride!==20||meta.version!==1)throw Error('Blender asset version');
  const p=gl.createProgram();
  gl.attachShader(p,shader(gl.VERTEX_SHADER,`#version 300 es
  layout(location=0) in vec3 position;layout(location=1) in vec3 normal;
  layout(location=2) in float kind;layout(location=3) in vec4 color;
  uniform mat4 vp;out vec3 point,norm,base;flat out int material;
  void main(){point=position;norm=normal;base=color.rgb;material=int(kind);gl_Position=vp*vec4(point,1.);}`));
  gl.attachShader(p,shader(gl.FRAGMENT_SHADER,`#version 300 es
  precision highp float;
  in vec3 point,norm,base;flat in int material;out vec4 outColor;
  uniform bool daylight;
  ${NATURE_GLSL}
  void main(){
    vec3 n=normalize(norm),v=toEye(point);
    if(dot(v,n)<0.)n=-n;
    vec3 albedo=base*(.955+.09*noise2((point.xy+point.z*.63)*5.));
    vec3 c=albedo*(.77+.23*abs(n.z));
    if(daylight){
      c=lightSurface(albedo,point,n,1.);
      if(material==4)c=max(c,lightSurface(albedo,point,-n,.74)*.73);
      if(material==3||material==5||material==6){
        if(material==3){
          vec2 w=vec2(noise2(point.xy*1.4+time*.24),noise2(point.yx*2.7-time*.27))-.5;
          n=normalize(n+vec3(w*(point.z>120.?.035:.105),0.));
        }
        vec3 r=reflect(-v,n);float fr=pow(1.-clamp(dot(v,n),0.,1.),4.);
        vec3 reflection=skyBase(normalize(vec3(r.xy,abs(r.z)+.02)));
        float strength=material==3?.22+.55*fr:material==5?.5:.055+fr*.19;
        c=mix(c,reflection,strength)+sunCol*pow(max(dot(r,sunDir),0.),105.)*sunShadow(point,n);
      }
      if(material==8)c+=base*(.15+night*.72);
      c=applyFog(c,point);
    }
    outColor=vec4(c,1.);
  }`));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const vp=gl.getUniformLocation(p,'vp'),lighting=gl.getUniformLocation(p,'daylight');
  const groups=new Map();
  async function load(g){
    let bytes=await atlasBytes(src+g.file,n=>progress?.(g.id,n,g.compressedBytes));
    if(new Uint8Array(bytes)[0]===31&&new Uint8Array(bytes)[1]===139)
      bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if(bytes.byteLength!==g.bytes||g.bytes!==g.vertices*20||g.vertices%3)throw Error('Incomplete '+g.id);
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.STATIC_DRAW);
    [[3,gl.FLOAT,false,0],[3,gl.BYTE,true,12],[1,gl.UNSIGNED_BYTE,false,15],[4,gl.UNSIGNED_BYTE,true,16]].forEach(([num,type,norm,off],i)=>{
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,num,type,norm,20,off);
    });
    groups.set(g.id,{...g,vao});
  }
  const all=region?.mesh?[...meta.groups,region.mesh]:meta.groups;
  const result=await Promise.allSettled(all.map(load));
  for(const r of result)if(r.status==='rejected')console.warn('Blender',r.reason);
  const lake=groups.get('lake'),bridges=lake?.bridges.flat();
  const inside=(x,y,ring,buffer=0)=>{
    let hit=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,b]=ring[i],[c,d]=ring[j];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
      if(buffer){
        const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        if((x-a-dx*t)**2+(y-b-dy*t)**2<buffer*buffer)return true;
      }
    }return hit;
  };
  function replace(batch,vertices,index){
    const soil=batch.family===0,old=batch.family===1&&!batch.building&&batch.page<0;
    if(!old&&!(soil&&lake))return index;
    if(soil){
      const island=lake.island;
      for(let i=0;i<vertices.length;i+=6){
        const x=vertices[i],y=vertices[i+1],z=vertices[i+2];
        if(x<1011||x>1067||y<1373||y>1406||z<=island.base)continue;
        if(inside(x,y,island.polygon,island.buffer))vertices[i+2]=island.base+(z-island.base)*island.factor;
      }
    }
    let k=0;
    for(let i=0;i<index.length;i+=3){
      const a=6*index[i],b=6*index[i+1],c=6*index[i+2],x=(vertices[a]+vertices[b]+vertices[c])/3;
      if(x>=630&&x<1157){
        const y=(vertices[a+1]+vertices[b+1]+vertices[c+1])/3;
        if(old){
          if((lake&&(x-1050.63)**2+(y-1390.19)**2<18)||(groups.has('harmony')&&(x-1112.4)**2+(y-776)**2<140)||(groups.has('mall')&&(x-646)**2+(y-1009)**2<40))continue;
        }else if(x>984&&y>1356&&y<1535){
          if(batch.page>=0&&inside(x,y,lake.shoreline))continue;
          if(batch.page<0){
            const z=(vertices[a+2]+vertices[b+2]+vertices[c+2])/3;
            if(bridges.some(q=>(x-q[0])**2+(y-q[1])**2+(z-q[2])**2<4.84))continue;
          }
        }
      }
      index[k++]=index[i];index[k++]=index[i+1];index[k++]=index[i+2];
    }
    return index.subarray(0,k);
  }
  function drawGeometry(horizon=false){
    for(const b of groups.values()){
      if(b.id==='region'&&!horizon)continue;
      gl.bindVertexArray(b.vao);gl.drawArrays(gl.TRIANGLES,0,b.vertices);
    }
  }
  function draw(matrix,cam,nature,lit){
    if(!groups.size)return;
    gl.useProgram(p);if(nature)nature.setEnv(p,cam);
    gl.uniform1i(gl.getUniformLocation(p,'shadowMap'),2);
    gl.uniformMatrix4fv(vp,false,matrix);gl.uniform1i(lighting,lit);
    gl.disable(gl.STENCIL_TEST);drawGeometry(cam.persp);gl.enable(gl.STENCIL_TEST);
  }
  return {replace,draw,drawGeometry,region,ids:[...groups.keys()].sort(),has:id=>groups.has(id)};
}
