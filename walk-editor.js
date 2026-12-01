// Route corrections are keyed by source route ID and branch, in atlas coordinates.
const walkKey = 'cuhk-atlas-walk-v1/';
let walkEditing = false, walkBuilding = null, walkStroke = null;
let walkRoute = '', walkPart = 0, walkSelected = -1, walkMessage = '';
const walkDrafts = new Map(), walkHistory = new Map(), walkBase = new Map();
const walkBuildings = buildings.filter(b => b.point && !b.legacyPeriod && b.figureShapes.length);
const walkOwners = new Map(walkBuildings.map(b => [b.code, b]));
const walkAnchors = new Map(walkBuildings.map(b => [b.point.join(','), b.code]));
const walkActive = () => routes[routeIndex];
const partKey = (route, part) => route.id + '/' + part;
const activeKey = () => partKey(walkActive(), walkPart);
const currentPath = () => walkPaths(walkActive())[walkPart];
const isTransfer = p => p && (p.kind === 'lift' || p.kind === 'level');

function insideRing(x, y, ring) {
  let inside = false;
  for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

// Concave footprints can have their centroid outside. Pick a point on an interior chord.
function fitShaft(p, code) {
  const shapes = walkOwners.get(code)?.figureShapes;
  if (!shapes?.length) return null;
  const containing = shapes.find(s => insideRing(p.x,p.y,s.ring));
  if (containing) return {x:p.x,y:p.y,shape:containing};
  const distance = s => Math.hypot(s.center[0]-p.x,s.center[1]-p.y);
  const shape = shapes.reduce((a,b)=>distance(a)<distance(b)?a:b);
  const ys = shape.ring.map(q=>q[1]);
  const min=Math.min(...ys), span=Math.max(...ys)-min;
  let widest=0, anchor=null;
  for (const fraction of [.5,.25,.75,.125,.875]) {
    const y=min+span*fraction, xs=[];
    shape.ring.forEach(([x1,y1],i,ring)=>{
      const [x2,y2]=ring[(i+1)%ring.length];
      if ((y1>y)!==(y2>y)) xs.push(x1+(x2-x1)*(y-y1)/(y2-y1));
    });
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2) {
      const length=xs[i]-xs[i-1];
      if(length>widest){widest=length;anchor={x:(xs[i]+xs[i-1])/2,y,shape};}
    }
  }
  return anchor;
}

// These labels come from the route descriptions. Unspecified landings remain blank.
function sourceTransfer(route, index, a, b) {
  const official = route.group === officialGroup;
  const code = official ? (route.id==='library-tower'?'H23A':{2:'C39A',4:'C39B',10:'H32',12:'H25'}[index]) : walkAnchors.get(a.slice(0,2).join(','));
  if(!code) return null;
  const location=fitShaft({x:a[0],y:a[1]},code);
  if(!location) return null;
  const down=b[2]<a[2];
  let kind='lift', from='', to='';
  const upper={C39B:'5F',H32:'9F',C34B:'4F',H30:'7F',H23A:'4F',U11:'10F',C38:'4F'}[code];
  if(official){
    if(route.id==='library-tower')to='3F';
    else {kind='level';if(code==='H25')to='5F';}
  }else{
    if(!upper)kind='level';
    if(upper){if(down)from=upper;else to=upper;}
    if(down && ['U11','H32','H23A','H30','C34B'].includes(code))to='G/F';
  }
  return {x:location.x,y:location.y,kind,code,from,to,down,rise:Math.abs(a[2]-b[2])};
}

function basePath(route,raw) {
  const points=[];
  for(let i=0;i<raw.length;i++){
    const a=raw[i], b=raw[i+1];
    let p={x:a[0],y:a[1],kind:'walk'};
    if(b && a[0]===b[0] && a[1]===b[1] && a[2]!==b[2]){
      p=sourceTransfer(route,i,a,b) || p;
      i++;
    }else if(a[2]>=10){
      p.kind='bridge';p.offset=a[2];
    }
    points.push(p);
  }
  return points;
}

