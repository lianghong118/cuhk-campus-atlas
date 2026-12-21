'use strict';
// Raw Blender geometry in Atlas coordinates. Zones change transport order only.
// Current campus, walking, and the six original cameras share these buffers.
function createAtlas3DLayer({canvas,status,onReady,groundRef,foundation,intent}){
  const orthoVertex=`#version 300 es
layout(location=0) in vec3 position;
uniform mat3 axes;uniform vec3 target,scale;
void main(){gl_Position=vec4((axes*(position-target))*scale,1.);}`;
  const vertex=`#version 300 es
layout(location=0) in vec3 position;layout(location=1) in vec2 uv;layout(location=2) in vec3 normal;
uniform mat4 viewProj;out vec2 vuv;out vec3 world,N;
uniform highp int finish;
flat out vec4 coating;
void main(){gl_Position=viewProj*vec4(position,1.);world=position;vuv=uv;N=normal;
 if(finish>=2){
   // These meshes have no UV layer. The two spare floats carry sRGB24
   // and roughness. All vertex positions keep the original Float32 values.
   uint c=uint(uv.x);
   coating=vec4(pow(vec3(c>>16,(c>>8)&255u,c&255u)/255.,vec3(2.2)),uv.y);
 }}`;
  const fragment=`#version 300 es
precision highp float;
in vec2 vuv;in vec3 world,N;
uniform sampler2D tex,foothills,shoreline,coast;uniform vec3 pigment;
uniform bool regional,detailReady,coastReady;
uniform bool textured,terrain,water,building;uniform highp int finish;
flat in vec4 coating;
uniform vec3 surfaceMap;
uniform float roughness,roofCut;uniform vec4 loadedUV;
out vec4 outColor;
${NATURE_GLSL}
${typeof PAVING_GLSL==='string'?PAVING_GLSL:'vec3 pave(vec3 c,vec3 w,vec3 n){return c;}'}
float groundGrain(vec2 p){
 float k=.55*noise2(p);p=mat2(.8,.6,-.6,.8)*p*2.08;k+=.26*noise2(p);
 p=mat2(.8,.6,-.6,.8)*p*2.02;return k+.126*noise2(p)+.064*noise2(p*2.07);
}
void main(){
 if(world.z>roofCut)discard;
 vec3 V=toEye(world),n=normalize(N+vec3(0.,0.,.00001));
 // A kerb can share normals with an adjoining vertical wall. At grazing
 // angles keep the exposed surface facing up, using its actual triangle.
 vec3 face=cross(dFdx(world),dFdy(world));
 if(finish>=2&&dot(N,N)<.01&&dot(face,face)>1.e-15)n=normalize(face);
 if(terrain&&dot(face,face)>1.e-13){
    face=normalize(face);
    if(face.z<0.)face=-face;
    if(face.z>.78&&(n.z<.72||dot(n,V)<0.))n=face;
 }
 if(dot(n,V)<0.&&(!terrain||abs(n.z)<.65))n=-n;
 float dist=length(world-eye);
 vec2 q=vec2(world.x,-world.y);
 float sh=regional?1.:sunShadow(world,n);
 vec3 lit;
 vec2 uv=(world.xy-vec2(-458.374,-303.472))/vec2(2823.487,2811.943);
 vec2 border=min(uv,1.-uv);
 bool fringe=regional&&border.x>0.&&uv.y> -840./2560.&&uv.y<1.;
 bool seabed=water;
 if(fringe){
   vec2 banks=texture(shoreline,vec2((uv.y*2560.+840.)/3400.,.5)).rg;
   bool harbour=uv.x>=banks.x&&uv.x<banks.y;
   if(!water&&harbour)discard;
   if(water&&!harbour&&detailReady&&(uv.y>0.||coastReady))seabed=false;
 }
 if(seabed){
   vec2 d=q*vec2(.006,.024);
   float gust=groundGrain(d+time*.039);
   float surf=mix(.83,1.13,groundGrain(d*14.+time*.24));
   vec3 incident=reflect(-V,n);
   float fr=(.058+.895*pow(1.-clamp(dot(n,V),0.,1.),3.75))*(.62+.14*gust);
   vec3 reflected=maritimeSky(incident)*surf*.76*(.76+.42*gust);
   lit=mix(pigment*(.28+.29*sh)*surf,reflected,fr+.018);
   lit+=vec3(6.7,5.2,3.86)*pow(max(0.,dot(incident,sunDir)),656.)*sh;
   if(regional&&!persp){
     lit=mix(lit,vec3(.102,.272,.342)*surf,.54);
   }
   if(!morning)lit*=ambCol;
 }else{
   vec3 al=finish>=2?coating.rgb:pigment;
   if(finish>=2&&surfaceMap.x>0.&&dist<130.){
     vec3 a=abs(n);
     vec2 st=a.z>max(a.x,a.y)?q:(a.x>a.y?vec2(-world.y,world.z):world.xz);
     vec3 colour=pow(texture(tex,st/surfaceMap.x).rgb,vec3(2.2));
     al*=mix(vec3(1.),clamp(colour/surfaceMap.y,vec3(.17),vec3(3.2)),
             surfaceMap.z*(1.-smoothstep(64.,130.,dist)));
   }
   if(finish>0&&dist<190.){
     float fade=(1.-smoothstep(40.,190.,dist));
     vec2 p=q+vec2(.24,.76)*world.z;
     float grain=noise2(p*16.)-.5;
     al*=1.+fade*(grain*.19+(noise2(p*1.75)-.5)*.092);
   }
   if(textured){
     vec2 localUV=vuv;
     if(terrain&&loadedUV.z>0.){
       // Samples next to an absent cell must not blend with uninitialised
       // texels. The original UV is used everywhere once streaming ends.
       vec2 guard=min(.02*vec2(1.),max(1.3*fwidth(vuv),vec2(.00024)));
       localUV=clamp(vuv,loadedUV.xy+guard,loadedUV.zw-guard);
     }
     vec4 sampleColor=texture(tex,localUV);
     if(sampleColor.a<.39)discard;
     vec3 rgb=sampleColor.rgb;
     if(terrain)rgb=pave(rgb,world,n);
     al=pow(max(rgb,vec3(.0)),vec3(2.2));
     al=building?pow(al,vec3(1.11))*.93+.013:al*.85;
   }
   if(regional){
     // Extend the survey used to colour Campus DTM into the regional
     // terrain. Its registration is in metres, independent of the camera.
     float local=detailReady?smoothstep(.001,.113,min(border.x,border.y)):0.;
     float grain=groundGrain(q*.056)+.33*noise2(q*.31);
     vec3 evergreen=vec3(.09,.146,.074)*(.64+.59*grain);
     if(!textured)al=evergreen;
     else al=mix(al,evergreen,.24+.36*smoothstep(35.,200.,world.z));
     if(water&&coastReady){
       vec2 farUV=(world.xy-vec2(-7517.089,-9298.233))/vec2(18070.312,17994.787);
       al=pow(texture(coast,farUV).rgb,vec3(2.2))*.85;
     }
     if(detailReady){
       vec3 survey=texture(foothills,uv).rgb;
       vec3 dye=pow(survey,vec3(2.2))*.85;
       al=mix(al,dye,local);
     }
     // The baked imagery already contains shadows. Keep north-facing
     // slopes legible and avoid the hard perimeter of the campus shadow map.
     float cover=smoothstep(.03,.23,al.g);
     al=max(al,evergreen*(.32+.15*cover));
     al*=1.+(grain-.65)*.35;
   }
   if(dist<95.){
     vec2 grain=q+vec2(.48,.71)*world.z;
     float g=groundGrain(grain*4.3)+.31*noise2(grain*97.);
     al*=1.+(1.-smoothstep(18.,95.,dist))*(g-.66)*(building?.16:.27);
   }
   if(terrain&&dist<240.){
     float grass=groundGrain(q*4.7)+.52*groundGrain(q*1.1);
     al*=1.+(grass-.751)*.66*mix(.18,1.,smoothstep(.0,.04,al.g-al.r));
   }
   vec3 ambient=mix(vec3(.185,.156,.124),vec3(.49,.61,.818),clamp(.5+.5*n.z,0.,1.));
   vec3 warm=vec3(2.47,1.863,1.286);
   if(!morning){ambient*=ambCol*1.35;warm*=sunCol*1.5;}
   float nl=max(dot(n,sunDir),0.),hm=max(dot(n,normalize(sunDir+V)),0.);
   vec3 spec=warm*sh*pow(hm,clamp(14./max(finish>=2?coating.a:roughness,.01),4.,900.))*(building?.026:.006);
   spec+=pow(1.-clamp(dot(n,V),0.,1.),4.)*vec3(.043,.052,.066)*clamp(n.z+.31,0.,1.);
   if(regional){
     ambient=mix(ambient,vec3(.62,.75,.88)*(morning?vec3(1.):ambCol),.70);
     nl=.22+.54*nl;
   }
   lit=al*(ambient+warm*nl*sh)+spec;
   if(finish==3||finish==12){
     vec3 env=reflect(-V,n);
     float fresnel=.14+.65*pow(1.-clamp(dot(V,n),0.,1.),4.);
     vec3 reflected=mix(vec3(.05,.092,.062),maritimeSky(env),smoothstep(-.25,.26,env.z));
     lit=mix(lit*.74,reflected*(morning?vec3(1.):ambCol),fresnel);
   }
 }
 vec3 color=applyFog(filmGrade(lit),world);
 if(regional&&!persp){
   float air=.065+.52*smoothstep(900.,6800.,length(world.xy-vec2(815.,1010.)));
   color=mix(color,filmGrade(vec3(.52,.71,.88)*(morning?vec3(1.):ambCol)),air);
 }
 if(roofCut<1000.)color=mix(color,vec3(1.,.77,.36),.64*smoothstep(roofCut-1.35,roofCut,world.z));
 outColor=vec4(color,finish==12?.24:1.);
}`;
  let gl=null,regionReady=false,detail=null,engine=null,loading=null,error='',frame=null,pending=false;
  let blender=null,nature=null,forest=null,paving=null,pendingEnv=null,fly=null,clock0=performance.now();
  let depthProgram=null,depthTarget=null,depthMap=null,depthFrame=null,paintCount=0,groundGrid=null;
  const depthFragment=`#version 300 es
precision highp float;out vec4 outColor;
void main(){float d=gl_FragCoord.z*16777215.;outColor=vec4(floor(d/65536.)/255.,mod(floor(d/256.),256.)/255.,mod(d,256.)/255.,1.);}`;
  const heightFragment=`#version 300 es
precision highp float;in vec3 world;out vec4 c;
void main(){float d=clamp((world.z+50.)/600.,0.,1.)*16777215.;c=vec4(floor(d/65536.)/255.,mod(floor(d/256.),256.)/255.,mod(d,256.)/255.,1.);}`;
  const report=info=>status?.(info);
  function shader(type,src){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;
  }
  function program(v,f){
    const p=gl.createProgram();
    for(const [type,str] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
      const s=shader(type,str);gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;
  }
  const uniforms=(p,keys)=>Object.fromEntries(keys.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]));
  let stage='idle',core=null,revision=0,resume=null,paused=null;
  async function visibleAgain(){while(paused)await paused}
  let hasFocus=false,index=null,corridor=null,wake,zoneOrder=[],rankedAt=-Infinity,previousYear,rankTimer=0,pose;
  const installed=new Set(),zones=new Set(),linked=new Map(),records=new Set(),shared=new Set();
  let surface=null,flightRequest=null,flightMap=null,clearance=false,focusCell=null;
  const noPath=[];
  function requestFlight(which){
    flightRequest=which;rankedAt=-Infinity;
    if(which!==null&&stage!=='campus'&&!flightMap){
      // Only a flight requests this collision grid. Mesh and material files
      // are identical in map, walk and flight modes.
      flightMap=atlasBytes('stream/surface/flight-76aab7e44f0d.bin.gz',null,'high')
        .then(filmInflate).then(bytes=>{applyClearance(bytes);return bytes})
        .catch(e=>{canvas.dataset.clearance='deferred';console.warn('Flight grid',e)});
    }
    schedule();
  }
  function applyClearance(bytes){
    if(!core||!nature||!bytes||clearance||stage==='campus')return;
    const id=Array.from(new Uint8Array(bytes,0,32),x=>x.toString(16).padStart(2,'0')).join('');
    if(id!==core.sourceSHA256)throw Error('Clearance source');
    nature.primeSurface(new Uint16Array(bytes,32));
    clearance=true;canvas.dataset.clearance='grid';schedule();
  }
  function flightReady(){
    if(error||!core||!nature)return false;
    if(stage==='campus')return true;
    if(!clearance||!foundation.loaded||!installed.size||!zones.size)return false;
    return surface?zones.has(focusCell):zones.has(zoneOrder[0]);
  }
  function walkReady(x,y){
    if(error||!core)return false;
    const floorReady=surface?surface.cells.every(c=>zones.has(c.key)||filmDistance(c.bounds,[x,y])>86):
      filmZones(core,x,y,86).every(i=>zones.has(i));
    return stage==='campus'||(floorReady&&
      core.batches.every((b,id)=>!b.building||installed.has(id)||filmBatchDistance(b,[x,y],86)>86));
  }
  function periodModels(period){
    const version=period.key??period.year;
    if(wake&&(period.current||previousYear!==version)){const go=wake;wake=null;go()}
    if(previousYear===version)return;
    previousYear=version;rankedAt=-Infinity;
    const now=performance.now(),arriving=[];
    for(const m of index?.models||[]){
      m.left=!!period.leftIds&&m.owners.some(id=>period.leftIds.has(id));
      m.right=period.current||m.owners.some(id=>period.ids.has(id));
      const show=m.left||m.right;
      // Reveal the source faces from their shared base. Never move the
      // building, scale storeys or manufacture historical materials.
      if(period.leftIds||m.show!==show)m.start=0;
      if(show&&!period.reduce&&m.show===false&&!period.route)arriving.push(m);
      m.show=show;
    }
    arriving.forEach((m,i)=>{m.start=now+i*Math.min(220,530/arriving.length)});
    canvas.dataset.epoch=period.year;
    if(period.leftIds)canvas.dataset.compare=['left','right'].map(k=>index?.models.filter(m=>m[k]).length||0).join('/');
    else delete canvas.dataset.compare;
    canvas.dataset.models=String(index?.models.filter(m=>m.show).length||0);
  }
  function prioritize(cam,m,scale,period){
    const user=intent(),now=performance.now(),flight=flightRequest!==null;
    const route=flight?noPath:user.route,focus=flight?null:user.focus;
    // Also handle a final drag/zoom event inside the throttle interval.
    const key=[...m,scale,cam.persp,focus?.[0],focus?.[1],period.next!=null].join(',');
    if(corridor?.route===route&&rankedAt!==-Infinity){
      if(key===pose)return;
      if(hasFocus===!!focus&&now-rankedAt<175){
        if(!rankTimer)rankTimer=setTimeout(()=>{rankTimer=0;schedule()},180-(now-rankedAt));
        return;
      }
    }
    hasFocus=!!focus;pose=key;
    cam.waiting=!!focus&&!cam.persp||flight&&!cam.persp;
    rankedAt=now;
    if(corridor?.route!==route)corridor=filmCorridor(core,route);
    let point=focus||(cam.persp?cam.eye:frame.pivot);
    if(flight){
      const preset=core.cameras[flightRequest];
      if(!cam.persp)point=preset?.target||frame.pivot;
      else{
        // Predict the ground in front of the lens, not just its nadir.
        const [x,y,z]=cam.eye,h=foundation.height(x,y)??0;
        const t=Math.max(25,Math.min(540,(z-h)/Math.max(.24,-cam.fwd[2])));
        point=[x+t*cam.fwd[0],y+t*cam.fwd[1]];
      }
    }
    const radius=flight?150:cam.persp||focus?86:Math.min(175,frame.width/frame.scale*.18);
    zoneOrder=[...new Set([...filmZones(core,point[0],point[1]),...filmZones(core,point[0],point[1],86),...corridor.zones,0,4,1,2,3])];
    if(surface){
      let nearest=Infinity;
      for(const c of surface.cells){
        const d=filmDistance(c.bounds,point),eye=cam.persp?filmDistance(c.bounds,cam.eye):Infinity;
        if(d<nearest){nearest=d;focusCell=c.key}
        if(c.route!==route){
          c.route=route;c.road=Infinity;
          for(const p of corridor.points)c.road=Math.min(c.road,filmDistance(c.bounds,p));
        }
        c.rank=d<(focus?87:100)?d:eye<86?100+eye:c.road<65?300+c.road+Math.min(600,d*.2):
          filmInFrame(m,c.bounds)?1000+d:5000+d;
      }
    }
    for(const b of core.batches){
      b.inView=filmInFrame(m,b.bounds);
      if(!b.building){b.rank=period.current?4000:Infinity;continue}
      b.next=period.next&&b.inView&&linked.get(b)?.owners.some(id=>period.next.has(id));
      if(!period.current&&!linked.get(b)?.show){b.rank=Infinity;continue}
      const d=filmBatchDistance(b,point),road=corridor.distances.get(b);
      // Prioritise a façade filling the foreground even while the camera
      // is looking across the valley at a much more distant target.
      const eye=flight&&cam.persp&&b.inView?filmDistance(b.bounds,cam.eye):Infinity;
      const front=eye<210?eye*.6:Infinity;
      b.rank=front<Infinity?Math.min(front,d):d<=radius&&(b.inView||focus||flight)?d:road<58?300+road+Math.min(d*.2,480):
        b.inView?1000+Math.min(d,1900):5000+d;
    }
    focusPoint=point;
    canvas.dataset.focus=point.slice(0,2).map(Math.round).join(',');
    engine.textures.select(core.batches,cam,scale,period.current);
  }
  function drawSolids(m,p,monuments=false){
    gl.useProgram(p);gl.uniformMatrix4fv(gl.getUniformLocation(p,'viewProj'),false,m);
    for(const b of engine.batches){
      if(b.family===3||replaced(b)||!filmInFrame(m,b.bounds))continue;
      gl.bindVertexArray(b.vao);solid(b);
    }
    if(monuments)blender?.drawGeometry();
  }
  let elevate,focusPoint;
  const enhancements=new Set(),finishes=new Map();
  // Repeat length (metres), diffuse midpoint and strength from the
  // modelling material groups. The original survey UVs never use these.
  const coatingSettings=[[0,1,0],[0,1,0],[0,1,0],[0,1,0],
    [3.16,.204,.30],[4.12,.243,.28],[2.85,.21,.18],[2.18,.23,.65],
    [3.13,.14,.89],[2.81,.105,.91],[1.9,.213,.16],[1.5,.077,.75]];
  async function coat(file){
    const bytes=await atlasBytes('stream/'+file,null,'low');
    const image=await createImageBitmap(new Blob([bytes]),{colorSpaceConversion:'none',imageOrientation:'flipY'});
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(gl.TEXTURE_2D);image.close();
    finishes.set(file,tex);canvas.dataset.coatings=String(finishes.size);schedule();
  }
  // Keep the original geometry for history and for failed downloads.
  // Exchange the old bowl as a unit only when its replacement is resident.
  function replaced(b){
    return b.oldArena&&enhancements.has('na');
  }
  function solid(b){
    gl.drawElements(gl.TRIANGLES,b.indices,gl.UNSIGNED_INT,0);
  }
  function install(parts,next){
    for(const {rows,pages,cell} of parts){
      if(pages)engine.textures.patch(pages);
      for(const {batch,xyz,raw,id} of rows){
        if(batch.building){
          if(installed.has(id))continue;
          installed.add(id);
        }
        if(batch.family===0)elevate?.(xyz,batch.terrain);
        if(batch.terrain)atlasDetail.grade(xyz);
        const oldArena=batch===core.batches[id]&&id>=541&&id<=551;
        const vao=gl.createVertexArray();gl.bindVertexArray(vao);
        const v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,xyz,gl.STATIC_DRAW);
        for(const [loc,n,off] of [[0,3,0],[1,2,12],[2,3,20]]){
          gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,32,off);
        }
        const tiles=batch.family===3&&!batch.water?filmRegionRanges(xyz,raw):null;
        const i=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,tiles?.ordered||raw,gl.STATIC_DRAW);
        engine.batches.push({...batch,id,oldArena,model:linked.get(batch),indices:raw.length,vao,ranges:tiles?.ranges,
          bounds:cell?.bounds||batch.bounds,uv:cell?.uv,buffers:cell?[v,i]:null,
          library:id===98&&raw.length===8298&&linked.get(batch)?.model==='B391603112401063A0'?{xyz,raw}:null});
        if(batch.family===0&&groundRef)collectGround(xyz,raw);
      }
    }
    engine.batches.sort((a,b)=>a.family-b.family);
    if(next==='enhancement'){
      depthMap=null;nature.markShadowDirty();completeInfo();schedule();return;
    }
    if(engine.batches.length&&!reserving)engine.textures.cellReady();
    if(next==='region')regionReady=true;
    else{
      const first=stage==='index';
      stage=next;depthMap=null;
      if(next==='campus'||next==='ground'){
        finishGround();revision++;
        if(next==='campus'){
          nature.readSurface(m=>drawSolids(m,engine.height));canvas.dataset.clearance='native';
        }else if(!surface||zones.size===1||zones.size%7===0)nature.markShadowDirty();
      }else if(intent().focus)revision++;
      canvas.dataset.stage=stage;
      canvas.dataset.buildings=String(installed.size);
      if(first||next!=='models'||intent().focus)onReady?.();
    }
    completeInfo();schedule();
  }
  function completeInfo(){
    const ids=blender?.ids?.slice()||[];
    if(engine.batches.some(b=>b.family===3))ids.push('region');
    canvas.dataset.blender=ids.sort().join(',');
    canvas.dataset.trees=String(nature.treeCount);
    canvas.dataset.triangles=String(engine.batches.reduce((s,b)=>s+(b.accent?0:b.indices/3),0));
  }
  let reserving=false,siteLayer;
  const archived=new Set();
  function historicSites(period){
    const year=Math.max(period.leftYear||0,period.year);
    for(const [id,from] of [['mall',1970],['harmony',2003]]){
      if(year<from||archived.has(id)||blender.has?.(id))continue;
      archived.add(id);
      siteLayer().then(layer=>layer.request(id)).then(()=>{
        completeInfo();schedule();
      }).catch(e=>{canvas.dataset.landmarks='failed';console.warn('Historical site',id,e)});
    }
  }
  async function init(){
    let startRest;
    const background=new Promise(resolve=>{startRest=resolve});
    gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,stencil:true});
    if(!gl)throw Object.assign(Error('no-webgl2'),{code:'no-webgl2'});
    if(typeof DecompressionStream==='undefined')throw Error('gzip unavailable');
    const manifest=async name=>JSON.parse(new TextDecoder().decode(await atlasBytes('stream/'+name,null,'high')));
    // An overview and a close walk have different request costs. Both grids
    // carry every original face and terrain texel. Load one grid per scene.
    const walkGrid=()=>manifest('surface/walk.json?v=1').catch(()=>null);
    const hint=document.querySelector('link[rel="preload"][href*="surface/walk.json"]');
    const walking=hint?walkGrid():null;
    const levels=manifest('mips/index.json?v=747b944f').catch(()=>null);
    const scene=Promise.all([manifest('film.json?v=2'),manifest('priority/index.json?v=4').catch(()=>null),
      manifest('surface/index.json?v=1').catch(()=>null)]);
    const grades=atlasDetail.elevations().catch(e=>{console.warn('21B terrain',e);return null});
    const prog=program(vertex,fragment);
    depthProgram=program(orthoVertex,depthFragment);
    const shadow=program(vertex,`#version 300 es
precision highp float;out vec4 o;void main(){o=vec4(1.);}`);
    const textures=createFilmTextures(gl,canvas,schedule,(n,total,missing)=>{
      const text=n+'/'+total+(missing?' · '+missing+' !':'');
      if(canvas.dataset.materialState!==text){
        canvas.dataset.materialState=text;report({key:'hd',text});
      }
    });
    engine={prog,shadow,height:program(vertex,heightFragment),du:uniforms(depthProgram,'axes target scale'),
      u:uniforms(prog,'viewProj finish surfaceMap textured tex pigment terrain water building roughness roofCut loadedUV regional foothills shoreline detailReady coast coastReady'),batches:[],textures};
    gl.useProgram(prog);gl.uniform1i(engine.u.tex,0);gl.uniform1i(engine.u.foothills,3);gl.uniform1i(gl.getUniformLocation(prog,'shadowMap'),2);
    engine.shoreline=gl.createTexture();
    gl.uniform1i(engine.u.shoreline,6);gl.uniform1i(engine.u.coast,7);
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,engine.shoreline);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,atlasHarbour.length/2,1,0,gl.RG,gl.FLOAT,atlasHarbour);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);gl.disable(gl.STENCIL_TEST);gl.clearColor(0,0,0,0);
    nature=createAtlasNature(gl);if(pendingEnv)nature.environment(pendingEnv);
    const optional=(name,e)=>{
      if(name.startsWith('detail')||name==='crowns'||name==='coatingError')canvas.dataset.closeup='failed';
      canvas.dataset[name]='failed';console.warn(name,e);return null;
    };
    [core,index,surface]=await scene;
    if(core.sourceSHA256==='9a5b7f1cb605748b558d28650fc97bfdc2d8d76ad8bc6b6400b5e499e6dcac30'){
      // A missing optional elevation patch must not stall the original map.
      let timer;
      elevate=await Promise.race([grades,new Promise(resolve=>{timer=setTimeout(resolve,9000)})]);
      clearTimeout(timer);
    }
    canvas.dataset.grade=elevate?'21B':'original';
    if(!elevate)canvas.dataset.closeup='failed';
    // Index six remains the unconstrained flight with no preset pose.
    atlasDetail.views.forEach((v,i)=>{core.cameras[7+i]=v});
    // Start the first colour pass alongside geometry and before the regular
    // material queue. The source URL is the fallback if the index is absent.
    const mipIndex=await levels;
    if(flightMap)flightMap.then(applyClearance).catch(e=>optional('clearance',e));
    if(surface?.source!==core.sourceSHA256||surface.texels!==core.texels||!index||index.source!==core.sourceSHA256)surface=null;
    canvas.dataset.surface=surface?'cells':'zones';
    if(core.version!==2||core.stride!==32||core.parts.length!==6)throw Error('Source mesh manifest');
    if(index?.source!==core.sourceSHA256){index=null;canvas.dataset.archive='failed'}
    if(index){
      textures.group(index,core);
      for(const [i,boxes] of Object.entries(index.footprints||{}))core.batches[i].footprints=boxes;
      for(const model of index.models){
        for(const id of model.ids)linked.set(core.batches[id],model);
        for(const id of model.owners){
          records.add(id);
          if(model.owners.length>1)shared.add(id);
        }
      }
    }
    textures.prepare(core,mipIndex);
    const region={cameras:core.cameras};
    Object.defineProperty(region,'trees',{get:()=>forest?.trees||[]});
    blender={region,ids:[],draw(){},drawGeometry(){}};
    let modelLayer;
    siteLayer=()=>modelLayer??=createBlenderLayer(gl,shader,null,region,true).then(b=>blender=b);
    stage='index';
    // A cold link may arrive before layout or before the history script.
    while(!frame||paused){
      if(paused)await visibleAgain();
      else await new Promise(resolve=>{wake=resolve});
    }
    // A direct link may set its rehearsal position after the manifests arrive.
    let warmOverview=false;
    const anchor=surface&&frame.period.current&&intent().focus;
    if(anchor){
      const fine=await (walking||walkGrid());
      if(fine?.source===core.sourceSHA256&&fine.texels===core.texels){
        // After a visit in overview mode, prefer its warm cells to new traffic.
        warmOverview=await filmCachedGround(surface.cells,anchor);
        if(!warmOverview&&filmSmallerGrid(surface,fine,anchor)){
          surface=fine;
          rankedAt=-Infinity; // rerank the replacement cells, even if the pose is unchanged
        }
      }
    }
    if(surface)canvas.dataset.surfaceCells=String(surface.cells.length);
    const sources=surface?[...surface.cells,core.parts[5]]:core.parts;
    const received=sources.map(()=>0);
    const total=sources.reduce((n,b)=>n+b.size,0);let last=-1;
    function progress(i,bytes){
      received[i]=bytes;const percent=Math.min(99,Math.floor(received.reduce((a,b)=>a+b)/total*100));
      if(last!==percent){last=percent;report({key:'loading',percent})}
    }
    async function part(i,priority='low'){
      if(paused)await visibleAgain();
      const [rows,pages]=await Promise.all([campusBlock(core.parts[i],core,b=>progress(surface?sources.length-1:i,b),priority),i<5?filmGroundPages(core.tiles[i],priority):null]);
      return {rows,pages};
    }
    while(!frame||paused){
      if(paused)await visibleAgain();
      else await new Promise(resolve=>{wake=resolve});
    }
    paint();
    // A cold walk needs *all* intersecting ground and building cells. Keep
    // the first request window free of unrelated roads, trees and imagery.
    const origin=surface&&frame.period.current&&intent().focus;
    const rank=c=>Math.min(...c.ids.map(i=>core.batches[i].rank));
    const queue=filmWalkQueue(index?.grid||[],rank,!warmOverview&&origin);
    const urgent=new Set(origin?[...queue.filter(c=>rank(c)<=86),...surface.cells.filter(c=>c.rank<=86)]:[]);
    reserving=urgent.size>0;
    const reserved=cell=>reserving&&urgent.has(cell);
    let release,timer;
    const opened=new Promise(resolve=>{release=resolve});
    function resumeRest(){
      clearTimeout(timer);reserving=false;release();
      if(engine.batches.length)textures.cellReady();
    }
    function done(cell){
      if(reserving&&urgent.delete(cell)&&!urgent.size)resumeRest();
    }
    if(!reserving)resumeRest();
    else timer=setTimeout(resumeRest,6500);
    // On a walk, once the first geometry arrives, leave bandwidth for its
    // full-resolution facades. Bound read-ahead to one adjacent cell per
    // queue until the camera moves, the focus is ready, or the timer expires.
    // Fly-in and overview: keep streaming the entire ground and building
    // mesh. Let focus images finish before transferring distant sites, the
    // survey and valley. A camera switch always releases the background.
    const initialFlight=flightRequest,foreground=surface&&frame.period.current;
    let deferFar=!!foreground,advanceBuilding=true,advanceGround=true;
    if(foreground)textures.reserveFocus(true);
    const nearby=foreground?opened.then(async()=>{
      const until=performance.now()+(origin?15000:initialFlight!==null?24000:14000);
      while(performance.now()<until&&!paused&&frame?.period.current&&flightRequest===initialFlight&&!error){
        const p=intent().focus;
        if(origin?(!p||Math.hypot(origin[0]-p[0],origin[1]-p[1])>35):p)break;
        const [ready,total]=(canvas.dataset.focusMaterials||'').split('/').map(Number);
        if(canvas.dataset.textures==='partial'||(total>0&&ready===total&&(!origin||walkReady(...p))))break;
        await new Promise(r=>setTimeout(r,150));
      }
      deferFar=false;
      textures.reserveFocus(false);
    }):opened;
    const order=(a,b)=>Number(reserved(b))-Number(reserved(a));
    const buildingOrder=(a,b)=>order(a,b)||rank(a)-rank(b)||a.size-b.size;
    // Once streaming today's ground, drain all its building packs even if
    // the user scrolls back in time. Historical rendering still filters them.
    let completeCampus=false;
    async function worker(lead=false){
      while(queue.length){
        if(paused)await visibleAgain();
        if(!queue.length)break;
        queue.sort(buildingOrder);
        if(reserving&&!reserved(queue[0])){await opened;continue}
        if(deferFar&&!reserving&&rank(queue[0])>(origin?86:999)){
          if(!lead||!advanceBuilding){await nearby;continue}
          advanceBuilding=!origin;
        }
        const cell=queue.shift();
        if(cell.ids.every(i=>installed.has(i))){done(cell);continue}
        if(rank(cell)===Infinity&&!completeCampus){
          queue.unshift(cell);return;
        }
        let rows;
        try{rows=await campusBlock(cell,core,null,rank(cell)<1000?'high':rank(cell)<3000?'auto':'low')}
        catch(e){
          // Current mode also fetches the original zones. In historical
          // mode a failed acceleration pack must not leave a silent hole.
          if(surface||frame&&!frame.period.current){
            const source=await Promise.all(cell.zones.map(i=>campusBlock(core.parts[i],core)));
            rows=source.flat().filter(row=>cell.ids.includes(row.id));
          }else{optional('cell',e);continue}
        }
        if(paused)await visibleAgain();
        if(cell.ids.some(i=>!installed.has(i)))install([{rows}],'models');
        done(cell);
      }
    }
    const loadCells=()=>Promise.all([worker(true),worker(),worker()]);
    let workers=loadCells();
    // Old dates require neither today's roads nor the photomosaic/forest.
    // Wake the workers on a new year without starting a second GL scene.
    while(!frame?.period.current){
      await workers;
      if(frame?.period.current)break;
      if(queue.some(c=>c.ids.some(i=>core.batches[i].rank<Infinity))){workers=loadCells();continue}
      if(stage==='index'){stage='models';onReady?.()}
      await new Promise(resolve=>{wake=resolve});
      workers=loadCells();
    }
    completeCampus=true;
    const additions=opened.then(async()=>{
      const queue=Object.entries(atlasDetail.parts).filter(([key])=>elevate||key==='na');
      while(queue.length){
        if(paused)await visibleAgain();
        const target=fly?.pos||core.cameras[flightRequest]?.target||intent().focus||focusPoint;
        const rank=([key,m])=>{
          if(!target)return key==='na'?0:500;
          if(key==='lane')return filmDistance([[542,676],[641,779]],target)<75||
            filmDistance([[925,1260],[1146,1401]],target)<75?45:350;
          const bounds=m.bounds||m.batches[0].bounds;
          const d=filmDistance(bounds,target);
          const along=corridor?.points.some(p=>filmDistance(bounds,p)<40);
          return (along?Math.min(d,85):d)+(key.endsWith('green')?60:0);
        };
        queue.sort((a,b)=>rank(a)-rank(b));
        const priority=rank(queue[0])<65?'high':'low';
        if(priority==='low'&&deferFar){await nearby;continue}
        const [key,meta]=queue.shift();
        try{
          const rows=await campusBlock(meta,meta,null,priority);
          if(rows.reduce((n,r)=>n+r.raw.length,0)!==meta.triangles*3)throw Error('Incomplete site');
          install([{rows}],'enhancement');
          enhancements.add(key);canvas.dataset.enhancements=[...enhancements].join(',');
          await new Promise(requestAnimationFrame);
        }catch(e){optional('detail'+key,e)}
      }
    });
    const materials=nearby.then(async()=>{
      if(!elevate)return;
      const pending=new Set(Object.values(atlasDetail.closeup.maps));
      while(pending.size){
        if(paused)await visibleAgain();
        const eye=fly?.pos||focusPoint;
        const score=file=>Math.min(Infinity,...engine.batches.filter(b=>b.finish&&atlasDetail.closeup.maps[b.finish]===file)
          .map(b=>eye?filmDistance(b.bounds,eye):0));
        const file=[...pending].sort((a,b)=>score(a)-score(b))[0];
        pending.delete(file);
        try{await coat(file)}catch(e){optional('coatingError',e)}
      }
    });
    const backdrop=opened.then(()=>createFilmForest(gl,shader,()=>{completeInfo();schedule()},background,!!elevate)).then(value=>{
      forest=value;nature.useForest(forest);
      forest.complete=forest.complete.catch(e=>optional('forest',e));
      canvas.dataset.forest='ready';return forest;
    }).catch(e=>optional('forest',e));
    const crowns=Promise.all([nearby,backdrop]).then(async([,trees])=>{
      if(!trees||!elevate)return;
      await trees.closeup();
      canvas.dataset.crowns=String(trees.stats.closeSites);
      nature.markShadowDirty();schedule();
    }).catch(e=>optional('crowns',e));
    const roads=typeof createPaving==='function'?opened.then(()=>createPaving(gl,prog,schedule,background)).then(p=>{
      paving=p;canvas.dataset.paving='ready';
      p.ready=p.ready?.catch(e=>optional('paving',e));schedule();return p;
    }).catch(e=>optional('paving',e)):null;
    function startLandmarks(){
      return siteLayer().then(async b=>{
        // Materialise the actual landmark under the chosen camera first.
        const point=intent().focus||core.cameras[flightRequest]?.target;
        if(point){
          for(const id of b.nearWalk(point)){
            b.request(id).then(()=>{nature.markShadowDirty();completeInfo();schedule()})
              .catch(e=>optional(id,e));
          }
        }
        await nearby;
        await b.all();
        blender=b;if(b.ids.length!==3)canvas.dataset.landmarks='failed';
        nature.markShadowDirty();completeInfo();schedule();return b;
      }).catch(e=>optional('landmarks',e));
    }
    let landmarks,regionJob;
    const regionData=()=>regionJob??=part(5).catch(e=>optional('region',e));
    const decoder=surface?surfaceDecoder(core):null;
    const queueGround=surface?.cells.slice(),pendingZones=new Set([0,1,2,3,4]);
    let retryOriginal=false;
    async function groundWorker(lead=false){
      while(true){
        if(paused)await visibleAgain();
        if(retryOriginal)return;
        let key,area;
        if(surface){
          if(!queueGround.length)return;
          queueGround.sort((a,b)=>order(a,b)||a.rank-b.rank||a.size-b.size);
          if(reserving&&!reserved(queueGround[0])){await opened;continue}
          if(deferFar&&!reserving&&queueGround[0].rank>(origin?86:999)){
            if(!lead||!advanceGround){await nearby;continue}
            advanceGround=!origin;
          }
          const cell=queueGround.shift();key=cell.key;
          const i=surface.cells.indexOf(cell);
          try{
            area=await decoder.load(cell,n=>progress(i,n),cell.rank<200?'high':cell.rank<1000?'auto':'low');
            area.cell=cell;
          }catch(e){
            console.warn('Reloading original terrain',e);retryOriginal=true;resumeRest();return;
          }
        }else{
          if(!pendingZones.size)return;
          key=zoneOrder.find(z=>pendingZones.has(z));
          pendingZones.delete(key);
          area=await part(key,key===zoneOrder[0]?'high':corridor.zones.has(key)?'auto':'low');
        }
        if(paused)await visibleAgain();
        zones.add(key);canvas.dataset.zones=[...zones].join(',');
        install([area],'ground');
        done(area.cell);
        if(zones.size===1)nearby.then(()=>{
          startRest();loadSurvey().catch(e=>optional('survey',e));
          if(flightRequest!==null)landmarks??=startLandmarks();
        });
        if(surface&&zones.size===(origin||flightRequest!==null?1:5))opened.then(()=>{landmarks??=startLandmarks()});
        if(surface&&zones.size===8)nearby.then(regionData);
        // Allow input and a frame between cached VAO uploads.
        if(surface)await new Promise(requestAnimationFrame);
      }
    }
    const jobs=[groundWorker(true)];
    if(surface)jobs.push(groundWorker(),groundWorker(),groundWorker());
    await workers;
    if(queue.length)await loadCells();
    await Promise.all([...jobs,groundWorker(),backdrop,roads]);
    decoder?.close();
    if(retryOriginal){
      // Keep the partial map available until replacement zones are complete.
      const full=await Promise.all([0,1,2,3,4].map(i=>part(i)));
      for(const b of engine.batches)if(b.buffers){
        gl.deleteVertexArray(b.vao);for(const buffer of b.buffers)gl.deleteBuffer(buffer);
      }
      engine.batches=engine.batches.filter(b=>!b.buffers);
      zones.clear();for(let i=0;i<5;i++)zones.add(i);
      surface=null;canvas.dataset.surface='recovered';canvas.dataset.zones=[...zones].join(',');
      install(full,'ground');
      startRest();
      if(!detail)loadSurvey().catch(e=>optional('survey',e));
    }
    landmarks??=startLandmarks();
    paving?.checkRoots(forest?.trees);
    install([],'campus');
    const surrounding=await regionData();
    if(surrounding)install([surrounding],'region');
    await Promise.all([landmarks,forest?.complete,paving?.ready,additions,crowns,materials]);
    if(!canvas.dataset.closeup)canvas.dataset.closeup='ready';
    paving?.checkRoots(forest?.trees);
    nature.markShadowDirty();completeInfo();report({key:'ready'});schedule();
  }
  async function loadSurvey(){
    const bytes=await atlasBytes('blender/foothills.jpg?v=9a5b7f1c',null,'low');
    const photo=await createImageBitmap(new Blob([bytes]),{colorSpaceConversion:'none'});
    try{
      if(photo.width!==2560||photo.height!==2560)throw Error('Survey dimensions');
      const tex=gl.createTexture();
      gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,photo);
      for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      detail=tex;canvas.dataset.survey='ready';schedule();
    }finally{gl.activeTexture(gl.TEXTURE0);photo.close()}
  }
  // 模型地面高程網格（4 m）：每格取最接近 DTM 的地面三角形高程，避免把橋下路線抬到橋面。
  const cell=4;let groundBest=null,groundCols=0,groundRows=0;
  function collectGround(floats,index){
    if(!groundBest){groundCols=Math.ceil(2000/cell);groundRows=Math.ceil(2200/cell);groundBest=new Float32Array(groundCols*groundRows).fill(NaN);
      groundGrid={delta:new Float32Array(groundBest.length),cols:groundCols,rows:groundRows};
    }
    for(let t=0;t<index.length;t+=3){
      const a=index[t]*8,b=index[t+1]*8,c=index[t+2]*8;
      const ax=floats[a],ay=floats[a+1],az=floats[a+2],bx=floats[b],by=floats[b+1],bz=floats[b+2],cx=floats[c],cy=floats[c+1],cz=floats[c+2];
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<1e-6)continue;
      const i0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)/cell-.5)),i1=Math.min(groundCols-1,Math.floor(Math.max(ax,bx,cx)/cell-.5));
      const j0=Math.max(0,Math.ceil(Math.min(ay,by,cy)/cell-.5)),j1=Math.min(groundRows-1,Math.floor(Math.max(ay,by,cy)/cell-.5));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=(i+.5)*cell,y=(j+.5)*cell;
        const l1=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det,l2=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det,l3=1-l1-l2;
        if(l1<-1e-5||l2<-1e-5||l3<-1e-5)continue;
        const z=l1*az+l2*bz+l3*cz,k=j*groundCols+i,old=groundBest[k],ref=groundRef(x,y);
        if(Number.isNaN(old)||Math.abs(z-ref)<Math.abs(old-ref)){
          groundBest[k]=z;groundGrid.delta[k]=z-ref;
        }
      }
    }
  }
  function finishGround(){if(stage==='campus')groundBest=null}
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
    for(const b of engine.batches){if(b.family===3||replaced(b))continue;gl.bindVertexArray(b.vao);solid(b)}
    blender?.drawGeometry();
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
    if(paused){paused=null;resume();resume=null;rankedAt=-Infinity;engine?.textures.suspend(false)}
    if(!loading)loading=init().catch(e=>{error=e.code||'failed';revision++;canvas.hidden=true;report({key:error});onReady?.();console.warn('實景立面未能載入',e)});
    return loading;
  }
  function schedule(){
    // The free-flight loop already paints once per animation frame.
    if(pending||fly&&!fly.walk)return;
    pending=true;requestAnimationFrame(()=>{pending=false;if(!fly||fly.walk)paint()});
  }
  // frame: {width,height,scale,angle,tilt,pivot:[x,y,zMpd],centerY}，與主地圖 project() 同一投影。
  function render(next){if(fly&&!next){if(fly.walk)setFly(fly);return;}frame=next;canvas.hidden=!next||!displayable();if(next)paint()}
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
  function mat4Ortho(a,target,S){
    const m=new Float32Array(16);
    for(let r=0;r<3;r++){for(let c=0;c<3;c++)m[c*4+r]=S[r]*a[r][c];m[12+r]=-S[r]*(a[r][0]*target[0]+a[r][1]*target[1]+a[r][2]*target[2])}
    m[15]=1;return m;
  }
  function paint(){
    if(error||!engine||!frame||paused||stage==='idle')return;
    paintCount++;
    const f=frame,dpr=devicePixelRatio||1,w=f.width,h=f.height;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    const {a,target}=cameraFor(f),u=engine.u,time=(performance.now()-clock0)/1000;
    let viewProj,cam,skyInv,skyEye;
    if(fly&&nature){
      const cp=Math.cos(fly.pitch),fwd=[Math.cos(fly.yaw)*cp,Math.sin(fly.yaw)*cp,Math.sin(fly.pitch)];
      // Preserve the matching frame on desktop. Limit vertical distortion
      // on portrait phones. Walking and pre-existing cameras keep their lens.
      let fov=fly.fov||1.05;
      if(!fly.walk&&flightRequest>=11&&w/h<16/9){
        fov=Math.min(1.46,2*Math.atan(Math.tan(fov/2)*16/9/Math.max(w/h,1.22)));
      }
      viewProj=nature.perspective(fov,w/h,.28,48000,fly.pos,fwd);skyInv=nature.invert(viewProj);skyEye=fly.pos;
      cam={persp:true,local:!!fly.walk&&!fly.exterior&&stage!=='campus',walk:!!fly.walk,excludeTrees:fly.excludeTrees,roadTrees:fly.walk&&paving?.roadTrees,eye:fly.pos,fwd,time,treeCenter:fly.pos,treeRadius:150};
    }else{
      viewProj=mat4Ortho(a,target,[2*f.scale/w,-2*f.scale/h,-1/24000]);
      const fwd=a[2].map(v=>-v),span=w/f.scale;
      cam={persp:false,eye:target.map((v,i)=>v-fwd[i]*3000),fwd,time,treeCenter:target,treeRadius:span<1100?span*.55:0};
    }

    const period=frame.period||intent().period,history=!period.current;
    periodModels(period);
    prioritize(cam,viewProj,f.scale*dpr,period);
    if(stage==='index')return;
    engine.textures.flush();
    gl.viewport(0,0,canvas.width,canvas.height);gl.disable(gl.STENCIL_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(!history&&zones.size)nature.updateShadow(m=>drawSolids(m,engine.shadow,true),cam);
    gl.viewport(0,0,canvas.width,canvas.height);
    if(cam.persp)nature.drawSky(skyInv,skyEye,cam);
    // For an orthographic map every ray points down. A sky dome behind
    // an unloaded landscape made the whole campus appear to float.
    if(!regionReady&&!history&&(zones.size||cam.persp)){
      gl.disable(gl.STENCIL_TEST);
      foundation.paint(gl,viewProj,true,detail);
    }
    const surround=history?'relief':regionReady?'native':foundation.loaded?'grid':'pending';
    if(canvas.dataset.surround!==surround)canvas.dataset.surround=surround;
    nature.setEnv(engine.prog,cam);
    if(history)gl.uniform1i(gl.getUniformLocation(engine.prog,'shadowOn'),false);
    gl.disable(gl.STENCIL_TEST);
    gl.uniformMatrix4fv(u.viewProj,false,viewProj);
    for(const b of engine.batches)b.inView=filmInFrame(viewProj,b.bounds);

    const coast=engine.textures.get({file:'stream/coast.png'});
    gl.uniform1i(u.coastReady,!!coast);
    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,coast||engine.textures.get({terrain:true}));
    gl.uniform1i(u.detailReady,!!detail);
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,engine.shoreline);
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,detail||engine.textures.get({terrain:true}));
    if(!history)paving?.bind();
    gl.activeTexture(gl.TEXTURE0);
    let growing=0,shown=0,pendingColour=0;
    const visibleSites=new Set(),glass=[];
    const now=performance.now();
    for(const b of engine.batches){
      const model=b.model;
      if(!b.inView||history&&!model?.show||!history&&replaced(b))continue;
      if(b.finish){
        // Detailed geometry only contributes to today's layer.
        if(history)continue;
        visibleSites.add(b.accent);
        if(b.finish===12){glass.push(b);continue}
      }
      gl.uniform1i(u.finish,b.finish||(b.accent?1:0));
      const tex=engine.textures.get(b);
      if(b.building&&b.file&&!tex){pendingColour++;continue}
      let cut=1e6;
      if(model?.start&&!period.route){
        const t=Math.max(0,(now-model.start)/840);
        if(t<1){
          cut=model.z[0]+(model.z[1]-model.z[0])*t*t*(3-2*t);
          growing++;
        }else model.start=0;
      }
      if(model)shown++;
      gl.uniform1f(u.roofCut,cut);
      if(b.terrain)gl.uniform4fv(u.loadedUV,stage!=='campus'&&b.uv||[0,0,0,0]);
      gl.uniform1i(u.textured,!!tex);gl.uniform1i(u.terrain,!!b.terrain);
      gl.uniform1i(u.regional,b.family===3);gl.uniform1i(u.water,!!b.water);gl.uniform1i(u.building,b.building);
      gl.uniform3fv(u.pigment,b.base);gl.uniform1f(u.roughness,b.roughness);
      const material=b.finish&&finishes.get(atlasDetail.closeup.maps[b.finish]);
      if(b.finish)gl.uniform3fv(u.surfaceMap,coatingSettings[material?b.finish:0]);
      gl.bindTexture(gl.TEXTURE_2D,material||tex||engine.textures.get({terrain:true}));
      const early=history&&model?.model==='B395283134501063A1'&&atlasN3Early.ranges[b.id];
      const mainLibrary=history&&(b.library||b.section);
      const changed=mainLibrary?2012:1994;
      if((early||mainLibrary)&&(period.year<changed||period.leftYear<changed)){
        const drawVersion=(year,offset,width)=>{
          if(!width)return;
          if(period.leftIds){
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(offset,0,width,canvas.height);
          }else gl.disable(gl.SCISSOR_TEST);
          gl.bindVertexArray(b.vao);
          gl.uniform1i(u.textured,!!tex);
          if(year>=changed){
            gl.drawElements(gl.TRIANGLES,b.indices,gl.UNSIGNED_INT,0);
            return;
          }
          if(mainLibrary){drawEarlyUniversityLibrary(gl,b,u);return}
          for(const [start,end] of early)gl.drawElements(gl.TRIANGLES,(end-start)*3,gl.UNSIGNED_INT,start*12);
          if(b.id===304){
            engine.roof??=earlyLibraryRoof(gl);
            gl.bindVertexArray(engine.roof);
            gl.uniform1i(u.textured,false);
            gl.uniform3fv(u.pigment,[.86,.813,.844]);
            gl.vertexAttrib3f(2,0,0,1);
            gl.drawArrays(gl.TRIANGLES,0,atlasN3Early.cap.length/3);
            gl.uniform3fv(u.pigment,b.base);
          }
        };
        const edge=period.leftIds?Math.round(canvas.width*period.split):0;
        if(model.left)drawVersion(period.leftYear,0,edge);
        if(model.right)drawVersion(period.year,edge,canvas.width-edge);
        continue;
      }
      if(period.leftIds){
        // Draw shared buildings once. The two years never use separate cameras.
        if(model.left===model.right)gl.disable(gl.SCISSOR_TEST);
        else{
          const edge=Math.round(canvas.width*period.split);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(model.left?0:edge,0,model.left?edge:canvas.width-edge,canvas.height);
        }
      }
      gl.bindVertexArray(b.vao);
      if(b.ranges){
        for(const r of b.ranges)if(filmInFrame(viewProj,r.bounds))
          gl.drawElements(gl.TRIANGLES,r.count,gl.UNSIGNED_INT,r.offset);
      }else if(history)gl.drawElements(gl.TRIANGLES,model.only||b.indices,gl.UNSIGNED_INT,0);
      else solid(b);
    }
    if(period.leftIds)gl.disable(gl.SCISSOR_TEST);
    canvas.dataset.pendingColour=String(pendingColour);canvas.dataset.growing=String(growing);canvas.dataset.shown=String(shown);
    if(growing)schedule();
    if(history){
      const phase=(year,ids)=>!ids.has('b84')?'absent':year<1994?'early':'extended';
      canvas.dataset.n3=(period.leftIds?phase(period.leftYear,period.leftIds)+'|':'')+phase(period.year,period.ids);
      historicSites(period);
      canvas.dataset.datedSites=blender.draw(viewProj,cam,nature,false,period)||'';
    }else{delete canvas.dataset.datedSites;delete canvas.dataset.n3}
    if(!history&&zones.size){
      blender?.draw(viewProj,cam,nature,true);
      nature.drawTrees(viewProj,cam);
    }
    gl.useProgram(engine.prog);
    if(glass.length){
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,engine.textures.get({terrain:true}));
      gl.uniform1i(u.finish,12);gl.uniform3fv(u.surfaceMap,coatingSettings[0]);
      gl.uniform1f(u.roofCut,1e6);
      for(const loc of [u.textured,u.terrain,u.building,u.regional,u.water])gl.uniform1i(loc,0);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for(const b of glass){gl.bindVertexArray(b.vao);solid(b)}
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
    canvas.dataset.sites=[...visibleSites].join(',');
    canvas.dataset.nearTrees=String(forest?.stats.close||0);
    canvas.dataset.ready='true';
  }
  function setEnvironment(next){pendingEnv=next;if(nature){nature.environment(next);schedule()}}
  function setFly(next){
    fly=next;
    if(fly){
      canvas.hidden=false;
      if(fly.walk)frame={period:intent().period,width:canvas.parentElement.clientWidth,height:canvas.parentElement.clientHeight,
        pivot:fly.pos,scale:1,angle:0,tilt:0,centerY:0};
    }else if(!displayable())canvas.hidden=true;
    schedule();
  }
  function release(){
    if(loading&&!paused)paused=new Promise(resolve=>{resume=resolve});
    engine?.textures.suspend(true);
  }
  function displayable(){return !error&&stage!=='idle'&&stage!=='index'}
  return {ensure,render,release,requestFlight,flightReady,get displayable(){return displayable()},
    get terrainLoaded(){return zones.size>0},linked:id=>records.has(id),shared:id=>shared.has(id),hidden,groundDelta,setEnvironment,setFly,paintNow(){paint()},
    get blender(){return blender},get nature(){return nature},get forest(){return forest},
    walkPatch(x,y){nature.walkPatch(x,y,m=>drawSolids(m,engine.height))},
    walkReady,get revision(){return revision},get stage(){return stage},
    get ready(){return !error&&stage==='campus'},get error(){return error}};
}
