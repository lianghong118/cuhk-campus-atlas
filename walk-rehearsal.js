'use strict';
// A local plan and an elevated follow camera share the planner's sampled path.
// No GPS, inferred indoor halls, or claim of access to a particular doorway.
(()=>{
  if(!window.atlasTools)return;
  const {tr}=atlasTools, map=$('map'),panel=$('playback-panel');
  const quick=document.createElement('button');quick.id='quick-walk';map.append(quick);
  const button=document.createElement('button');button.id='rehearse';panel.prepend(button);
  const note=document.createElement('p');note.id='rehearsal-note';panel.after(note);
  const hud=document.createElement('div');hud.id='rehearsal';hud.hidden=true;
  hud.innerHTML=`<canvas id="walk-view" aria-hidden="true"></canvas>
    <div class="walk-top"><div><small id="walk-kind"></small><strong id="walk-cue"></strong><span id="walk-target"></span></div><div class="walk-actions"><button id="walk-layer"></button><button id="walk-exit"></button></div>
    <section class="walk-lens">
      <button id="walk-north" hidden><span>↑</span>N</button>
      <label id="walk-camera">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>
        <select id="walk-angle"></select>
      </label>
      <div class="walk-zoom"><button id="walk-out">−</button><button id="walk-reset">100%</button><button id="walk-in">+</button></div>
    </section></div>
    <div id="walk-shaft" aria-hidden="true" hidden><b></b><i><span></span></i><b></b></div>
    <div id="walk-stops"></div>
    <div class="walk-bottom"><div class="walk-readout"><span id="walk-done"></span><label class="lift-auto"><input type="checkbox" id="walk-pause-lift" checked><span id="walk-pause-label"></span></label><span id="walk-left"></span></div>
    <input type="range" id="walk-progress" min="0" max="10000" value="0">
    <div class="walk-controls"><button id="walk-toggle"></button><button id="walk-back">−10 m</button><button id="walk-forward">+10 m</button>
    <select id="walk-speed"><option>1×</option><option>3×</option><option selected>6×</option><option>12×</option></select><button id="walk-next"></button></div></div>`;
  map.append(hud);
  const layer=$('walk-view'),g=layer.getContext('2d'),bar=$('walk-progress');
  let run=null,raf=0;
  const angles=$('walk-angle'),zoomSteps=[.65,.8,1,1.25,1.5,1.75,2,2.25,2.5];
  const minZoom=zoomSteps[0],maxZoom=zoomSteps.at(-1);
  const presets={follow:0,above:0,left:Math.PI/3,right:-Math.PI/3,manual:0};
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const north=$('walk-north');
  function resetPlan(){
    if(!run)return;
    run.planAngle=0;run.dirty=true;
  }
  north.onclick=resetPlan;
  function zoomTo(value){
    if(!run||!Number.isFinite(value))return;
    run.zoom=clamp(value,minZoom,maxZoom);
    write('walk-reset',Math.round(run.zoom*100)+'%');
    $('walk-in').disabled=run.zoom>=maxZoom;
    $('walk-out').disabled=run.zoom<=minZoom;
    // Batch trackpad and pinch events into the next animation frame, even on pause.
    run.dirty=true;
  }
  function perspectiveChange(){
    if(!run)return;
    // The clearance profile belongs to one viewing direction.
    run.angle=angles.value;run.profile?.clear();run.cam.distance=null;
    if(run.angle!=='manual')run.orbit=null;
    run.dirty=true;
  }
  angles.onchange=perspectiveChange;
  $('walk-in').onclick=()=>zoomTo(zoomSteps.find(z=>z>run.zoom+.005)??maxZoom);
  $('walk-out').onclick=()=>zoomTo(zoomSteps.findLast(z=>z<run.zoom-.005)??minZoom);
  $('walk-reset').onclick=()=>zoomTo(1);
  function overMap(target){return target===hud||target===layer}
  hud.addEventListener('wheel',e=>{
    if(!run||!overMap(e.target)||!e.deltaY)return;
    e.preventDefault();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?layer.clientHeight:1);
    zoomTo(run.zoom*Math.exp(clamp(-pixels*(e.ctrlKey ? .009 : .002),-.32,.32)));
  },{passive:false});
  // Pointer capture also keeps a drag alive over the controls. Rebase it
  // when a second finger arrives or lifts so the view never jumps on pinch.
  const contacts=new Map();
  let gesture=null;
  function span(){
    const [a,b]=contacts.values();
    return Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
  }
  function beginGesture(){
    const [a]=contacts.values();
    layer.classList.toggle('grabbing',!!a);
    if(!run||!a){gesture=null;return}
    if(contacts.size>1){gesture={span:span(),zoom:run.zoom};return}
    gesture={x:a.clientX,y:a.clientY,plan:!run.perspective,angle:run.planAngle,
      yaw:run.orbit?.yaw??run.cam.yaw,tilt:run.orbit?.tilt??(run.exterior?-run.cam.pitch:Math.atan2(flightHeight,run.cam.boom||0))};
  }
  layer.onpointerdown=e=>{
    if(!run||e.button!==0)return;
    layer.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId,e);beginGesture();
  };
  layer.onpointermove=e=>{
    if(!run||!gesture||!contacts.has(e.pointerId))return;
    contacts.set(e.pointerId,e);
    if(contacts.size>1){zoomTo(gesture.zoom*span()/gesture.span);return}
    if(gesture.plan===run.perspective){beginGesture();return}
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!gesture.moved&&Math.hypot(dx,dy)<3)return;
    gesture.moved=true;
    if(gesture.plan){
      run.planAngle=gesture.angle+dx*.008;run.dirty=true;
    }else{
      run.orbit={yaw:gesture.yaw-dx*.008,tilt:clamp(gesture.tilt+dy*.006,.58,Math.PI/2)};
      angles.value='manual';perspectiveChange();
    }
  };
  function liftContact(e){if(contacts.delete(e.pointerId))beginGesture()}
  layer.onpointerup=layer.onpointercancel=layer.onlostpointercapture=liftContact;
  layer.ondblclick=()=>{
    if(!run)return;
    if(!run.perspective){resetPlan();return}
    angles.value='follow';perspectiveChange();
  };
  const title=p=>walkOwners.get(p.code)?buildingName(walkOwners.get(p.code)):p.name||p.code||t(p.kind==='level'?'樓層轉換中':'升降機');
  const floors=p=>p.from&&p.to?p.from+' → '+p.to:tr('樓層待核','楼层待核','Floors unconfirmed');
  const write=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
  function localize(){
    if(run)stop();
    write('rehearse',tr('沿途試走','沿途试走','Rehearse'));
    quick.textContent='▶ '+button.textContent;
    note.textContent=tr('拖動旋轉，雙指或滾輪縮放。3D 雙擊恢復跟隨。到升降機時按目標樓層繼續。',
      '拖动旋转，双指或滚轮缩放。3D 双击恢复跟随。到电梯时按目标楼层继续。',
      'Drag to rotate, pinch or scroll to zoom. Double-click to follow in 3D. At lifts, tap your floor.');
    north.title=tr('恢復正北','恢复正北','Reset north');north.setAttribute('aria-label',north.title);
    const names=[tr('空中跟隨','空中跟随','Follow'),tr('正上方','正上方','Top down'),tr('左側','左侧','Left side'),tr('右側','右侧','Right side'),tr('自由視角','自由视角','Free orbit')];
    angles.replaceChildren(...Object.keys(presets).map((k,i)=>new Option(names[i],k)));
    angles.lastElementChild.disabled=true;
    for(const [el,label] of [[angles,tr('切換視角','切换视角','Camera angle')],[$('walk-in'),tr('放大','放大','Zoom in')],[$('walk-out'),tr('縮小','缩小','Zoom out')],[$('walk-reset'),tr('還原縮放','还原缩放','Reset zoom')]]){
      el.title=label;el.setAttribute('aria-label',label);
    }
    write('walk-pause-label',tr('升降機前暫停','电梯口暂停','Pause at lifts'));
    write('walk-exit',tr('退出試走','退出试走','Exit'));
    write('walk-next',tr('下一站','下一站','Next'));
    bar.setAttribute('aria-label',tr('試走進度','试走进度','Walk progress'));
    $('walk-speed').setAttribute('aria-label',tr('試走速度','试走速度','Speed'));

  }
  function stop(){
    if(!run)return;
    cancelAnimationFrame(raf);if(run.perspective)facadeLayer.setFly(null);
    contacts.clear();beginGesture();run=null;hud.hidden=true;map.classList.remove('rehearsing');
    syncPlaybackControls();atlasTools.sync();redraw();
  }
  function makeStops(){
    const box=$('walk-stops');box.replaceChildren();
    $('walk-pause-lift').parentElement.hidden=!run.stops.length;
    run.stops.forEach((s,i)=>{
      const b=document.createElement('button');
      b.textContent=(i+1)+'  '+(s.transfer.code||title(s.transfer))+' · '+floors(s.transfer);
      b.setAttribute('aria-label',(i+1)+' '+title(s.transfer)+' '+floors(s.transfer));
      b.title=title(s.transfer)+' · '+floors(s.transfer);b.onclick=()=>seek(s.start+.01,true);box.append(b);
    });
  }
  function start(resume){
    if(window.campusFly?.active)campusFly.close();
    leaveExterior();resetRoutePlayback();
    const points=playbackPath();let samples;
    // Use the same bridge reference as the 3D overlay, even when starting in 2D.
    const before=facadeFrame;
    try{facadeFrame={};samples=playbackSteps(points)}finally{facadeFrame=before}
    if(!samples.length)return;
    let total=0,length=0;
    for(const s of samples){
      s.start=total;s.distance=length;s.metres=Math.hypot(s.a[0]-s.b[0],s.a[1]-s.b[1]);
      if(!s.transfer)length+=s.metres;
      total+=s.transfer?Math.max(14,8+s.length/verticalExaggeration/1.8):Math.max(.08,s.metres/(s.kind==='stairs'?.75:1.32));
      s.end=total;
    }
    // One stable camera axis per continuous deck, including curved crossings.
    // Do not extrapolate it through unverified joins or into a lift.
    let span=null;
    for(const s of samples){
      if(s.kind!=='bridge'||s.uncertain||s.transfer){span=null;continue}
      if(!span)span={start:s.distance,a:s.a};
      span.b=s.b;span.end=s.distance+s.metres;s.span=span;
    }
    const stops=samples.filter(s=>s.transfer);
    const boundaries=samples.filter(s=>s.transfer||s.uncertain);
    run={samples,stops,boundaries,length,total,at:0,last:performance.now(),playing:true,cam:{fov:1.02,walk:true},perspective:false};
    // A short bridge can end before its surroundings arrive at 6×. Start
    // paused on the deck, even on a cold link, with the plan available now.
    if(!resume&&!flatMap&&picks[0]?.crossing&&picks[0].crossing.pair===picks[1]?.crossing?.pair){
      run.at=Math.min(total*.08,.35);run.playing=false;
    }
    run.orbit=resume?.orbit??null;run.planAngle=resume?.planAngle??0;run.stride=0;
    run.angle=angles.value=resume?.angle||'follow';
    zoomTo(resume?.zoom??1);
    if(resume&&Number.isFinite(resume.at)){
      run.at=Math.min(total,resume.at);run.playing=resume.playing;
    }else if(Number.isInteger(resume?.stopIndex)&&stops[resume.stopIndex]){
      run.at=stops[resume.stopIndex].start+.01;run.playing=false;
    }
    hud.hidden=false;map.classList.add('rehearsing');map.classList.remove('show-settings');
    $('settings-open').setAttribute('aria-expanded',false);
    $('play-route').disabled=true;button.disabled=true;
    makeStops();atlasTools.sync();
    write('walk-layer',flatMap?'3D':'2D');
    $('walk-layer').title=flatMap?tr('切至立體地圖','切至立体地图','Switch to 3D'):tr('切至平面圖','切至平面图','Use plan');
    map.scrollIntoView({block:'nearest'});paint();raf=requestAnimationFrame(tick);
  }
  function seek(t,pause=false){
    if(!run)return;
    if(Math.abs(t-run.at)>.01)run.cam.distance=null;
    run.at=clamp(t,0,run.total);run.last=performance.now();
    if(pause||run.at>=run.total)run.playing=false;
    paint();
  }
  function walkDistance(d){
    const s=run.samples.find(s=>s.distance+s.metres>d&&!s.transfer);
    return s?s.start+clamp((d-s.distance)/s.metres,0,1)*(s.end-s.start):run.total;
  }
  function tick(now){
    if(!run)return;
    const dt=Math.min(.35,Math.max(0,(now-run.last)/1000));
    if(document.hidden){run.last=now;raf=requestAnimationFrame(tick);return}
    if(run.playing){
      const until=Math.min(run.total,run.at+dt*parseInt($('walk-speed').value,10));
      // Test the traversed interval. Even 12× playback on a slow device
      // cannot skip a landing. Resuming from the stop must not stop twice.
      const stopAt=$('walk-pause-lift').checked&&run.stops.find(s=>s.start>run.at&&s.start<=until);
      run.at=stopAt?stopAt.start:until;
      if(!motion.matches)run.stride+=Math.min(.095,dt)*7.8;
      if(stopAt)run.playing=false;
      if(run.at===run.total)run.playing=false;
      paint();
    }else if(run.dirty||run.step?.span&&run.perspective&&run.cam.treeCount!==(facadeLayer.forest?.trees?.length||0)||run.baseReady!==atlasGround.loaded||facadeLayer.revision!==run.revision||facadeLayer.error!==run.error||
             layer.clientWidth!==run.width||layer.clientHeight!==run.height)paint();
    if(run){run.last=now;raf=requestAnimationFrame(tick)}
  }
  const at=(s,f)=>[...s.a.slice(0,3).map((v,i)=>v+(s.b[i]-v)*f),s.a[3]===true||s.b[3]===true];
  function sample(d){
    const list=run.samples;
    const s=list.find(s=>s.metres>.001&&s.distance+s.metres>=d);
    return s?at(s,clamp((d-s.distance)/s.metres,0,1)):list.at(-1).b;
  }
  // An unobstructed outdoor point uses the rendered surface. Never snap to a roof.
  function floorAt(point){
    const [x,y,z]=point,gnd=ground(x,y)/verticalExaggeration;
    const model=gnd+facadeLayer.groundDelta(x,y),raw=(z-.7)/verticalExaggeration;
    const deck=!point[3]&&Math.abs(raw-gnd)<3?model:raw;
    const surface=facadeLayer.nature.walkAt(x,y);
    if(surface==null||surface<=-49||surface>deck+1.1||surface<deck-2.8)return null;
    return surface;
  }
  // The Blender canopy positions are illustrative. For a rehearsal only, leave a
  // clear viewing corridor around this path. Avoid popping in and out as we move.
  function blockedTrees(){
    const excluded=new Set(),trees=facadeLayer.forest?.trees||[];
    trees.forEach(([x,y,z,h,w],i)=>{
      const canopy=clamp(w*.56,2,5.8);
      for(const {a,b,metres,span} of run.samples){
        const radius=span?canopy+3.5:canopy;
        if(Math.abs(x-a[0])>radius+metres||Math.abs(y-a[1])>radius+metres)continue;
        const dx=b[0]-a[0],dy=b[1]-a[1];
        const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(metres*metres||1),0,1);
        if((x-a[0]-dx*t)**2+(y-a[1]-dy*t)**2<radius*radius){excluded.add(i);break}
      }
    });
    return excluded;
  }
  // All distances are in map metres. Keep the original point and floor for
  // guidance, and use a longer direction baseline only for the camera.
  const flightHeight=14;
  function heading(d,lo,hi,fallback){
    if(run.orbit)return run.orbit.yaw;
    if(run.angle==='above')return -Math.PI/2;
    const back=sample(Math.max(lo,d-7)),front=sample(Math.min(hi,d+11));
    const dx=front[0]-back[0],dy=front[1]-back[1];
    return Math.hypot(dx,dy)>1?Math.atan2(dy,dx)+presets[run.angle]:fallback;
  }
  // Restrict the entire sight line, including the space behind the walker.
  // Retract towards an overhead view instead of flying through a façade.
  function setback(p,z,yaw){
    const dx=Math.cos(yaw),dy=Math.sin(yaw);
    if(run.angle==='above')return 0;
    let limit=run.orbit?flightHeight/Math.tan(run.orbit.tilt):flightHeight*.76;
    for(let k=.5;k<=limit+.5;k+=.5){
      const roof=facadeLayer.nature.walkAt(p[0]-dx*k,p[1]-dy*k,.22);
      if(roof>z+.65)limit=Math.min(limit,Math.max(0,k-.5)*flightHeight/(roof-z+.8));
    }
    return limit;
  }
  // View an actual building from the side of its upper approach. The lift
  // diagram carries vertical progress, never project the route onto a roof.
  function exteriorLift(stop){
    const [x,y]=stop.a,cam=run.cam;
    if(!walkOwners.has(stop.transfer.code)||!facadeLayer.walkReady(x,y))return false;
    facadeLayer.walkPatch(x,y);
    const roof=facadeLayer.nature.walkAt(x,y,5);
    const foot=Math.min(stop.a[2],stop.b[2])/verticalExaggeration;
    if(!Number.isFinite(roof)||!Number.isFinite(foot)||roof<foot-1)return false;
    const high=stop.transfer.down?stop.a:stop.b;
    const approach=sample(clamp(stop.distance+(stop.transfer.down?-16:16),0,run.length));
    const axis=Math.hypot(approach[0]-x,approach[1]-y)>2?Math.atan2(y-approach[1],x-approach[0]):-1.7;
    const yaw=run.orbit?.yaw??(run.angle==='above'?-Math.PI/2:axis+.36+presets[run.angle]);
    const tilt=run.orbit?.tilt??(run.angle==='above'?Math.PI/2:.73);
    const z=foot+.56*(Math.max(roof,high[2]/verticalExaggeration)-foot);
    const narrow=layer.clientWidth<500;
    const distance=clamp((roof-foot)*1.5+52,68,151)*(narrow?1.22:1);
    const boom=distance*Math.cos(tilt),cx=x-boom*Math.cos(yaw),cy=y-boom*Math.sin(yaw);
    const top=facadeLayer.nature.walkAt(cx,cy,2)??-Infinity;
    const altitude=Math.max(z+distance*Math.sin(tilt),top+8,roof+9);
    cam.pos=[cx,cy,altitude];cam.yaw=yaw;cam.boom=boom;cam.distance=null;
    cam.pitch=-Math.min(1.5706,Math.atan2(altitude-z,boom));
    cam.fov=2*Math.atan(Math.tan(.51)/run.zoom);
    cam.excludeTrees=null;cam.treeCount=-1;run.exterior=cam.exterior=true;
    if(!run.perspective||run.width!==layer.clientWidth||run.height!==layer.clientHeight)facadeLayer.setFly(cam);
    else facadeLayer.paintNow();
    return true;
  }
  // The top surface over a bridge can be its canopy. Show the whole crossing
  // in context and keep the position on the inset, never on that roof.
  function exteriorBridge(span){
    const {a,b}=span,cam=run.cam,mid=sample((span.start+span.end)/2);
    const [x,y]=mid,z=(mid[2]-.7)/verticalExaggeration;
    if(!Number.isFinite(z)||!facadeLayer.walkReady(x,y))return false;
    facadeLayer.walkPatch(x,y);
    const axis=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const yaw=run.orbit?.yaw??(run.angle==='above'?-Math.PI/2:axis+Math.PI/2+presets[run.angle]);
    const tilt=run.orbit?.tilt??(run.angle==='above'?Math.PI/2:1.02);
    const distance=clamp((span.end-span.start)*1.08+24,48,120)*(layer.clientWidth<500?1.32:1);
    const boom=distance*Math.cos(tilt),dx=boom*Math.cos(yaw),dy=boom*Math.sin(yaw);
    const top=facadeLayer.nature.walkAt(x,y,1)??z;
    const target=clamp(top,z,z+6);
    let altitude=Math.max(target+distance*Math.sin(tilt),top+9);
    for(let t=.25;t<=1;t+=.125){
      const h=facadeLayer.nature.walkAt(x-dx*t,y-dy*t,1);
      if(Number.isFinite(h))altitude=Math.max(altitude,target+Math.min(112,(h+4-target)/t));
    }
    cam.pos=[x-dx,y-dy,altitude];cam.yaw=yaw;cam.boom=boom;cam.distance=null;
    cam.pitch=-Math.min(1.5706,Math.atan2(altitude-target,boom));
    cam.fov=2*Math.atan(Math.tan(.51)/run.zoom);
    const count=facadeLayer.forest?.trees?.length||0;
    if(cam.treeCount!==count){cam.treeCount=count;cam.excludeTrees=blockedTrees()}
    run.exterior=cam.exterior=true;
    if(!run.perspective||run.width!==layer.clientWidth||run.height!==layer.clientHeight)facadeLayer.setFly(cam);
    else facadeLayer.paintNow();
    return true;
  }
  function follow(p,d,bearing){
    run.exterior=run.cam.exterior=false;
    if(!run.profile||run.revision!==facadeLayer.revision)run.profile=new Map();
    run.revision=facadeLayer.revision;run.error=facadeLayer.error;
    const ready=!flatMap&&facadeWanted&&facadeLayer.walkReady(p[0],p[1]);
    if(!ready||!facadeLayer.nature||run.step.uncertain)return false;
    if(run.step.span&&exteriorBridge(run.step.span))return true;
    if(run.at>=run.total)return false;
    const indoor=picks[0]?.port&&picks[0].port.lift===picks[1]?.port?.lift;
    if(run.step.transfer||indoor){
      const lift=run.step.transfer?run.step:run.stops[0];
      return lift?.transfer.kind==='lift'&&exteriorLift(lift)||false;
    }
    facadeLayer.walkPatch(p[0],p[1]);
    const z=floorAt(p);
    if(z==null)return false;
    const cam=run.cam,prev=run.boundaries.findLast(s=>s.end<=run.at);
    const lo=prev?prev.distance+(prev.transfer?0:prev.metres):0;
    const hi=run.boundaries.find(s=>s.start>run.at)?.distance??run.length;
    cam.until=hi;
    let clearStart=lo,clearEnd=hi;
    const delta=run.perspective&&cam.distance!=null?d-cam.distance:Infinity;
    let yaw=heading(d,lo,hi,bearing+presets[run.angle]);
    if(!run.orbit&&delta>=0&&delta<7){
      const turn=yaw-cam.yaw;
      yaw=cam.yaw+clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-.12*delta,.12*delta);
    }
    let boom=setback(p,z,yaw),height=0,weight=0;
    // A fixed half-metre sampling grid makes the motion independent of the
    // playback rate. Each obstruction limits how far out the camera can be
    // in the approach and departure. Cache only the current route.
    for(let i=Math.ceil(2*Math.max(lo,d-18));i<=2*Math.min(hi,d+18);i++){
      const t=i/2;
      if(t<=lo||t>=hi)continue;
      if(!run.profile.has(i)){
        const q=sample(t),level=floorAt(q);
        run.profile.set(i,level==null?null:{level,limit:setback(q,level,heading(t,lo,hi,yaw))});
      }
      const check=run.profile.get(i);
      if(!check){
        if(t<d)clearStart=t;
        else if(t>d)clearEnd=Math.min(clearEnd,t);
        continue;
      }
      const diff=Math.abs(t-d);
      boom=Math.min(boom,check.limit+.6*diff);
      // Smooth paving seams and small changes in gradient on this floor.
      if(diff<6){
        const factor=6-diff;
        height+=check.level*factor;weight+=factor;
      }
    }
    // A brief gap between roofs would flash the 3D view for a few frames.
    if(clearEnd-clearStart<6&&clearEnd-clearStart<hi-lo)return false;
    if(delta>=0&&delta<7)boom=Math.min(boom,cam.boom+.6*delta);
    const base=weight?clamp(height/weight,z-1.5,z+1.5):z;
    cam.distance=d;cam.boom=boom;cam.yaw=yaw;
    const count=facadeLayer.forest?.trees?.length||0;
    if(cam.treeCount!==count){cam.treeCount=count;cam.excludeTrees=blockedTrees()}
    cam.pos=[p[0]-Math.cos(yaw)*boom,p[1]-Math.sin(yaw)*boom,base+flightHeight];
    // Optical zoom keeps the same sight line and obstacle clearance. Scale
    // the framing offset with the lens so the position marker stays in view.
    cam.fov=2*Math.atan(Math.tan(.51)/run.zoom);
    // Leave a small horizontal component for the north-up view matrix.
    const lead=run.angle==='follow'?(layer.clientWidth<500 ? .075 : .15):.035;
    cam.pitch=run.angle==='above'?-Math.PI/2+.0001:-Math.atan2(flightHeight,boom)+lead/run.zoom;
    if(!run.perspective||run.width!==layer.clientWidth||run.height!==layer.clientHeight)facadeLayer.setFly(cam);
    else facadeLayer.paintNow();
    return true;
  }
  function visibleFromCamera(pt,z){
    const [x,y,h]=run.cam.pos;
    const steps=Math.ceil(Math.hypot(pt[0]-x,pt[1]-y)/.65);
    for(let i=1;i<steps;i++){
      const f=i/steps;
      if(facadeLayer.nature.walkAt(x+(pt[0]-x)*f,y+(pt[1]-y)*f)>h+(z-h)*f+.25)return false;
    }
    return true;
  }
  // Project the route into the same perspective as the WebGL camera.
  // Stop at a lift, unverified connection, obstruction or missing surface.
  function trail(w,h,p,d){
    const {yaw,pitch,pos,fov}=run.cam,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const focal=h/(2*Math.tan(fov/2)),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const points=[];
    const span=Math.min(flightHeight*3,run.cam.until-d);
    for(let m=0;m<=span;m+=.8){
      const pt=m===0?p:sample(d+m);
      const z=floorAt(pt);
      if(z==null||m>0&&!visibleFromCamera(pt,z))break;
      const x=pt[0]-pos[0],y=pt[1]-pos[1],dz=z-pos[2]+.09;
      const along=x*cos+y*sin,depth=along*cp+dz*sp;
      if(depth<.4)break;
      points.push([w/2+focal*(y*cos-x*sin)/depth,h/2+focal*(along*sp-dz*cp)/depth]);
    }
    if(!points.length)return;
    g.save();g.lineCap='round';g.lineJoin='round';g.beginPath();
    points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.strokeStyle='#fffbeeeb';g.lineWidth=8;g.stroke();
    g.strokeStyle='#c14d17';g.lineWidth=4;g.stroke();
    for(let k=6;k<points.length;k+=9){
      const [x,y]=points[k],last=points[k-1],size=clamp(12-k*.18,5,11);
      g.save();g.translate(x,y);g.rotate(Math.atan2(y-last[1],x-last[0]));
      g.beginPath();g.moveTo(-size,-size*.83);g.lineTo(0,0);g.lineTo(-size,size*.83);
      g.strokeStyle='#fffbee';g.lineWidth=7;g.stroke();g.strokeStyle='#b74b16';g.lineWidth=3.5;g.stroke();g.restore();
    }
    const [x,y]=points[0],q=points[Math.min(2,points.length-1)];
    g.restore();
    guide(x,y,points.length>1?Math.atan2(q[1]-y,q[0]-x):-Math.PI/2);
  }
  function guide(x,y,direction){
    const swing=run.playing&&!run.step.transfer&&!motion.matches?Math.sin(run.stride):0;
    drawWalkGuide(g,x,y,direction,swing,clamp(Math.min(run.width,run.height)/515,.8,1.13));
  }
  function plan(p,d,yaw,w,h,small){
    const bottom=w<=640&&run.stops.length?150:116;
    const size=small?Math.min(168,w*.34,h*.31,Math.max(65,h-bottom-184)):Math.min(w,h);
    // The right camera sends the route towards the right edge of a phone.
    const inset=size/2+13,swap=w<=640&&run.angle==='right';
    const cx=small?(swap?inset:w-inset):w/2,cy=small?h-size/2-bottom:h*.49;
    const scale=small?size/95:size*run.zoom/145,angle=small?0:run.planAngle;
    const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale;
    const xy=([x,y])=>[cx+(x-p[0])*c-(y-p[1])*s,cy+(x-p[0])*s+(y-p[1])*c];
    g.save();g.beginPath();
    if(small)g.roundRect(cx-size/2,cy-size/2,size,size,12);else g.rect(0,0,w,h);
    g.fillStyle='#e6ecd9';g.fill();
    if(small){g.strokeStyle='#faf8ed';g.lineWidth=5;g.stroke()}
    g.clip();g.lineCap='round';g.lineJoin='round';
    atlasGround.plan(g,p[0],p[1],scale,angle,cx,cy,small?.32:.56);
    function stroke(line,col,width,fill){
      if(!line.length)return;
      g.beginPath();g.moveTo(...xy(line[0]));for(let i=1;i<line.length;i++)g.lineTo(...xy(line[i]));
      if(fill){g.closePath();g.fillStyle=fill;g.fill()}
      g.lineWidth=width;g.strokeStyle=col;g.stroke();
    }
    stroke(lake,'#67978b',1,'#8fbfbd');
    for(const r of roads)stroke(r,'#fffdf4',scale*5.2);
    const radius=small?150:Math.hypot(w,h)/scale+65;
    const near=b=>b.point&&state(b,latest)&&Math.hypot(b.point[0]-p[0],b.point[1]-p[1])<radius;
    for(const b of buildings)if(near(b))for(const shape of b.figureShapes)stroke(shape.ring,'#acae96',1,'#d2cdb9');
    g.beginPath();for(const e of links){
      const a=netPoints[e.a],b=netPoints[e.b];
      if(Math.abs(a.x-p[0])>radius||Math.abs(a.y-p[1])>radius)continue;
      g.moveTo(...xy([a.x,a.y]));g.lineTo(...xy([b.x,b.y]));
    }g.strokeStyle='#fffdf5';g.lineWidth=small?1.4:3;g.stroke();
    const path=run.path??=[run.samples[0].a,...run.samples.map(s=>s.b)];
    stroke(path,'#fffefa',small?6:10);stroke(path,'#bd541c',small?3:6);
    stroke([...path.slice(0,run.samples.indexOf(run.step)+1),p],'#2b6557',small?3:6);
    g.textAlign='center';g.textBaseline='middle';g.lineWidth=3;g.strokeStyle='#fcfaf2';
    const busy=[];
    for(const b of buildings)if(near(b)){
      const [x,y]=xy(b.point),txt=small?b.code:buildingName(b);
      if(!txt||Math.hypot(x-cx,y-cy)<(small?14:38)||(!small&&Math.abs(x-cx)<53&&y<cy&&y>cy-79))continue;
      g.font=small?'bold 10px system-ui':'600 12px system-ui';
      const half=g.measureText(txt).width/2;
      if(busy.some(([u,v,r])=>Math.abs(y-v)<16&&Math.abs(x-u)<half+r+8))continue;
      busy.push([x,y,half]);g.strokeText(txt,x,y);g.fillStyle='#345748';g.fillText(txt,x,y);
    }
    run.stops.forEach((s,i)=>{
      const [x,y]=xy(s.a);
      g.beginPath();g.arc(x,y,small?6:11,0,2*Math.PI);g.fillStyle='#155143';g.fill();
      g.fillStyle='white';g.font='bold 10px system-ui';g.fillText(String(i+1),x,y);
    });
    if(!small){guide(cx,cy,yaw+angle);g.restore();return}
    g.fillStyle='#214839';g.font='bold 12px system-ui';g.fillText('↑ N',cx-size/2+18,cy-size/2+14);
    g.translate(cx,cy);g.rotate(yaw);g.beginPath();g.moveTo(15,0);g.lineTo(-9,9);g.lineTo(-5,0);g.lineTo(-9,-9);g.closePath();
    g.lineWidth=4;g.stroke();g.fillStyle='#cc501c';g.fill();g.restore();
  }
  function cue(s,d,yaw,next){
    if(run.at===run.total)return atlasTools.arrival()||tr('到達終點','到达终点','Arrived')+' · '+pickName(picks[1]);
    if(s.transfer)return title(s.transfer)+' · '+floors(s.transfer);
    if(s.uncertain)return tr('接駁待核 · 看路牌','连接待核 · 看路牌','Unverified link · Follow signs');
    if(s.kind==='stairs')return t('行樓梯');
    if(s.kind==='bridge')return t('過天橋');
    if(s.kind==='escalator')return tr('乘扶手電梯','乘扶手电梯','Escalator');
    if(next&&next.distance-d<14)return title(next.transfer)+' · '+floors(next.transfer);
    const q=sample(d+6),r=sample(d+14);
    const a=Math.atan2(r[1]-q[1],r[0]-q[0])-yaw,delta=Math.atan2(Math.sin(a),Math.cos(a));
    if(Math.hypot(r[0]-q[0],r[1]-q[1])>2&&Math.abs(delta)>.62)return delta>0?tr('前方右轉','前方右转','Turn right ahead'):tr('前方左轉','前方左转','Turn left ahead');
    return tr('沿路前行','沿路前行','Continue ahead');
  }
  function paint(){
    if(!run)return;
    run.dirty=false;run.baseReady=atlasGround.loaded;
    const {samples,at:time,total,stops}=run;
    const s=run.step=samples.find(s=>s.end>time)||samples.at(-1),f=clamp((time-s.start)/(s.end-s.start),0,1),p=at(s,f);
    const d=run.metres=s.distance+s.metres*f,ahead=sample(d+6),back=sample(Math.max(0,d-1.5));
    const yaw=Math.atan2(ahead[1]-back[1],ahead[0]-back[0]);
    const next=stops.find(k=>k.start>time);
    run.focus=p.slice(0,2);
    const perspective=follow(p,d,yaw);
    if(run.perspective&&!perspective)facadeLayer.setFly(null);
    run.perspective=perspective;
    const w=run.width=layer.clientWidth,h=run.height=layer.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
    if(!w||!h)return;
    if(layer.width!==Math.round(w*ratio)||layer.height!==Math.round(h*ratio)){
      layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);
    }
    g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);if(perspective&&!run.exterior)trail(w,h,p,d);plan(p,d,yaw,w,h,perspective);
    const landing=s.transfer&&!run.playing&&f<.002;
    const kind=s.transfer?tr('第 '+(stops.indexOf(s)+1)+' 站 · 換層','第 '+(stops.indexOf(s)+1)+' 站 · 换层','Stop '+(stops.indexOf(s)+1)+' · Floors'):
      run.exterior&&s.span?tr('3D · 天橋外景','3D · 天桥外景','3D · Bridge overview'):
      run.exterior?tr('3D · 樓宇外景','3D · 楼宇外景','3D · Exterior'):
      perspective?(facadeLayer.ready?'3D · '+(run.angle==='follow'?tr('空中跟隨','空中跟随','Aerial follow'):angles.selectedOptions[0].text):tr('3D · 空中預覽','3D · 空中预览','3D · Aerial preview')):
      flatMap?(run.planAngle?tr('2D · 自由旋轉','2D · 自由旋转','2D · Rotated'):tr('2D · 正北向上','2D · 正北向上','2D · North up')):
      facadeLayer.error?tr('3D 暫不可用 · 平面圖','3D 暂不可用 · 平面图','3D offline · Plan'):
      facadeWanted&&!facadeLayer.ready?tr('3D 載入中 · 先看平面圖','3D 载入中 · 先看平面图','Loading 3D · Plan'):
      tr('平面圖','平面图','Plan view');
    $('walk-camera').hidden=flatMap||!!s.transfer&&!run.exterior||time===total&&!s.span;
    hud.dataset.camera=run.exterior&&s.span?'bridge':run.exterior?'exterior':perspective?'follow':'plan';
    north.hidden=perspective||!$('walk-camera').hidden;
    if(!north.hidden)north.firstChild.style.transform='rotate('+run.planAngle+'rad)';
    hud.dataset.view=s.transfer?'transfer':perspective?'perspective':'plan';
    // Show only the two mapped landings. The marker follows rehearsal
    // progress, without inventing other stops or modelling a lift interior.
    const shaft=$('walk-shaft'),lift=s.transfer;
    shaft.hidden=!(lift?.kind==='lift'&&lift.from&&lift.to);
    if(!shaft.hidden){
      const upper=lift.down?lift.from:lift.to,lower=lift.down?lift.to:lift.from;
      if(shaft.firstChild.textContent!==upper)shaft.firstChild.textContent=upper;
      if(shaft.lastChild.textContent!==lower)shaft.lastChild.textContent=lower;
      shaft.style.setProperty('--ride',((lift.down?f:1-f)*100).toFixed(2)+'%');
      shaft.dataset.direction=lift.down?'down':'up';
    }
    write('walk-kind',kind+(run.exterior&&s.transfer?tr(' · 樓外',' · 楼外',' · Exterior'):'')+(s.transfer&&!landing?' · '+(s.transfer.down?'↓ ':'↑ ')+Math.floor(f*100)+'%':''));
    write('walk-cue',cue(s,d,yaw,next));
    let target=next?Math.ceil(next.distance-d)+' m → '+title(next.transfer)+' · '+floors(next.transfer):'→ '+pickName(picks[1]);
    if(s.transfer){
      const side=s.transfer.exit?.side;
      const direction=sample(d+8);
      const bearingOut=compass(bearing({x:p[0],y:p[1]},{x:direction[0],y:direction[1]}));
      if(s.transfer.drawn&&s.transfer.exit?.label){
        const {from,to,entry,exit}=s.transfer;
        target=from+' '+doorText(entry)+' → '+to+' '+doorText(exit);
        if(side)target+=' · '+t(side);
      }else if(side)target=tr('出口方向','出口方向','Exit')+' · '+t(side);
      else if(Math.hypot(direction[0]-p[0],direction[1]-p[1])>2)target=tr('出梯後沿線往','出梯后沿线往','On leaving, head ')+bearingOut+' · '+target;
    }
    write('walk-target',time===total?'':target);
    write('walk-done',Math.round(d)+' / '+Math.round(run.length)+' m');
    write('walk-left',tr('約餘','约余','~')+' '+Math.max(0,Math.round(run.length)-Math.round(d))+' m');
    write('walk-toggle',run.playing?tr('暫停','暂停','Pause'):time===total?tr('重走','重走','Replay'):
      landing&&s.transfer.to?tr('到 ','到 ','To ')+s.transfer.to:tr('繼續','继续','Play'));
    bar.value=Math.round(time/total*10000);
    if(!('currentStop' in run)||run.currentStop!==s.transfer){
      run.currentStop=s.transfer;
      const strip=$('walk-stops');
      [...strip.children].forEach((b,i)=>{
        b.setAttribute('aria-pressed',stops[i]===s);
        if(stops[i]===s){
          strip.scrollLeft=b.offsetLeft-(strip.clientWidth-b.clientWidth)/2;
          strip.scrollTop=b.offsetTop-(strip.clientHeight-b.clientHeight)/2;
        }
      });
    }
  }
  $('walk-toggle').onclick=()=>{if(!run)return;if(run.at===run.total)run.at=0;run.playing=!run.playing;seek(run.at)};
  $('walk-back').onclick=()=>seek(walkDistance(Math.max(0,run.metres-10)),true);
  $('walk-forward').onclick=()=>seek(walkDistance(run.metres+10),true);
  $('walk-next').onclick=()=>seek(run.stops.find(s=>s.start>run.at+.1)?.start+.02||run.total,true);
  bar.oninput=()=>seek(run.total*bar.value/10000,true);
  $('walk-layer').onclick=()=>atlasTools.dimension(!flatMap);
  $('walk-exit').onclick=stop;button.onclick=quick.onclick=()=>start();
  document.addEventListener('keydown',e=>{if(!run)return;if(e.key==='Escape')stop()});
  window.rehearsal={start,stop,localize,get focus(){return run?.focus},get snapshot(){return run&&{at:run.at,playing:run.playing,angle:run.angle,zoom:run.zoom,planAngle:run.planAngle,orbit:run.orbit&&{...run.orbit}}},get active(){return !!run}};
  localize();syncPlaybackControls();
  if(linkParams.get('start')==='1'&&trip?.points?.length&&mode==='route'){
    start();
    const metres=Number(linkParams.get('metres'));
    if(run&&linkParams.has('metres')&&Number.isFinite(metres))seek(walkDistance(clamp(metres,0,run.length)),true);
  }
})();