function validPath(path) {
  return Array.isArray(path) && path.length<=12000 && path.every(p=>
    p && Number.isFinite(p.x) && p.x>=0 && p.x<=mapWidth &&
    Number.isFinite(p.y) && p.y>=0 && p.y<=mapHeight &&
    ['walk','bridge','lift','level'].includes(p.kind) &&
    (p.offset===undefined || (Number.isFinite(p.offset)&&p.offset>=0&&p.offset<=160)) &&
    (!isTransfer(p) || (walkOwners.has(p.code) && typeof p.from==='string' && p.from.length<=20 &&
    typeof p.to==='string' && p.to.length<=20 && typeof p.down==='boolean' &&
    Number.isFinite(p.rise) && p.rise>0 && p.rise<=160 &&
    walkOwners.get(p.code).figureShapes.some(s=>insideRing(p.x,p.y,s.ring)))));
}
function reverseWalk(path) {
  return path.slice().reverse().map(p=>isTransfer(p)
    ? {...p,from:p.to,to:p.from,down:!p.down}
    : p);
}

function applySharedStationTrace(route, original) {
  if(route.id==='station-shaw')return structuredClone(stationShawTrace);
  const segments=route.segments||[];
  const reverse=segments.includes('-yia')||segments.includes('-eng');
  // Work uphill for both directions, restoring the direction of every lift on return.
  const uphill=reverse ? segments.slice().reverse().map(s=>s.replace(/^-/,'')) : segments;
  const station=uphill.includes('yia'), engineering=uphill.includes('eng');
  if(!station&&!engineering)return original;
  const path=reverse?reverseWalk(original):original.slice();
  const landmark=code=>{
    const [x,y]=routeAnchors.get(code);
    return path.findIndex(p=>p.x===x&&p.y===y);
  };
  const stationIndex=landmark('XMTRN'), shawIndex=landmark('H24');
  const liftIndex=path.findIndex(p=>isTransfer(p)&&p.code==='H32');
  // Trace landmarks: 1–2 station approach, 3 Yasumoto, 7 engineering lift, 10 Lady Shaw.
  // Point 0 is before the station marker, and belongs only to the hand-drawn original.
  const full=uphill.some((s,i)=>s==='yia'&&uphill[i+1]==='nursery'&&uphill[i+2]==='eng');
  if(engineering && liftIndex>=0 && shawIndex>liftIndex){
    const from=full&&stationIndex>=0&&stationIndex<liftIndex?stationIndex+1:liftIndex;
    const first=from===liftIndex?7:1;
    const trace=structuredClone(stationShawTrace.slice(first));
    const shaft=trace[7-first], originalLift=path[liftIndex];
    shaft.from ||= originalLift.from;
    shaft.to ||= originalLift.to;
    path.splice(from,shawIndex-from+1,...trace);
  }
  if(station&&!full&&stationIndex>=0){
    const yasumoto=path.findIndex(p=>isTransfer(p)&&p.code==='C39A');
    if(yasumoto>stationIndex){
      // This variant turns toward Pentecostal Mission Hall. Keep its own transfers and junctions.
      path.splice(stationIndex+1,yasumoto-stationIndex-1,...structuredClone(stationShawTrace.slice(1,3)));
    }
  }
  return reverse?reverseWalk(path):path;
}

// Upgrade only the old hostel-to-shaft chord. Explicit edits to other legs survive.
function alignNurseryPath(key,path){
  const [id,part]=key.split('/');
  const route=routes.find(r=>r.id===id);
  if(part!=='0'||!(id==='station-shaw'||route?.segments?.some(s=>s==='nursery'||s==='-nursery')))return path;
  const index=path.findIndex(p=>isTransfer(p)&&p.code==='H32');
  if(index<0||path[index].nurseryRevision===1)return path;
  const result=path.slice(), shaft={...path[index],nurseryRevision:1};
  const floor=shaft.down?'from':'to';
  if(!shaft[floor])shaft[floor]='9F';
  result[index]=shaft;
  const hostel=path[index+(shaft.down?1:-1)], origin=stationShawTrace[6];
  if(shaft.x!==stationShawTrace[7].x || shaft.y!==stationShawTrace[7].y
     || !hostel || hostel.x!==origin.x || hostel.y!==origin.y || hostel.kind!=='walk'
     || path.length+nurseryCenterline.length>12000)return result;
  const bridgeStart=nurseryPavement.length-1, bridgeEnd=bridgeStart+nurseryBridge.length-1;
  const points=nurseryCenterline.map(([x,y],i)=>i>=bridgeStart&&i<=bridgeEnd
    ? {x,y,kind:'bridge',offset:0} : {x,y,kind:'walk'});
  result.splice(shaft.down?index+1:index,0,...(shaft.down?points.reverse():points));
  return result;
}

