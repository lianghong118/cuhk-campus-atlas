// Render the two georeferenced LandsD individualised library models in the atlas projection.
function createLibraryExterior(invalidate) {
  const surface=document.createElement('canvas');
  let gl, program, parts=[], bounds, started=false, ready=false;
  let lastProjection=null;
  const corners=[];
  function shader(type,source){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  async function prepare(){
    gl=surface.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
    if(!gl)return;
    program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`
      attribute vec3 position; attribute vec2 uv;
      uniform vec4 rowX,rowY,rowZ; varying vec2 texCoord;
      void main(){vec4 p=vec4(position,1.);gl_Position=vec4(dot(rowX,p),dot(rowY,p),dot(rowZ,p),1.);texCoord=uv;}`));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
      precision mediump float; uniform sampler2D photo; varying vec2 texCoord;
      void main(){gl_FragColor=texture2D(photo,texCoord);}`));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    const response=await fetch('university-library.glb?v=individual-20260717');
    if(!response.ok)throw Error('Library mesh unavailable');
    const bytes=await response.arrayBuffer(), header=new DataView(bytes), jsonSize=header.getUint32(12,true);
    const model=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,jsonSize)));
    const bin=28+jsonSize;
    function view(i){
      const v=model.bufferViews[i];return new Uint8Array(bytes,bin+(v.byteOffset||0),v.byteLength);
    }
    function buffer(target,index){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,view(model.accessors[index].bufferView),gl.STATIC_DRAW);return b;
    }
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    const result=[];
    for(const p of model.meshes[0].primitives){
      const positions=model.accessors[p.attributes.POSITION];
      for(let j=0;j<3;j++){min[j]=Math.min(min[j],positions.min[j]);max[j]=Math.max(max[j],positions.max[j]);}
      const mat=model.materials[p.material].pbrMetallicRoughness;
      const image=model.images[model.textures[mat.baseColorTexture.index].source];
      const url=URL.createObjectURL(new Blob([view(image.bufferView)],{type:image.mimeType}));
      const bitmap=new Image();
      const texture=gl.createTexture();
      try {
        bitmap.src=url;await bitmap.decode();
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,bitmap);
      } finally {URL.revokeObjectURL(url);}
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
      result.push({texture,position:buffer(gl.ARRAY_BUFFER,p.attributes.POSITION),uv:buffer(gl.ARRAY_BUFFER,p.attributes.TEXCOORD_0),
        indices:buffer(gl.ELEMENT_ARRAY_BUFFER,p.indices),count:model.accessors[p.indices].count});
    }
    parts=result;
    for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]])corners.push([x,y,z]);
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
    bounds={x:gl.getUniformLocation(program,'rowX'),y:gl.getUniformLocation(program,'rowY'),z:gl.getUniformLocation(program,'rowZ'),
      pos:gl.getAttribLocation(program,'position'),uv:gl.getAttribLocation(program,'uv')};
    ready=true;invalidate();
  }
  surface.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;invalidate();});
  surface.addEventListener('webglcontextrestored',()=>{started=false;lastProjection=null;corners.length=0;invalidate();});
  return {
    available(){
      if(!started){started=true;prepare().catch(e=>console.warn('Library exterior:',e));}
      return ready;
    },
    draw(ctx,project,depth,building){
      const [x,y]=building.point, z=building.figureShapes[0].z;
      const screen=([east,up,south])=>project([x+east,y+south,z+up]);
      const box=corners.map(screen), left=Math.floor(Math.min(...box.map(p=>p[0])))-1,top=Math.floor(Math.min(...box.map(p=>p[1])))-1;
      const w=Math.ceil(Math.max(...box.map(p=>p[0])))-left+1,h=Math.ceil(Math.max(...box.map(p=>p[1])))-top+1;
      if(left>width||top>height||left+w<0||top+h<0)return;
      const ratio=Math.min(devicePixelRatio||1,2,1600/Math.max(w,h));
      const pw=Math.max(1,Math.round(w*ratio)),ph=Math.max(1,Math.round(h*ratio));
      const origin=screen([0,0,0]),axes=[[1,0,0],[0,1,0],[0,0,1]];
      const projected=axes.map(screen);
      const rowX=[...projected.map(p=>2*(p[0]-origin[0])/w),2*(origin[0]-left)/w-1];
      const rowY=[...projected.map(p=>-2*(p[1]-origin[1])/h),1-2*(origin[1]-top)/h];
      const rowZ=[...axes.map(([a,b,c])=>-(depth(x+a,y+c,z+b)-depth(x,y,z))/160),0];
      const key=[pw,ph,...rowX,...rowY,...rowZ];
      if(lastProjection&&key.every((n,i)=>Math.abs(n-lastProjection[i])<1e-8)){
        ctx.drawImage(surface,left,top,w,h);return;
      }
      lastProjection=key;
      if(surface.width!==pw)surface.width=pw;
      if(surface.height!==ph)surface.height=ph;
      gl.viewport(0,0,pw,ph);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(bounds.x,rowX);
      gl.uniform4fv(bounds.y,rowY);
      gl.uniform4fv(bounds.z,rowZ);
      for(const part of parts){
        gl.bindTexture(gl.TEXTURE_2D,part.texture);
        for(const [location,buffer,size] of [[bounds.pos,part.position,3],[bounds.uv,part.uv,2]]){
          gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,part.indices);
        gl.drawElements(gl.TRIANGLES,part.count,gl.UNSIGNED_SHORT,0);
      }
      ctx.drawImage(surface,left,top,w,h);
    }
  };
}
