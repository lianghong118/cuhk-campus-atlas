'use strict';
// A local, north-up plan and an eye-level camera share the planner's sampled path.
// No GPS, inferred indoor halls, or claim of access to a particular doorway.
(()=>{
  if(!window.atlasTools)return;
  const {tr}=atlasTools, map=$('map'),panel=$('playback-panel');
  const quick=document.createElement('button');quick.id='quick-walk';map.append(quick);
  const button=document.createElement('button');button.id='rehearse';panel.prepend(button);
  const note=document.createElement('p');note.id='rehearsal-note';panel.after(note);
  const hud=document.createElement('div');hud.id='rehearsal';hud.hidden=true;
  hud.innerHTML=`<canvas id="walk-view" aria-hidden="true"></canvas>
    <div class="walk-top"><div><small id="walk-kind"></small><strong id="walk-cue"></strong><span id="walk-target"></span></div><div class="walk-actions"><button id="walk-layer"></button><button id="walk-exit"></button></div></div>
    <div id="walk-stops"></div>
    <div class="walk-bottom"><div class="walk-readout"><span id="walk-done"></span><label class="lift-auto"><input type="checkbox" id="walk-pause-lift" checked><span id="walk-pause-label"></span></label><span id="walk-left"></span></div>
    <input type="range" id="walk-progress" min="0" max="10000" value="0">
    <div class="walk-controls"><button id="walk-toggle"></button><button id="walk-back">−10 m</button><button id="walk-forward">+10 m</button>
    <select id="walk-speed"><option>1×</option><option>3×</option><option selected>6×</option><option>12×</option></select><button id="walk-next"></button></div></div>`;
  map.append(hud);
  const layer=$('walk-view'),g=layer.getContext('2d'),bar=$('walk-progress');
  let run=null,raf=0;
  const title=p=>walkOwners.get(p.code)?buildingName(walkOwners.get(p.code)):p.name||p.code||t(p.kind==='level'?'樓層轉換中':'升降機');
  const floors=p=>p.from&&p.to?p.from+' → '+p.to:tr('樓層待核','楼层待核','Floors unconfirmed');
  const write=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
  function localize(){
    if(run)stop();
    write('rehearse',tr('沿途試走','沿途试走','Rehearse'));
    quick.textContent='▶ '+button.textContent;
    note.textContent=tr('到升降機時，按目標樓層繼續。室內或遮擋處顯示平面示意。路線僅供預習，請核對現場指示及門禁。',
      '到电梯口时，按目标楼层继续。室内或遮挡处显示平面示意。路线仅供预习，请核对现场指示及门禁。',
      'At lifts, tap the destination floor to continue. Indoors and obstructions use a plan. Indicative only. Check access, signs and lift service on site.');
    write('walk-pause-label',tr('升降機前暫停','电梯口暂停','Pause at lifts'));
    write('walk-exit',tr('退出試走','退出试走','Exit'));
    write('walk-next',tr('下一站','下一站','Next'));
    bar.setAttribute('aria-label',tr('試走進度','试走进度','Walk progress'));
    $('walk-speed').setAttribute('aria-label',tr('試走速度','试走速度','Speed'));

  }
  function stop(){
    if(!run)return;
    cancelAnimationFrame(raf);if(run.perspective)facadeLayer.setFly(null);
    run=null;hud.hidden=true;map.classList.remove('rehearsing');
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
    const stops=samples.filter(s=>s.transfer);
    run={samples,stops,length,total,at:0,last:performance.now(),playing:true,cam:{fov:1.15,walk:true},perspective:false};
    if(resume&&Number.isFinite(resume.at)){
      run.at=Math.min(total,resume.at);run.playing=resume.playing;
    }
    hud.hidden=false;map.classList.add('rehearsing');map.classList.remove('show-settings');
    $('settings-open').setAttribute('aria-expanded',false);
    $('play-route').disabled=true;button.disabled=true;
    makeStops();atlasTools.sync();
    write('walk-layer',flatMap?'3D':'2D');
    $('walk-layer').title=flatMap?tr('切至步行視角','切至步行视角','Use eye level'):tr('切至平面圖','切至平面图','Use plan');
    map.scrollIntoView({block:'nearest'});paint();raf=requestAnimationFrame(tick);
  }
  function seek(t,pause=false){
    if(!run)return;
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
      if(stopAt)run.playing=false;
      if(run.at===run.total)run.playing=false;
      paint();
    }else if(facadeLayer.revision!==run.revision||facadeLayer.error!==run.error||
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
      const radius=clamp(w*.56,2,5.8);
      for(const {a,b,metres} of run.samples){
        if(Math.abs(x-a[0])>radius+metres||Math.abs(y-a[1])>radius+metres)continue;
        const dx=b[0]-a[0],dy=b[1]-a[1];
        const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(metres*metres||1),0,1);
        if((x-a[0]-dx*t)**2+(y-a[1]-dy*t)**2<radius*radius){excluded.add(i);break}
      }
    });
    return excluded;
  }
  function follow(p,ahead,yaw){
    run.revision=facadeLayer.revision;run.error=facadeLayer.error;
    const ready=!flatMap&&facadeWanted&&facadeLayer.walkReady(p[0],p[1]);
    if(!ready||!facadeLayer.nature||run.step.transfer||run.step.uncertain||run.at>=run.total)return false;
    facadeLayer.walkPatch(p[0],p[1]);
    const z=floorAt(p),aim=floorAt(ahead);
    if(z==null||aim==null||Math.abs(aim-z)>4)return false;
    for(const k of [1,2.5,4]){
      const x=p[0]+Math.cos(yaw)*k,y=p[1]+Math.sin(yaw)*k;
      if(facadeLayer.nature.walkAt(x,y,.25)>z+1.25+k*.25)return false;
    }
    const cam=run.cam;cam.excludeTrees??=blockedTrees();cam.pos=[p[0],p[1],z+1.62];cam.yaw=yaw;
    cam.pitch=clamp(Math.atan2(aim-z,7)-.11,-.46,.24);
    if(!run.perspective||run.width!==layer.clientWidth||run.height!==layer.clientHeight)facadeLayer.setFly(cam);
    else facadeLayer.paintNow();
    return true;
  }
  // Project the next few metres onto the actual eye-level camera. Stop at a
  // landing, occluder or missing surface instead of drawing a line through walls.
  function trail(w,h,d,next){
    const {yaw,pitch,pos,fov}=run.cam,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const focal=h/(2*Math.tan(fov/2)),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const points=[];
    for(let m=1;m<=Math.min(20,run.length-d,(next?.distance??Infinity)-d);m+=.8){
      const pt=sample(d+m),z=floorAt(pt);
      if(z===null)break;
      const x=pt[0]-pos[0],y=pt[1]-pos[1],dz=z-pos[2]+.09;
      const along=x*cos+y*sin,depth=along*cp+dz*sp;
      if(depth<.4)break;
      points.push([w/2+focal*(y*cos-x*sin)/depth,h/2+focal*(along*sp-dz*cp)/depth]);
    }
    if(points.length<2)return;
    g.save();g.lineCap='round';g.lineJoin='round';g.beginPath();
    points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.strokeStyle='#fffbeece';g.lineWidth=8;g.stroke();
    g.strokeStyle='#c14d17';g.lineWidth=4;g.stroke();
    for(let k=3;k<points.length;k+=6){
      const [x,y]=points[k],last=points[k-1],size=clamp(13-k*.42,5,12);
      g.save();g.translate(x,y);g.rotate(Math.atan2(y-last[1],x-last[0]));
      g.beginPath();g.moveTo(-size,-size*.83);g.lineTo(0,0);g.lineTo(-size,size*.83);
      g.strokeStyle='#fffbee';g.lineWidth=7;g.stroke();g.strokeStyle='#b74b16';g.lineWidth=3.5;g.stroke();g.restore();
    }
    g.restore();
  }
  function plan(p,d,yaw,w,h,small){
    const size=small?Math.min(168,w*.34,h*.31):Math.min(w,h);
    const cx=small?w-size/2-13:w/2,cy=small?h-size/2-(w<500&&run.stops.length?144:116):h*.49;
    const scale=size/(small?95:145),xy=([x,y])=>[cx+(x-p[0])*scale,cy+(y-p[1])*scale];
    g.save();g.beginPath();
    if(small)g.roundRect(cx-size/2,cy-size/2,size,size,12);else g.rect(0,0,w,h);
    g.fillStyle='#e6ecd9';g.fill();
    if(small){g.strokeStyle='#faf8ed';g.lineWidth=5;g.stroke()}
    g.clip();g.lineCap='round';g.lineJoin='round';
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
      if(!txt||Math.hypot(x-cx,y-cy)<(small?14:38))continue;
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
    g.fillStyle='#214839';g.font='bold 12px system-ui';g.fillText('↑ N',small?cx-size/2+18:29,small?cy-size/2+14:Math.max(108,hud.querySelector('.walk-top').offsetHeight+29));
    g.translate(cx,cy);g.rotate(yaw);g.beginPath();g.moveTo(15,0);g.lineTo(-9,9);g.lineTo(-5,0);g.lineTo(-9,-9);g.closePath();
    g.lineWidth=4;g.stroke();g.fillStyle='#cc501c';g.fill();g.restore();
  }
  function cue(s,d,yaw,next){
    if(run.at===run.total)return atlasTools.arrival()||tr('到達終點','到达终点','Arrived')+' · '+pickName(picks[1]);
    if(s.transfer)return title(s.transfer)+' · '+floors(s.transfer);
    if(s.uncertain)return tr('接駁待核 · 按現場指示','连接待核 · 按现场指示','Unverified connection · Check signs');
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
    const {samples,at:time,total,stops}=run;
    const s=run.step=samples.find(s=>s.end>time)||samples.at(-1),f=clamp((time-s.start)/(s.end-s.start),0,1),p=at(s,f);
    const d=run.metres=s.distance+s.metres*f,ahead=sample(d+6),back=sample(Math.max(0,d-1.5));
    const yaw=Math.atan2(ahead[1]-back[1],ahead[0]-back[0]);
    const next=stops.find(k=>k.start>time);
    const perspective=follow(p,ahead,yaw);
    if(run.perspective&&!perspective)facadeLayer.setFly(null);
    run.perspective=perspective;
    const w=run.width=layer.clientWidth,h=run.height=layer.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
    if(!w||!h)return;
    if(layer.width!==Math.round(w*ratio)||layer.height!==Math.round(h*ratio)){
      layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);
    }
    g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);if(perspective)trail(w,h,d,next);plan(p,d,yaw,w,h,perspective);
    const landing=s.transfer&&!run.playing&&f<.002;
    const kind=s.transfer?tr('第 '+(stops.indexOf(s)+1)+' 站 · 換層','第 '+(stops.indexOf(s)+1)+' 站 · 换层','Stop '+(stops.indexOf(s)+1)+' · Floors'):
      perspective?(facadeLayer.ready?tr('3D · 步行視角','3D · 步行视角','3D · Eye level'):tr('3D · 沿線預覽','3D · 沿线预览','3D · Route preview')):
      flatMap?tr('2D · 正北向上','2D · 正北向上','2D · North up'):
      facadeLayer.error?tr('3D 暫不可用 · 平面圖','3D 暂不可用 · 平面图','3D offline · Plan'):
      facadeWanted&&!facadeLayer.ready?tr('3D 載入中 · 先看平面圖','3D 载入中 · 先看平面图','Loading 3D · Plan'):
      tr('平面示意','平面示意','Plan view');
    hud.dataset.view=s.transfer?'transfer':perspective?'perspective':'plan';
    write('walk-kind',kind+(s.transfer&&!landing?' · '+(s.transfer.down?'↓ ':'↑ ')+Math.floor(f*100)+'%':''));
    write('walk-cue',cue(s,d,yaw,next));
    let target=next?Math.ceil(next.distance-d)+' m → '+title(next.transfer)+' · '+floors(next.transfer):'→ '+pickName(picks[1]);
    if(s.transfer){
      const side=s.transfer.exit?.side;
      const direction=sample(d+8);
      const bearingOut=compass(bearing({x:p[0],y:p[1]},{x:direction[0],y:direction[1]}));
      if(side)target=tr('出口方向','出口方向','Exit')+' · '+t(side);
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
  window.rehearsal={start,stop,localize,get snapshot(){return run&&{at:run.at,playing:run.playing}},get active(){return !!run}};
  localize();syncPlaybackControls();
  if(linkParams.get('start')==='1'&&trip?.points?.length&&mode==='route'){
    start();
    const metres=Number(linkParams.get('metres'));
    if(run&&linkParams.has('metres')&&Number.isFinite(metres))seek(walkDistance(clamp(metres,0,run.length)),true);
  }
})();