function walkPaths(route) {
  if(!walkBase.has(route.id)) {
    const paths=[route.nodes,...(route.branches||[])].map(raw=>basePath(route,raw));
    paths[0]=alignNurseryPath(partKey(route,0),applySharedStationTrace(route,paths[0]));
    walkBase.set(route.id,paths);
    paths.forEach((_,i)=>{
      const key=partKey(route,i);
      try{
        const raw=localStorage.getItem(walkKey+key);
        if(raw){const value=JSON.parse(raw);if(validPath(value))walkDrafts.set(key,alignNurseryPath(key,value));}
      }catch{}
    });
  }
  return walkBase.get(route.id).map((path,i)=>walkDrafts.get(partKey(route,i))??path);
}

function landings(p) {
  const z=ground(p.x,p.y)+.7;
  if(!isTransfer(p)){
    const h=z+(p.kind==='bridge'?(p.offset??8):0);
    return [h,h];
  }
  const shape=fitShaft(p,p.code).shape;
  const bottom=shape.z+.4, top=bottom+Math.min(p.rise,shape.h*.9);
  return p.down?[top,bottom]:[bottom,top];
}

function drawWalkLines(project) {
  walkPaths(walkActive()).forEach((path,part)=>{
    for(let i=1;i<path.length;i++){
      const a=path[i-1], b=path[i], start=landings(a)[1], end=landings(b)[0];
      const coords=densify([[a.x,a.y],[b.x,b.y]],5);
      const length=Math.hypot(a.x-b.x,a.y-b.y);
      const elevatedExit=a.kind==='bridge'||(isTransfer(a)&&!a.down);
      const elevatedEntry=b.kind==='bridge'||(isTransfer(b)&&b.down);
      const deck=elevatedExit&&elevatedEntry;
      const projected=coords.map(([x,y],j)=>{
        const f=j/(coords.length-1), z=ground(x,y)+.7;
        // Outdoor segments follow the terrain; only short approaches meet a landing.
        const wa=Math.max(0,1-f*length/8), wb=Math.max(0,1-(1-f)*length/8);
        const h=deck||length<8 ? start+(end-start)*f :
          z+wa*(start-ground(a.x,a.y)-.7)+wb*(end-ground(b.x,b.y)-.7);
        return project([x,y,h]);
      });
      const branch=part!==0, active=!walkEditing||walkPart===part;
      line(projected,'#fffbed',active?5:3);
      const sourceStairs=walkActive().vertical?.includes(i) && !walkDrafts.has(partKey(walkActive(),part));
      line(projected,sourceStairs?'#176558':active?'#a74c13':'#a79d85',active?2.8:1.6,branch?[5,4]:[]);
    }
  });
}
const floorLabel=p=>(p.from||t('待核'))+' → '+(p.to||t('待核'));
function drawWalkOverlay(project) {
  if(walkEditing)drawWalkLines(project);
  const paths=walkPaths(walkActive()), busy=[];
  paths.forEach((path,part)=>{
    path.forEach((p,i)=>{
      const [entry,exit]=landings(p);
      const pos=project([p.x,p.y,exit]);
      if(isTransfer(p)){
        const start=project([p.x,p.y,entry]);
        line([start,pos],'#f2fff2',5);
        line([start,pos],'#116956',3,[3,2]);
        dot(pos,3.8,'#116956');
        if(!walkEditing && (p.from||p.to))label(pos,floorLabel(p),busy,false,'#176558');
      }
      if(walkEditing && part===walkPart)dot(pos,i===walkSelected?6:3.8,i===walkSelected?'#8e3411':'#fff0c7');
      else if(!part && (i===0||i===path.length-1)){
        dot(pos,5,i?'#ad561e':'#215641');
        label(pos,t(i?'終點':'起點'),busy,true);
      }
    });
  });
  if(walkActive().id==='station-shaw'||walkActive().segments?.some(s=>s==='nursery'||s==='-nursery')){
    const [x,y]=nurseryPavement[9];
    label(project([x,y,ground(x,y)+1]),t('苗圃徑'),busy,false,'#71562e');
  }
  if(walkBuilding&&!walkEditing){
    const b=walkBuilding, roof=Math.max(ground(...b.point)+3,...b.figureShapes.map(s=>s.z+s.h));
    label(project([...b.point,roof]),buildingName(b),busy,true);
  }
}
function showWalkBuilding(){
  $('walk-building').textContent=walkBuilding?[buildingName(walkBuilding),language==='en'?walkBuilding.name:walkBuilding.en].filter(Boolean).join(' · '):'';
}
function syncWalkRoute(route){
  const paths=walkPaths(route);
  if(route.id!==walkRoute){
    walkRoute=route.id;walkPart=0;walkSelected=-1;walkBuilding=null;walkMessage='';
  }
  $('walk-part').replaceChildren(...paths.map((_,i)=>new Option(i?t('支路')+' '+i:t('主路線'),i)));
  $('walk-part').value=walkPart;
  if(walkEditing)rememberWalkLocation();
  const owner=$('walk-owner');
  if(walkEditing){
    owner.replaceChildren(...walkBuildings.map(b=>new Option(b.code+' · '+buildingName(b),b.code)));
  }
  showWalkBuilding();
  refreshWalkPanel();
}
function refreshWalkPanel(){
  const path=currentPath(), p=path[walkSelected], key=activeKey();
  $('walk-edit').textContent=t(walkEditing?'返回步行地圖':'編輯路線');
  $('walk-edit').setAttribute('aria-expanded',walkEditing);
  $('walk-tools').hidden=!walkEditing;
  $('walk-kind').disabled=!p;
  $('walk-kind').value=p?.kind||'walk';
  $('walk-transfer').hidden=!isTransfer(p);
  if(isTransfer(p)){
    $('walk-owner').value=p.code;$('walk-from').value=p.from;$('walk-to').value=p.to;
    $('walk-dir').value=p.down?'down':'up';
  }
  $('walk-undo').disabled=!walkHistory.get(key)?.length;
  $('walk-delete').disabled=!p;
  $('walk-status').textContent=(walkMessage?t(walkMessage)+' · ':'')+t('節點')+' '+path.length+' · '+t('草稿儲存在此瀏覽器');
  const paths=walkPaths(walkActive()), changed=paths.some((_,i)=>walkDrafts.has(partKey(walkActive(),i)));
  const floorLines=[...new Set(paths.flat().filter(isTransfer).map(p=>
    buildingName(walkOwners.get(p.code))+' · '+t(p.kind==='lift'?'升降機':'其他樓層轉換')+' '+floorLabel(p)))];
  const route=walkActive();
  const shared=route.id==='station-shaw'||route.segments?.some(s=>['yia','-yia','eng','-eng'].includes(s));
  const traceNote=shared?t('共用路段按「大學站 → 邵逸夫夫人樓」手繪稿描線。'):'';
  $('walk-floors').textContent=[changed?t('已套用本機描線；下方步驟為原資料。'):traceNote,...floorLines].filter(Boolean).join('\n');
}
function remember(path,key=activeKey()){
  const history=walkHistory.get(key)||[];
  history.push(structuredClone(path));
  if(history.length>40)history.shift();
  walkHistory.set(key,history);
}
function persistWalk(path,key=activeKey()){
  walkDrafts.set(key,path);
  try{localStorage.setItem(walkKey+key,JSON.stringify(path));walkMessage='已儲存';}
  catch{walkMessage='儲存失敗，請匯出草稿';}
}
function changeWalkPath(change) {
  const before=currentPath(), next=structuredClone(before);
  change(next);
  if(!validPath(next)){walkMessage='無法套用此節點';refreshWalkPanel();return;}
  remember(before);persistWalk(next);refreshWalkPanel();redraw();
}
function toggleWalkEditor(enable) {
  if(walkStroke)cancelWalkStroke();
  walkEditing=enable;walkSelected=-1;walkMessage='';
  $('map').classList.toggle('editing',enable);
  document.querySelectorAll('[data-action="left"],[data-action="right"],[data-action="top"]').forEach(b=>b.disabled=enable);
  if(enable){walkBuilding=null;view.tilt=Math.PI/2;view.angle=0;}
  else {view.tilt=startView.tilt;view.angle=startView.angle;}
  syncWalkRoute(walkActive());redraw();
}
$('walk-edit').onclick=()=>toggleWalkEditor(!walkEditing);
$('walk-preview').onclick=()=>toggleWalkEditor(false);
$('walk-part').onchange=e=>{walkPart=Number(e.target.value);rememberWalkLocation();walkSelected=-1;walkMessage='';refreshWalkPanel();redraw();};
$('walk-new').onclick=()=>changeWalkPath(path=>{path.length=0;walkSelected=-1;});
$('walk-delete').onclick=()=>changeWalkPath(path=>{path.splice(walkSelected,1);walkSelected=Math.min(walkSelected,path.length-1);});
$('walk-undo').onclick=()=>{
  const previous=walkHistory.get(activeKey())?.pop();
  if(previous){persistWalk(previous);walkSelected=-1;refreshWalkPanel();redraw();}
};
function nearestOwner(p){
  const containing=walkBuildings.find(b=>b.figureShapes.some(s=>insideRing(p.x,p.y,s.ring)));
  return containing || walkBuildings.reduce((a,b)=>Math.hypot(a.point[0]-p.x,a.point[1]-p.y)<Math.hypot(b.point[0]-p.x,b.point[1]-p.y)?a:b);
}
$('walk-kind').onchange=e=>changeWalkPath(path=>{
  const old=path[walkSelected], kind=e.target.value;
  const p={x:old.x,y:old.y,kind};
  if(isTransfer(p)){
    const code=old.code||nearestOwner(p).code;
    const {x,y}=fitShaft(p,code);
    Object.assign(p,{x,y,code,from:old.from||'',to:old.to||'',down:old.down||false,rise:old.rise||10});
  }
  path[walkSelected]=p;
});
$('walk-owner').onchange=e=>changeWalkPath(path=>{
  const p=path[walkSelected],code=e.target.value;
  const {x,y}=fitShaft(p,code);
  Object.assign(p,{x,y,code});
});
for(const field of ['from','to','dir'])$('walk-'+field).onchange=e=>changeWalkPath(path=>{
  const p=path[walkSelected];
  if(field==='dir')p.down=e.target.value==='down';
  else p[field]=e.target.value.trim();
});

