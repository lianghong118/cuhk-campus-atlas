// The moving marker uses the same world coordinates and elevations as the route line.
// Only the marker repaints each frame, so a lift ride does not redraw the terrain.
let playback=null,playbackFrame=0;
function playbackPath(){
  if(mode!=='route')return [];
  return trip?.points||[];
}
function playbackSteps(path){
  const heights=routeHeights(path),steps=[];
  let walkLength=0;
  function append(a,b,kind,transfer,uncertain=false){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    if(length<.01)return;
    if(!transfer)walkLength+=length;
    steps.push({a,b,kind,transfer,length,uncertain});
  }
  path.forEach((p,i)=>{
    if(i){
      const a=path[i-1],type=edgeType(a,p);
      const samples=walkEdgeSamples(a,p,heights[i-1][1],heights[i][0],type);
      const uncertain=a.deck==='mall-join'||p.deck==='mall-join'||!!p.viaProposed;
      for(let j=1;j<samples.length;j++)append(samples[j-1],samples[j],type,null,uncertain);
    }
    if(isTransfer(p))append([p.x,p.y,heights[i][0],true],[p.x,p.y,heights[i][1],true],p.kind,p);
  });
  // Preview duration is scaled for readability and is independent of journey time.
  const walkingMs=clamp(walkLength*32,1400,24000);
  let end=0;
  for(const s of steps){
    s.start=end;
    end+=s.transfer?clamp(1800+s.length*15,2000,3300):walkingMs*s.length/walkLength;
    s.end=end;
  }
  return steps;
}
function syncPlaybackControls(){
  const path=playbackPath(),panel=$('playback-panel'),button=$('play-route');
  panel.hidden=mode!=='route';
  button.disabled=!path.length||(!path.some(isTransfer)&&path.length<2);
  if($('rehearse'))$('rehearse').disabled=button.disabled;
  if($('quick-walk'))$('quick-walk').hidden=button.disabled||!!playback;
  const action=playback?.done?'重新播放':playback?.running?'Ⅱ 暫停':playback?'▶ 繼續':'▶ 播放路線';
  button.textContent=t(action);
  $('restart-route').hidden=!playback||playback.done;
  $('playback-map-control').hidden=!playback;
  $('playback-map-control').textContent=t(action);
}
function resetRoutePlayback(){
  window.rehearsal?.stop();
  cancelAnimationFrame(playbackFrame);playbackFrame=0;playback=null;
  $('traveller').hidden=true;$('playback-map-control').hidden=true;
  $('restart-route').hidden=true;$('playback-status').textContent='';
}
function fitPlayback(steps){
  const first=steps[0].a;
  let xmin=first[0],xmax=xmin,ymin=first[1],ymax=ymin;
  for(const {b:[x,y]} of steps){
    xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
  }
  view={...view,x:(xmin+xmax)/2,y:(ymin+ymax)/2,tilt:clamp(view.tilt,.45,.92),zoom:8};
  // Keep all ends and height changes in frame, including after a previous close-up.
  for(let i=0;i<16;i++){
    const {project}=scenePointFactory();
    const visible=p=>{const [x,y]=project(p);return x>=26&&x<=width-26&&y>=62&&y<=height-76;};
    if(visible(first)&&steps.every(s=>visible(s.b)))break;
    view.zoom*=.84;
  }
  redraw();
}
function paintTraveller(){
  if(!playback)return;
  const {steps,elapsed}=playback;
  while(playback.index<steps.length-1&&elapsed>=steps[playback.index].end)playback.index++;
  const s=steps[playback.index],f=clamp((elapsed-s.start)/(s.end-s.start),0,1);
  const pos=[...s.a.slice(0,3).map((value,i)=>value+(s.b[i]-value)*f),s.a[3]===true||s.b[3]===true];
  const [x,y]=scenePointFactory().project(pos),dot=$('traveller');
  dot.hidden=false;dot.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
  dot.classList.toggle('lifting',Boolean(s.transfer)&&!playback.done);
  let stage;
  if(playback.done)stage=t('已到達終點');
  else if(s.transfer){
    const p=s.transfer,floor=p.to||'';
    stage=(walkOwners.get(p.code)?buildingName(walkOwners.get(p.code)):p.name||t('升降機'))+' · '+t(s.kind==='level'?'樓層轉換中':p.down?'乘升降機下行':'乘升降機上行')+(floor?' → '+floor:'');
  }else if(s.kind==='escalator'){
    stage=t('經康本扶手電梯上行');
  }else stage=t(s.kind==='bridge'?'過天橋':s.kind==='stairs'?'行樓梯':'步行中');
  if($('playback-status').textContent!==stage)$('playback-status').textContent=stage;
  const mapControl=$('playback-map-control'),caption=t(playback.done?'重新播放':playback.running?'Ⅱ 暫停':'▶ 繼續')+' · '+stage;
  if(mapControl.textContent!==caption)mapControl.textContent=caption;
}
function advancePlayback(now){
  playbackFrame=0;
  if(!playback?.running)return;
  playback.elapsed=Math.min(now-playback.started,playback.steps.at(-1).end);
  if(playback.elapsed>=playback.steps.at(-1).end){
    playback.done=true;playback.running=false;syncPlaybackControls();
  }else playbackFrame=requestAnimationFrame(advancePlayback);
  paintTraveller();
}
function startPlayback(){
  if(window.campusFly?.active)campusFly.close();
  leaveExterior();
  resetRoutePlayback();
  const steps=playbackSteps(playbackPath());
  if(!steps.length){syncPlaybackControls();return;}
  fitPlayback(steps);
  playback={steps,index:0,elapsed:0,started:performance.now(),running:true,done:false};
  syncPlaybackControls();paintTraveller();playbackFrame=requestAnimationFrame(advancePlayback);
  if(matchMedia('(max-width:800px)').matches)$('map').scrollIntoView({block:'center'});
}
function togglePlayback(){
  if(!playback||playback.done){startPlayback();return;}
  if(playback.running){cancelAnimationFrame(playbackFrame);playbackFrame=0;playback.running=false;}
  else{
    playback.started=performance.now()-playback.elapsed;playback.running=true;
    playbackFrame=requestAnimationFrame(advancePlayback);
  }
  syncPlaybackControls();paintTraveller();
}
$('play-route').onclick=$('playback-map-control').onclick=togglePlayback;
$('restart-route').onclick=startPlayback;
