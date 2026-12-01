// Outdoor links join only at shared OSM nodes on the same level. An entrance,
// reader or lift symbol never creates a graph connection by proximity.
let pointMode=false, pickSlot=0, picks=[null,null], trip=null, pickNotice='';
const netPoints=footNetwork.points.map(([x,y])=>({x,y,kind:'walk'}));
const adjacency=netPoints.map(()=>[]), links=[];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
for(const [,direction,kind,nodes] of footNetwork.ways){
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1],b=nodes[i],length=distance(netPoints[a],netPoints[b]);
    if(!length)continue;
    const edge={a,b,length,kind,direction};links.push(edge);
    if(direction>=0)adjacency[a].push({to:b,length,kind});
    if(direction<=0)adjacency[b].push({to:a,length,kind});
  }
}
// Keep lower and upper lift landings distinct even when XY is identical.
// Bind to published OSM node IDs only; no nearest-neighbour graph joins.
const anchors=footNetwork.anchors;
const entryNodes={H23A:anchors['2389077300'],H32:anchors['10026093827'],H25:anchors['14080034298']};
function addMappedLift(code,shaft,entry,exit,deck,bend,lowerBend){
  if(entry===undefined||exit===undefined)return;
  const node=p=>{adjacency.push([]);netPoints.push(p);return netPoints.length-1;};
  const join=(a,b,kind,length=distance(netPoints[a],netPoints[b]))=>{
    adjacency[a].push({to:b,kind,length});adjacency[b].push({to:a,kind,length});
  };
  const lower=node({...shaft,kind:'walk',liftCode:code});
  const upper=node({...shaft,kind:'walk',liftCode:code,deck});
  if(lowerBend){const turn=node({...lowerBend,kind:'walk'});join(entry,turn,'walk');join(turn,lower,'walk');}
  else join(entry,lower,'walk');
 join(lower,upper,'lift',Math.max(1,Math.abs(landings(netPoints[upper])[0]-ground(shaft.x,shaft.y))));
  const turn=bend?node({...bend,kind:'walk',deck}):upper;
  if(bend)join(upper,turn,'walk');
  join(turn,exit,'walk');
}
for(const id of ['1502845935','2389077297','14080034298'])if(anchors[id]!==undefined)netPoints[anchors[id]].deck='engineering';
for(const id of ['1986352068','2275708282'])if(anchors[id]!==undefined)netPoints[anchors[id]].deck='lee';
addMappedLift('H32',engineeringLift,entryNodes.H32,anchors['1502845935'],'engineering',engineeringDeck[0]);
addMappedLift('H23A',leeLift,entryNodes.H23A,anchors['1986352068'],'lee');
for(const [code,link] of Object.entries(collegeLinks)){
  entryNodes[code]=anchors[link.lower];
  for(const id of [link.upper,link.end])netPoints[anchors[id]].deck=code;
  addMappedLift(code,link.shaft,entryNodes[code],anchors[link.upper],code,link.bend,link.lowerBend);
}
function snapNode(index){
  if(index===undefined)return null;
  const edge=links.find(e=>e.a===index||e.b===index);
  return edge?{edge,f:edge.a===index?0:1,point:netPoints[index]}:null;
}
function nearestLink(target,positions,limit){
  let best=null;
  for(const edge of links){
    const a=positions[edge.a],b=positions[edge.b],dx=b.x-a.x,dy=b.y-a.y;
    const f=clamp(((target.x-a.x)*dx+(target.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
    const diff=Math.hypot(target.x-a.x-f*dx,target.y-a.y-f*dy);
    if(diff>=limit)continue;
    limit=diff;
    const u=netPoints[edge.a],v=netPoints[edge.b];
    best={edge,f,point:{x:u.x+f*(v.x-u.x),y:u.y+f*(v.y-u.y),kind:'walk',deck:u.deck===v.deck?u.deck:undefined}};
  }
  return best;
}
function outdoorTrip(start,end){
  if(!start||!end)return null;
  const n=netPoints.length,source=n,goal=n+1;
  const extra=new Map();
  function connect(a,to,length,kind){
    if(!extra.has(a))extra.set(a,[]);
    extra.get(a).push({to,length,kind});
  }
  const {edge:s,f:u}=start,{edge:e,f:v}=end;
  if(s.direction<=0||u===0)connect(source,s.a,s.length*u,s.kind);
  if(s.direction>=0||u===1)connect(source,s.b,s.length*(1-u),s.kind);
  if(e.direction>=0||v===0)connect(e.a,goal,e.length*v,e.kind);
  if(e.direction<=0||v===1)connect(e.b,goal,e.length*(1-v),e.kind);
  if(s===e&&((v>=u&&s.direction>=0)||(v<=u&&s.direction<=0)))connect(source,goal,Math.abs(u-v)*s.length,s.kind);
  const best=new Float64Array(n+2).fill(Infinity),previous=new Int32Array(n+2).fill(-1),kinds=[],queue=[source];
  best[source]=0;
  // Small campus graph. The frontier holds only discovered nodes.
  const queued=new Set(queue);
  while(queue.length){
    let min=0;
    for(let i=1;i<queue.length;i++)if(best[queue[i]]<best[queue[min]])min=i;
    const at=queue[min];queue[min]=queue.at(-1);queue.pop();queued.delete(at);
    if(at===goal)break;
    for(const {to,length,kind} of [...(adjacency[at]||[]),...(extra.get(at)||[])]){
      if(best[at]+length>=best[to])continue;
      best[to]=best[at]+length;previous[to]=at;kinds[to]=kind;
      if(!queued.has(to)){queued.add(to);queue.push(to);}
    }
  }
  if(!Number.isFinite(best[goal]))return null;
  const points=[];
  for(let at=goal;at!==-1;at=previous[at]){
    const p=at===source?start.point:at===goal?end.point:netPoints[at];
    points.push({...p,incoming:kinds[at]});
  }
  const path=[];
  for(const p of points.reverse()){
    if(p.incoming==='lift'){
      const low=path.pop(),down=Boolean(low.deck),code=p.liftCode,floor=collegeLinks[code]?.floor||(code==='H23A'?'3F':'9F'),base=collegeLinks[code]?.base||'';
      path.push({x:p.x,y:p.y,kind:'lift',code,down,from:down?floor:base,to:down?base:floor,rise:collegeLinks[code]?.rise||(code==='H23A'?12:32),incoming:low.incoming});
    }else path.push(p);
  }
  return {points:path,length:best[goal],type:'outdoor'};
}
const guideURL='https://www.scu.cuhk.edu.hk/wp-content/uploads/useful-information/Campus-Map-Walking-Routes-Aug-2025.pdf';
const readerURL='https://srsdo.cuhk.edu.hk/en-gb/walk-for-green/how-it-works/';
const engineeringURL='https://www.cse.cuhk.edu.hk/about/visiting-us/';
const greenNote='康本 G/F → 苗圃徑 → 蒙民偉工程學大樓升降機至 9/F → 何善衡工程學大樓 5/F 平台。';
function insideBuilding(b,p){return b.figureShapes.some(s=>insideRing(p.x,p.y,s.ring));}
function curatedTrip(a,b){
  if(!a||!b)return null;
  if([a.code,b.code].sort().join('/')==='H25/H32'){
    const points=engineeringSegment();
    return {points:a.code==='H32'?points:reverseWalk(points),type:'guide',url:engineeringURL,
      note:engineeringLabel};
  }
  for(const [id,stops,note,url] of [
    ['station-shaw',['XMTRN','C39A','H32','H25','H24'],greenNote,engineeringURL],
    ['library-tower',['H3','H23A','XUCWT'],'校方 D 線經李兆基樓北側升降機至 3 樓，過天橋接聯合路。',guideURL],
    ['bfc-library',['H1','H3'],'校方 C 線經大學行政樓階梯。',guideURL]
  ]){
    const i=stops.indexOf(a.code),j=stops.indexOf(b.code);
    if(i<0||j<0||i===j||(id==='station-shaw'&&j<i))continue;
    const route=routes.find(r=>r.id===id),points=walkPaths(route)[0];
    if(points.length<2)continue;
    const at=(code,bldg)=>{
      if(code==='H25'&&id==='station-shaw'){const at=points.findIndex(p=>p.deck==='engineering'&&insideBuilding(bldg,p));if(at>=0)return at;}
      if(code===stops[0])return 0;
      if(code===stops.at(-1))return points.length-1;
      return points.findIndex(p=>p.code===code||insideBuilding(bldg,p));
    };
    const from=at(a.code,a),to=at(b.code,b);
    if(from<0||to<0||Math.sign(to-from)!==Math.sign(j-i))continue;
    const slice=points.slice(Math.min(from,to),Math.max(from,to)+1);
    return {points:to<from?reverseWalk(slice):slice,type:'guide',url,
      note:id==='station-shaw'&&(i>1||j<3)?'沿用大學站至邵逸夫夫人樓手繪稿的相應路段。':note,
      local:walkDrafts.has(partKey(route,0))};
  }
  return null;
}
const plannerPlaces=buildings.filter(b=>b.point&&!b.legacyPeriod&&b.states['2026']&&
  !['construction','planned','historic','removed'].includes(b.states['2026']));
function selectPlannerBuilding(b){
  const [x,y]=b.point,snap=snapNode(entryNodes[b.code])||nearestLink({x,y},netPoints.slice(0,footNetwork.points.length),55);
  acceptPick({b,snap,point:{x,y,kind:'walk'}});
}
let projectedNetwork=[],markerHits=[];
const plannerCodes=['H3','H23A','H25','H32','C39A','H24','XMTRN','XUCWT','H1','H30','U11','U5'];
function pickVisibleReader(x,y){
  const hit=markerHits.findLast(m=>Math.hypot(m.x-x,m.y-y)<=8);
  if(hit){selectPlannerBuilding(hit.b);return true;}
  return false;
}
function selectPlannerRoad(x,y){
  if(!projectedNetwork.length)return;
  const snap=nearestLink({x,y},projectedNetwork,11);
  if(!snap){pickNotice='這裡沒有已繪步行線，請點樓宇或靠近步行線。';refreshPlanner();return;}
  acceptPick({snap,point:snap.point});
}
function acceptPick(p){

  picks[pickSlot]=p;pickSlot=picks[0]?1:0;
  computeTrip();
}
function computeTrip(){
  resetRoutePlayback();
  trip=null;pickNotice='';
  const [a,b]=picks;
  if(a&&b){
    if((a.b&&a.b===b.b)||distance(a.point,b.point)<.5)pickNotice='起點與終點相同，請另選終點。';
    else {
      trip=curatedTrip(a.b,b.b)||outdoorTrip(a.snap,b.snap);
      if(!trip)pickNotice='兩點之間暫無已收錄的連通路線。';
      else if(trip.type==='outdoor'&&trip.length<.5){trip=null;pickNotice='兩點對應同一路網位置，請重新選點。';}
    }
  }
  refreshPlanner();redraw();
}
function drawPlannerGround(project,scale){
  projectedNetwork=netPoints.map(p=>{
    const [x,y]=project([p.x,p.y,landings(p)[0]]);return {x,y};
  });
  ctx.beginPath();
  for(const e of links){
    const a=projectedNetwork[e.a],b=projectedNetwork[e.b];
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
  }
  ctx.strokeStyle='#52776199';ctx.lineWidth=clamp(scale*1.5,1,3);ctx.stroke();
  if(trip)drawWalkLines(project,[trip.points]);
}
function drawPlannerOverlay(project){
  const busy=[];markerHits=[];
  for(const code of plannerCodes){
    const b=plannerPlaces.find(b=>b.code===code);
    if(!b)continue;
    const z=Math.max(ground(...b.point),...b.figureShapes.map(s=>s.z+s.h));
    const [x,y]=project([...b.point,z+1]);
    markerHits.push({x,y,b});dot([x,y],3.5,'#335443');
    label([x,y],buildingName(b),busy,false);
  }
  if(trip)for(const p of trip.points.filter(isTransfer)){
    const [z1,z2]=landings(p),a=project([p.x,p.y,z1]),b=project([p.x,p.y,z2]);
    line([a,b],'#116956',3);label(b,floorLabel(p),busy,false,'#176558');
  }
  picks.forEach((pick,i)=>{
    if(!pick)return;
    const p=trip?trip.points[i?trip.points.length-1:0]:pick.point;
    const pos=project([p.x,p.y,landings(p)[i?1:0]]);
    dot(pos,6,i?'#ac4c25':'#164d40');label(pos,t(i?'終點':'起點'),busy,true);
  });
}
function syncPlannerTabs(){
  $('two-point-panel').hidden=!pointMode;$('route-catalog').hidden=pointMode;
  $('point-pick').setAttribute('aria-pressed',pointMode);$('route-list').setAttribute('aria-pressed',!pointMode);
}
let listLanguage='';
function refreshPlanner(){
  if(!pointMode)return;
  syncPlaybackControls();
  $('map-year').textContent=t('步行');$('map-caption').textContent=t('兩點選路');
  $('branch-key').hidden=true;
  const types=trip?.points.slice(1).map((b,i)=>edgeType(trip.points[i],b))||[];
  $('bridge-key').hidden=!types.includes('bridge');$('stairs-key').hidden=!types.includes('stairs');
  for(const [i,id] of ['pick-a','pick-b'].entries()){
    const p=picks[i],name=p?.b?buildingName(p.b):p?.label?t(p.label):p?t('步行線上的點'):t('請選點');
    $(id).textContent=t(i?'終點':'起點')+' · '+name;$(id).setAttribute('aria-pressed',i===pickSlot);
  }
  $('pick-swap').disabled=!picks.every(Boolean);$('pick-reset').disabled=!picks.some(Boolean);
  if(listLanguage!==language){
    listLanguage=language;
    $('pick-place').replaceChildren(new Option(t('請選點'),''),...plannerPlaces.map(b=>new Option(labelFor(b),b.id)));
    const green=$('green-guide');
    green.replaceChildren(section('p',greenNote),section('p','李兆基樓 3/F 天橋與蒙民偉樓 7/F 是兩個不同的拍卡點。'),
      section('p','龔約翰學生中心的升降機見於 jengmap，服務樓層待核。'),
      external('校方拍卡點',readerURL),document.createTextNode(' · '),external('校方步行圖',guideURL),document.createTextNode(' · '),external('jengmap','https://jengmap.com/'));
  }
  $('pick-place').value='';
  $('pick-status').textContent=pickNotice?t(pickNotice):trip?
    (trip.type==='guide'?t('已有捷徑 · 路線示意'):t('步行路網約 {0} 米',Math.round(trip.length))):
    t(pickSlot?'請點終點。':'請點起點。');
  const evidence=$('pick-evidence');evidence.replaceChildren();
  if(trip?.type==='guide'){
    evidence.append(t(trip.note)+' ',external('路線參考',trip.url));
    if(trip.local)evidence.append(' · '+t('已套用本機描線'));
  }else if(trip){
    const liftExample=picks[0]?.example&&picks[0].example===picks[1]?.example?collegeLinks[picks[0].example]:null;
    if(liftExample)evidence.append(external('路線參考',liftExample.url));
    else evidence.textContent=t('沿已標示可步行的道路計算；樓宇端點取附近道路，入口和室內樓層待核。');
    for(const lift of trip.points.filter(isTransfer))evidence.append(' '+buildingName(walkOwners.get(lift.code))+' '+floorLabel(lift));
  }
}
$('pick-place').onchange=e=>{const b=byId.get(e.target.value);if(b)selectPlannerBuilding(b);};
for(const [i,id] of ['pick-a','pick-b'].entries())$(id).onclick=()=>{pickSlot=i;pickNotice='';refreshPlanner();};
$('pick-reset').onclick=()=>{picks=[null,null];pickSlot=0;computeTrip();};
$('pick-swap').onclick=()=>{picks.reverse();computeTrip();};
$('point-pick').onclick=()=>setMode('route',true);
$('route-list').onclick=()=>setMode('route',false);

$('green-example').onclick=()=>{
  picks=[null,null];pickSlot=0;
  for(const code of ['C39A','H25'])selectPlannerBuilding(plannerPlaces.find(b=>b.code===code));
  Object.assign(view,{...startView,x:1040,y:1250,zoom:3.6});redraw();
};

function focusCollegeLink(code){
  const link=collegeLinks[code];
  leaveExterior();
  if(mode==='route'){
    setMode('route');
    picks=[[link.lower,link.lowLabel],[link.end,link.highLabel]].map(([id,label])=>{
      const snap=snapNode(anchors[id]);return {snap,point:snap.point,label,example:code};
    });
    pickSlot=1;computeTrip();
  }else if(active!==latest)setYear(latest);
  const end=link.bridgeEnd||link.exit;
  Object.assign(view,{x:(link.shaft.x+end.x)/2,y:(link.shaft.y+end.y)/2,zoom:8,tilt:.74,angle:-.22});
  redraw();
}
document.querySelectorAll('[data-connection]').forEach(button=>button.onclick=()=>focusCollegeLink(button.dataset.connection));