function pointerOnMap(event){
  const rect=canvas.getBoundingClientRect(), sx=event.clientX-rect.left, sy=event.clientY-rect.top;
  const {scale}=scenePointFactory();
  // The editor is locked to a north-up orthographic plan.
  return {x:clamp(view.x+(sx-width/2)/scale,0,mapWidth),y:clamp(view.y+(sy-height*.54)/scale,0,mapHeight)};
}
function closestEdge(path,p,limit){
  let index=-1,min=limit;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y;
    const f=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
    const distance=Math.hypot(p.x-a.x-f*dx,p.y-a.y-f*dy);
    if(distance<min){min=distance;index=i;}
  }
  return index;
}
function beginWalkStroke(event){
  const p=pointerOnMap(event), before=currentPath(), path=structuredClone(before);
  const {scale}=scenePointFactory();
  let distance=8/scale,index=-1;
  path.forEach((q,i)=>{const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<distance){index=i;distance=d;}});
  let action='move';
  if(index===-1){
    index=closestEdge(path,p,7/scale);
    if(index<0){index=path.length;action='draw';}
    path.splice(index,0,{...p,kind:'walk'});
  }
  const key=activeKey();
  walkStroke={id:event.pointerId,before,key,hadDraft:walkDrafts.has(key),action,changed:path.length!==before.length};
  walkSelected=index;walkDrafts.set(key,path);canvas.setPointerCapture(event.pointerId);
  refreshWalkPanel();redraw();
}
function moveWalkStroke(event){
  if(event.pointerId!==walkStroke.id)return;
  const p=pointerOnMap(event),path=currentPath(),q=path[walkSelected],{scale}=scenePointFactory();
  const distance=Math.hypot(q.x-p.x,q.y-p.y)*scale;
  if(walkStroke.action==='draw'){
    if(distance<7 || path.length>=12000)return;
    path.push({...p,kind:'walk'});walkSelected=path.length-1;
  }else{
    if(distance<1)return;
    if(isTransfer(q) && !walkOwners.get(q.code).figureShapes.some(s=>insideRing(p.x,p.y,s.ring)))return;
    Object.assign(q,p);
  }
  walkStroke.changed=true;redraw();
}
function endWalkStroke(event){
  if(event.pointerId!==walkStroke.id)return;
  const stroke=walkStroke,path=currentPath();
  if(stroke.changed && validPath(path)){
    remember(stroke.before,stroke.key);persistWalk(path,stroke.key);
  }else restoreBeforeStroke(stroke);
  walkStroke=null;refreshWalkPanel();redraw();
}
function restoreBeforeStroke(stroke){
  if(stroke.hadDraft)walkDrafts.set(stroke.key,stroke.before);
  else walkDrafts.delete(stroke.key);
}
function cancelWalkStroke(){
  restoreBeforeStroke(walkStroke);walkStroke=null;walkSelected=-1;
  refreshWalkPanel();redraw();
}
canvas.addEventListener('wheel',event=>{
  if(!walkEditing)return;
  event.preventDefault();
  const before=pointerOnMap(event);
  view.zoom=clamp(view.zoom*Math.exp(-event.deltaY*.002),.62,24);
  const after=pointerOnMap(event);
  view.x=clamp(view.x+before.x-after.x,0,mapWidth);
  view.y=clamp(view.y+before.y-after.y,0,mapHeight);redraw();
},{passive:false});

$('walk-export').onclick=()=>{
  routes.forEach(walkPaths);
  const entries=Object.fromEntries(walkDrafts);
  // Also allow an unedited source path to be exported as a starting point.
  if(!Object.keys(entries).length)entries[activeKey()]=currentPath();
  const blob=new Blob([JSON.stringify({format:'cuhk-atlas-walk-v1',paths:entries},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='cuhk-campus-walking-routes.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('walk-import').onclick=()=>$('walk-file').click();
$('walk-file').onchange=async event=>{
  const input=event.target, file=input.files[0];if(!file)return;
  try{
    if(file.size>12000000)throw Error();
    const data=JSON.parse(await file.text());
    if(data.format!=='cuhk-atlas-walk-v1'||!data.paths||typeof data.paths!=='object')throw Error();
    const entries=Object.entries(data.paths), originals=new Map();
    for(const route of routes)walkPaths(route).forEach((p,i)=>originals.set(partKey(route,i),p));
    if(!entries.length||entries.some(([key,p])=>!originals.has(key)||!validPath(p)))throw Error();
    for(const [key,path] of entries){remember(originals.get(key),key);persistWalk(alignNurseryPath(key,path),key);}
    walkSelected=-1;
  }catch{walkMessage='無法匯入，請選擇有效的路線草稿';}
  input.value='';refreshWalkPanel();redraw();
};

function rememberWalkLocation(){
  try{localStorage.setItem('cuhk-atlas-editor-location',JSON.stringify([walkActive().id,walkPart]));}catch{}
}
function openWalkEditor(){
  let part=0;
  try{
    const [id,lastPart]=JSON.parse(localStorage.getItem('cuhk-atlas-editor-location')||'[]');
    const index=routes.findIndex(r=>r.id===id);
    if(index>=0){routeIndex=index;if(Number.isInteger(lastPart) && walkPaths(routes[index])[lastPart])part=lastPart;}
  }catch{}
  setMode('route');
  setRouteOptions(walkActive().group);
  walkPart=part;
  toggleWalkEditor(true);
}
window.addEventListener('storage',event=>{
  if(!event.key?.startsWith(walkKey)||!event.newValue)return;
  const key=event.key.slice(walkKey.length);
  try{
    const incoming=JSON.parse(event.newValue);
    if(!validPath(incoming))return;
    if(walkStroke?.key===key)cancelWalkStroke();
    const previous=walkDrafts.get(key);
    if(previous)remember(previous,key);
    walkDrafts.set(key,alignNurseryPath(key,incoming));
    if(mode==='route'){walkSelected=-1;refreshWalkPanel();redraw();}
  }catch{}
});
