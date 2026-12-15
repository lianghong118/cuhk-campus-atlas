// Outdoor links join only at shared OSM nodes on the same level. An entrance,
// reader or lift symbol never creates a graph connection by proximity.
let pointMode=false, pickSlot=0, picks=[null,null], trip=null, pickNotice='';
// Round 3: by default the walk page routes only on the project's hand-drawn network
// (drawn-network.js, variant "proposed": the drawing plus flagged joins and lift stops).
// ?net=raw uses the drawing alone; ?net=osm the earlier OSM network (walk-network.js, kept as is).
const netMode=(()=>{
  const v=new URLSearchParams(location.search).get('net');
  if(typeof drawnNetwork==='undefined'||v==='osm')return 'osm';
  return v==='raw'?'raw':'proposed';
})();
const usingDrawn=netMode!=='osm';
const activeNetwork=netMode==='proposed'&&drawnNetwork.sha256==='a46b285ee2759e0e'?prepareWalkNetwork(drawnNetwork.proposed):usingDrawn?drawnNetwork[netMode]:footNetwork;
const netPoints=activeNetwork.points.map(([x,y],i)=>({x,y,kind:'walk',...activeNetwork.heights?.[i]}));
const adjacency=netPoints.map(()=>[]), links=[];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
for(const [id,direction,kind,nodes,origin,source,type] of activeNetwork.ways){
  const proposed=origin===2;
  for(let i=1;i<nodes.length;i++){
    const a=nodes[i-1],b=nodes[i],length=distance(netPoints[a],netPoints[b]);
    if(!length)continue;
    const access=source==='access';
    const surveyId=access&&typeof id==='number'?id:undefined;
    const crossing=type===32||type===33||type===6||type===7;
    const uncertainLevel=surveyId&&type===1&&Math.abs(netPoints[a].z-netPoints[b].z)/1.15>Math.max(1,length*.35);
    const segment={length,kind,proposed,surveyId,crossing,uncertainLevel};
    links.push({a,b,direction,access,...segment});
    if(direction>=0)adjacency[a].push({to:b,...segment});
    if(direction<=0)adjacency[b].push({to:a,...segment});
  }
}
// LandsD 150001561 has two XYZ landings but no numbered floors or door data.
// Keep this arc out of the ground snap index and out of the drawn lift inventory.
if(activeNetwork.fokLift){
  const [a,b]=activeNetwork.fokLift;
  for(const [from,to] of [[a,b],[b,a]])adjacency[from].push({to,kind:'lift',length:16,surveyId:150001561});
}
const floorRank=(label,roofRank=99)=>{
  const s=String(label).toUpperCase().replace(/\s/g,'');let m;
  if((m=s.match(/^B(\d*)/)))return -10-(+m[1]||1);
  if((m=s.match(/^LG(\d*)/)))return -(+m[1]||1);
  if(/^UG/.test(s))return .5;if(/^R/.test(s))return roofRank;if(/^G/.test(s))return 0;
  if((m=s.match(/^(\d+)/)))return +m[1];return NaN;
};
// Only connected, explicitly marked doors are selectable. A floor list alone
// (e.g. H34) says nothing about access. Keep these nodes off the road snap index.
const walkEntrances=new Map();
const studentCentreLift=code=>code==='C38'||code==='C41B';
// Drawn lifts: one shaft node per stop floor at the lift position, joined by lift edges.
// Stop points above the lowest floor are lifted to that floor's height.
if(usingDrawn)for(const lift of activeNetwork.lifts){
  if(lift.stops.length<2)continue;
  // R/F is the roof above this lift's highest numbered floor. Its sort order
  // must not turn into a 99-storey shaft in the map or playback.
  const levels=[...lift.floors,...lift.stops.map(s=>s.floor)].map(f=>floorRank(f,NaN)).filter(Number.isFinite);
  const roofRank=Math.max(0,...levels)+1;
  const rank=f=>floorRank(f,roofRank);
  const stops=lift.stops.slice().sort((a,b)=>rank(a.floor)-rank(b.floor));
  const lowRank=rank(stops[0].floor),lowP=netPoints[stops[0].point],lowZ=ground(lowP.x,lowP.y)+.7;
  const h=(+lift.floorHeight||3.5)*1.15,owner=walkOwners.get(lift.code);
  const shafts=stops.map(s=>{
    // At Lee Shau Kee the user attached the 3/F door to United Road on the
    // far side of the mapped footbridge. The shaft, door and road are distinct.
    const door=Array.isArray(s.door)?{x:s.door[0],y:s.door[1]}:null;
    const leeBridge=door&&rank(s.floor)===3&&!s.proposed&&distance(door,leeExit)<15&&distance(netPoints[s.point],unitedRoad)<15;
    const fixed=Number.isFinite(s.mpd);
    const z=fixed?walkAtMpd(s.mpd):leeBridge?leeDeckZ():lowZ+(rank(s.floor)-lowRank)*h;
    if(!fixed&&!leeBridge&&rank(s.floor)>lowRank)netPoints[s.point].z=z;
    netPoints.push({x:lift.x,y:lift.y,kind:'walk',drawnLift:lift.id,floor:s.floor,z,absolute:fixed,code:owner?lift.code:'',name:lift.name,proposedStop:Boolean(s.proposed),
      portLabel:s.label||'',portSide:s.side||'',portRole:s.role||'both'});
    adjacency.push([]);const k=netPoints.length-1;
    // Join outward from the shaft. Only the door-to-bridgehead span is a
    // footbridge. Respect the port direction on every part of its approach.
    const join=(inside,outside,kind)=>{
      const length=Math.max(.5,distance(netPoints[inside],netPoints[outside])),proposed=Boolean(s.proposed);
      if(s.role!=='out')adjacency[outside].push({to:inside,length,kind,proposed});
      if(s.role!=='in')adjacency[inside].push({to:outside,length,kind,proposed});
    };
    const waypoint=(point,elevation=z)=>{
      const index=netPoints.push({...point,kind:'walk',z:elevation,absolute:fixed,deck:leeBridge?'lee':undefined})-1;
      adjacency.push([]);
      return index;
    };
    let landing=k;
    if(door){
      landing=waypoint(door);
      if(owner){
        const port={id:lift.id+'-'+landing,code:lift.code,shaft:k,node:landing,lift:lift.id,
          floor:s.floor,label:s.label,side:s.side,role:s.role||'both',proposed:Boolean(s.proposed),
          estimated:Boolean(s.estimatedDoor)};
        netPoints[landing].doorFloor=s.floor;
        if(!walkEntrances.has(lift.code))walkEntrances.set(lift.code,[]);
        walkEntrances.get(lift.code).push(port);
      }
      join(k,landing,'walk');
      if(leeBridge){
        const bridgehead=fixed?waypoint({x:498.703,y:934.234},walkAtMpd(127.719)):waypoint(unitedRoad);
        if(activeNetwork.fixedAnchors)activeNetwork.fixedAnchors['1986352068']=landing;
        if(activeNetwork.crossings)activeNetwork.crossings.lee=[landing,bridgehead];
        join(landing,bridgehead,'bridge');
        landing=bridgehead;
      }
    }
    join(landing,s.point,'walk');
    return k;
  });
  for(const a of shafts)for(const b of shafts)if(a!==b&&netPoints[a].floor!==netPoints[b].floor&&netPoints[a].portRole!=='out'&&netPoints[b].portRole!=='in')
    adjacency[a].push({to:b,kind:'lift',length:Math.max(1,Math.abs(netPoints[a].z-netPoints[b].z)/1.15),
      centreAscent:studentCentreLift(lift.code)&&rank(netPoints[a].floor)<rank(netPoints[b].floor)});
}
// Keep lower and upper lift landings distinct even when XY is identical.
// Bind to published OSM node IDs only; no nearest-neighbour graph joins.
// On the drawn network the named OSM anchors resolve to the nearest drawn point within 15 m, if any.
const anchors=usingDrawn?(()=>{
  const out={};
  for(const [id,i] of Object.entries(footNetwork.anchors)){
    const [x,y]=footNetwork.points[i];let best=-1,bd=15;
    activeNetwork.points.forEach(([px,py],k)=>{const d=Math.hypot(px-x,py-y);if(d<bd){bd=d;best=k;}});
    if(best>=0)out[id]=best;
  }
  return {...out,...activeNetwork.fixedAnchors};
})():footNetwork.anchors;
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
// The hard-coded lifts belong to the OSM network only; the drawn network uses the user's lifts.
if(!usingDrawn){
  for(const id of ['1502845935','2389077297','14080034298'])if(anchors[id]!==undefined)netPoints[anchors[id]].deck='engineering';
  for(const id of ['1986352068','2275708282'])if(anchors[id]!==undefined)netPoints[anchors[id]].deck='lee';
  addMappedLift('H32',engineeringLift,entryNodes.H32,anchors['1502845935'],'engineering',engineeringDeck[0]);
  addMappedLift('H23A',leeLift,entryNodes.H23A,anchors['1986352068'],'lee');
}
for(const [code,link] of Object.entries(collegeLinks)){
  entryNodes[code]=anchors[link.lower];
  if(usingDrawn)continue;
  for(const id of [link.upper,link.end])netPoints[anchors[id]].deck=code;
  addMappedLift(code,link.shaft,entryNodes[code],anchors[link.upper],code,link.bend,link.lowerBend);
}
// Test endpoints are defined by OSM node IDs. On the drawn network they snap to the nearest drawn line within 30 m.
function anchorSnap(id){
  const fixed=activeNetwork.fixedAnchors?.[id];
  if(fixed!==undefined)return vertexSnap(fixed);
  if(!usingDrawn)return snapNode(anchors[id]);
  const i=footNetwork.anchors[id];if(i===undefined)return null;
  const [x,y]=footNetwork.points[i];return nearestLink({x,y},groundLinks,30);
}
function anchorPick(id,extra){
  const snap=anchorSnap(id),i=footNetwork.anchors[id],[x,y]=i===undefined?[0,0]:footNetwork.points[i];
  return {snap,point:snap?.point||{x,y,kind:'walk'},...extra};
}
function vertexSnap(index){
  return {edge:{a:index,b:index,direction:0,kind:'walk',length:0},f:0,point:netPoints[index]};
}
function snapNode(index){
  if(index===undefined)return null;
  const edge=links.find(e=>e.a===index||e.b===index);
  return edge?{edge,f:edge.a===index?0:1,point:netPoints[index]}:null;
}
function walkSnapPoint(edge,f){
  const u=netPoints[edge.a],v=netPoints[edge.b];
  if(f<=1e-7)return {...u};
  if(f>=1-1e-7)return {...v};
  const p={x:u.x+f*(v.x-u.x),y:u.y+f*(v.y-u.y),kind:'walk',deck:u.deck===v.deck?u.deck:undefined};
  if(Number.isFinite(u.z)&&Number.isFinite(v.z)){
    p.z=u.z+f*(v.z-u.z);p.absolute=Boolean(u.absolute&&v.absolute);
    if(u.survey&&v.survey)p.survey=true;
  }
  return p;
}
function nearestLink(target,positions,limit){
  let best=null;
  for(const edge of links){
    // Supplemental branches are explicit choices. Never redirect an unrelated
    // building, reader, demo or old anchor onto one by XY proximity.
    if(edge.access&&positions===groundLinks)continue;
    const a=positions[edge.a],b=positions[edge.b],dx=b.x-a.x,dy=b.y-a.y;
    const f=clamp(((target.x-a.x)*dx+(target.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
    const diff=Math.hypot(target.x-a.x-f*dx,target.y-a.y-f*dy);
    if(diff>=limit)continue;
    limit=diff;
    best={edge,f,point:walkSnapPoint(edge,f)};
  }
  return best;
}
// Round 4: edges are weighed in seconds, following the weights read from jengmap's public bundle
// (walk 1.25 m/s + 0.9 s per metre up + 0.3 s per metre down; stairs 1 m/s + 0.55 s per 0.16 m step;
// lift 45 s + 0.6 s per metre), plus an uphill penalty of 8 s per metre climbed on foot so that,
// where a lift chain exists, uphill trips prefer it over a long climb. Distances are reported separately.
const UPHILL_PENALTY=8,LIFT_WAIT_COST=45;
const nodeHeight=i=>{const p=netPoints[i];return (Number.isFinite(p.z)?p.z:ground(p.x,p.y))/1.15;};
function edgeCost(from,to,kind,length){
  const dz=nodeHeight(to)-nodeHeight(from),up=Math.max(0,dz),down=Math.max(0,-dz);
  if(kind==='lift')return LIFT_WAIT_COST+Math.abs(dz)*.6;
  if(kind==='bridge'||kind==='covered')return length/1.25;
  if(kind==='stairs')return length+Math.abs(dz)/.16*.55+up*UPHILL_PENALTY;
  return length/1.25+up*(.9+UPHILL_PENALTY)+down*.3;
}
adjacency.forEach((edges,from)=>edges.forEach(e=>{e.cost=edgeCost(from,e.to,e.kind,e.length);}));
function outdoorTrip(start,end,options={}){
  if(!start||!end)return null;
  const n=netPoints.length,source=n,goal=n+1;
  // Selecting two landings of one shaft requests an indoor transfer. A
  // forbidden exit must not turn into a long outdoor loop to the same door.
  const aDoor=start.port,bDoor=end.port;
  const indoor=aDoor&&bDoor&&aDoor.lift===bDoor.lift&&aDoor.floor!==bDoor.floor;
  if(indoor&&(aDoor.role==='out'||bDoor.role==='in'))return null;
  const indoorNodes=indoor&&new Set([aDoor.node,aDoor.shaft,bDoor.shaft,bDoor.node]);
  // For an uphill journey, favour riding the two student-centre lifts over
  // walking around their landings. Waive only their boarding penalty in the
  // search score. A distant lift still incurs its actual approach and ride.
  const endpointHeight=s=>s.port||s.point.survey?s.point.z:ground(s.point.x,s.point.y);
  const uphill=endpointHeight(end)>endpointHeight(start);
  const extra=new Map();
  function connect(a,to,length,edge){
    if(!extra.has(a))extra.set(a,[]);
    extra.get(a).push({to,length,kind:edge.kind,cost:length/1.25,proposed:length>0&&edge.proposed,
      surveyId:length>0?edge.surveyId:undefined,crossing:edge.crossing,uncertainLevel:edge.uncertainLevel});
  }
  const {edge:s,f:u}=start,{edge:e,f:v}=end;
  if(s.direction<=0||u===0)connect(source,s.a,s.length*u,s);
  if(s.direction>=0||u===1)connect(source,s.b,s.length*(1-u),s);
  if(e.direction>=0||v===0)connect(e.a,goal,e.length*v,e);
  if(e.direction<=0||v===1)connect(e.b,goal,e.length*(1-v),e);
  if(s===e&&((v>=u&&s.direction>=0)||(v<=u&&s.direction<=0)))connect(source,goal,Math.abs(u-v)*s.length,s);
  // A visit to the same node before and after a required ride represents two
  // different states. Only an actual lift edge advances the itinerary.
  const required=options.rides,span=n+2,finish=goal+span*(required?.length||0);
  const best=new Float64Array(span*((required?.length||0)+1)).fill(Infinity),previous=new Int32Array(best.length).fill(-1),kinds=[],flags=[],survey=[],queue=[source];
  best[source]=0;
  // Small campus graph. The frontier holds only discovered nodes.
  const queued=new Set(queue);
  while(queue.length){
    let min=0;
    for(let i=1;i<queue.length;i++)if(best[queue[i]]<best[queue[min]])min=i;
    const state=queue[min];queue[min]=queue.at(-1);queue.pop();queued.delete(state);
    if(state===finish)break;
    const at=state%span,stage=Math.floor(state/span);
    for(const {to,cost,kind,proposed,centreAscent,surveyId,crossing,uncertainLevel} of [...(adjacency[at]||[]),...(extra.get(at)||[])]){
      if(indoorNodes&&to<n&&!indoorNodes.has(to))continue;
      if(options.noLift&&kind==='lift')continue;
      if(options.drawnOnly&&proposed)continue;
      let nextStage=stage;
      if(required&&kind==='lift'){
        const ride=required[stage],entry=netPoints[at],exit=netPoints[to];
        if(!ride||entry.code!==ride.code||exit.code!==ride.code||entry.portRole==='out'||exit.portRole==='in')continue;
        if((ride.from&&!ride.from.includes(entry.floor))||(ride.to&&ride.to!==exit.floor))continue;
        if(ride.down?floorRank(exit.floor)>=floorRank(entry.floor):floorRank(exit.floor)<=floorRank(entry.floor))continue;
        nextStage++;
      }
      const next=to+span*nextStage;
      const score=best[state]+cost-(uphill&&centreAscent?LIFT_WAIT_COST:0);
      if(score>=best[next])continue;
      best[next]=score;previous[next]=state;kinds[next]=kind;flags[next]=proposed;
      survey[next]=surveyId?{surveyId,crossing,uncertainLevel}:undefined;
      if(!queued.has(next)){queued.add(next);queue.push(next);}
    }
  }
  if(!Number.isFinite(best[finish]))return null;
  const points=[];
  for(let state=finish;state!==-1;state=previous[state]){
    const at=state%span;
    // The synthetic endpoint duplicates its door node. Keep the real node
    // and its incoming edge (including any inferred connection) only once.
    if((at===source&&aDoor)||(at===goal&&bDoor))continue;
    const p=at===source?start.point:at===goal?end.point:netPoints[at];
    points.push({...p,...survey[state],incoming:kinds[state],viaProposed:Boolean(flags[state])});
  }
  const path=[];
  for(const p of points.reverse()){
    if(p.incoming==='lift'&&p.surveyId===150001561){
      // The two recorded endpoints differ by 0.87 m in plan. Preserve them
      // and use the midpoint only for drawing the vertical part of the ride.
      const start=path.at(-1),down=p.z<start.z;
      path.push({kind:'lift',code:'H40A',surveyId:p.surveyId,down,absolute:true,
        from:down?'156.3 mPD':'140.3 mPD',to:down?'140.3 mPD':'156.3 mPD',
        x:(start.x+p.x)/2,y:(start.y+p.y)/2,z:[start.z,p.z],rise:16,incoming:'walk'},
        {...p,incoming:'walk'});
    }else if(p.incoming==='lift'&&p.drawnLift){
      const low=path.pop(),down=floorRank(p.floor)<floorRank(low.floor),lowZ=low.shaftZ??low.z;
      path.push({x:p.x,y:p.y,kind:'lift',code:p.code,name:p.name,drawn:true,absolute:p.absolute&&low.absolute,down,from:low.floor,to:p.floor,
        rise:Math.max(1,Math.abs(p.z-lowZ)/1.15),z:[lowZ,p.z],incoming:low.incoming,proposed:p.proposedStop||low.proposedStop,
        entry:{label:low.portLabel,side:low.portSide,role:low.portRole},exit:{label:p.portLabel,side:p.portSide,role:p.portRole}});
    }else if(p.drawnLift)path.push({...p,kind:'walk'});
    else if(p.incoming==='lift'){
      const low=path.pop(),down=Boolean(low.deck),code=p.liftCode,floor=collegeLinks[code]?.floor||(code==='H23A'?'3F':'9F'),base=collegeLinks[code]?.base||(code==='H32'?'G/F':'');
      path.push({x:p.x,y:p.y,kind:'lift',code,down,from:down?floor:base,to:down?base:floor,rise:collegeLinks[code]?.rise||(code==='H23A'?12:32),incoming:low.incoming});
    }else path.push(p);
  }
  if(activeNetwork.approaches)alignSurveyJunctions(path);
  const proposed=path.filter(p=>p.viaProposed||p.proposed).length;
  let length=0;for(let i=1;i<path.length;i++)length+=distance(path[i-1],path[i]);
  const waivedRides=uphill?path.filter(p=>isTransfer(p)&&studentCentreLift(p.code)&&!p.down).length:0;
  return {points:path,length,seconds:best[finish]+waivedRides*LIFT_WAIT_COST,type:'outdoor',proposed};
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
const plannerPlaces=buildings.filter(b=>b.point&&!b.referenceSite&&!b.legacyPeriod&&b.states['2026']&&
  !['construction','planned','historic','removed'].includes(b.states['2026']));
const groundLinks=netPoints.slice(0,activeNetwork.points.length);
// A building point may sit nearest to a short isolated stub. Within the same radius, prefer a
// path that belongs to a larger connected piece of the network (another door or approach).
function buildingSnap(b){
  const [x,y]=b.point,near=nearestLink({x,y},groundLinks,55);
  if(!near||componentSize(near.edge.a)>=40)return near;
  let best=null,limit=55;
  for(const edge of links){
    if(edge.access||componentSize(edge.a)<40)continue;
    const hit=nearestLinkOn(edge,{x,y},limit);
    if(hit){best=hit;limit=hit.d;}
  }
  return best||near;
}
function nearestLinkOn(edge,target,limit){
  const a=groundLinks[edge.a],b=groundLinks[edge.b];
  if(!a||!b)return null;
  const dx=b.x-a.x,dy=b.y-a.y,f=clamp(((target.x-a.x)*dx+(target.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  const d=Math.hypot(target.x-a.x-f*dx,target.y-a.y-f*dy);
  if(d>=limit)return null;
  return {edge,f,d,point:walkSnapPoint(edge,f)};
}
function plannerBuildingPick(b,port=walkEntrances.get(b.code)?.[0]){
  if(port){
    const snap={...vertexSnap(port.node),port};
    return {b,port,snap,point:snap.point};
  }
  const approach=activeNetwork.approaches?.[b.code];
  if(approach!=null){
    const snap=vertexSnap(approach),[x,y]=b.point;
    const offset=distance({x,y},snap.point);
    if(offset<=55)return {b,snap,point:snap.point,approach:true,offset:Math.round(offset)};
  }
  // Without a surveyed door the building pin is a distance reference only.
  const [x,y]=b.point,snap=snapNode(entryNodes[b.code])||buildingSnap(b);
  return {b,snap,point:{x,y,kind:'walk'}};
}
function selectPlannerBuilding(b){
  acceptPick(plannerBuildingPick(b));
}
// Upper-floor readers bind to the deck node of their building's mapped connection.
const readerAnchors={4:'14080034298',5:'13674323070',6:'1986352068'};
function readerPick(r){
  const id=readerAnchors[r.n];
  const snap=(id&&anchorSnap(id))||nearestLink(r,groundLinks,60);
  return {reader:r,b:walkOwners.get(r.code)||null,snap,point:snap?.point||{x:r.x,y:r.y,kind:'walk'}};
}
let projectedNetwork=[],markerHits=[],greenRoute=null,tripGap=null,greenCheck=null;
const plannerCodes=['H3','H23A','H25','H32','C39A','H24','XMTRN','XUCWT','H1','H30','U11','U5'];
function pickVisibleReader(x,y){
  const hit=markerHits.findLast(m=>Math.hypot(m.x-x,m.y-y)<=(m.reader?10:8));
  if(!hit)return false;
  if(hit.reader)acceptPick(readerPick(hit.reader));else selectPlannerBuilding(hit.b);
  return true;
}
function selectPlannerRoad(x,y){
  if(!projectedNetwork.length)return;
  const snap=nearestLink({x,y},projectedNetwork,11);
  if(!snap){pickNotice='這裡沒有已繪步行線，請點樓宇或靠近步行線。';refreshPlanner();return;}
  acceptPick({snap,point:snap.point});
}
function acceptPick(p,keepGreen=false){
  if(!keepGreen){greenRoute=null;$('green-route').value='';}
  picks[pickSlot]=p;pickSlot=picks[0]?1:0;
  computeTrip();
}
function computeTrip(){
  resetRoutePlayback();
  trip=null;pickNotice='';tripGap=null;greenCheck=null;
  const [a,b]=picks;
  if(a&&b){
    const same=a.port&&b.port?a.port===b.port:
      (a.b&&a.b===b.b&&!a.reader&&!b.reader&&!a.link&&!b.link)||distance(a.point,b.point)<.5;
    if(same)pickNotice='起點與終點相同，請另選終點。';
    else if(!a.snap||!b.snap)pickNotice=!a.snap?'起點附近未標步道。試選附近的路口。':'終點附近未標步道。試選附近的路口。';
    else {
      trip=(usingDrawn?null:curatedTrip(a.b,b.b))||outdoorTrip(a.snap,b.snap);
      if(!trip){
        tripGap=networkGap(a.snap,b.snap);
        pickNotice=tripGap?.oneWay?'這個方向受單向路段限制。試選其他入口。':'兩點之間暫無已收錄的連通路線。';
      }
      else if(trip.type==='outdoor'&&trip.length<.5&&!trip.points.some(isTransfer)){trip=null;pickNotice='兩點對應同一路網位置，請重新選點。';}
    }
    tripOptions=trip?routeOptions(a,b,trip):[];chosenOption=0;
    if(tripOptions[0]?.trip)trip=tripOptions[0].trip;
    if(trip&&greenRoute)greenCheck=compareGreen(trip.points,greenRoute.line);
  }else tripOptions=[];
  refreshPlanner();redraw();
}
// Round 4: alternatives side by side. Named uphill alternatives follow the lift chains described by
// the community guide at cuhk-shortcut-finder.lovable.app (reference only), but are computed on the
// drawn network; when a lift in the chain is not drawn or not linked, the option lists what is missing.
let tripOptions=[],chosenOption=0;
const uphillAlternatives=[
  {id:'erb',name:'經苗圃徑 → 蒙民偉工程學大樓升降機（9/F 天橋）',lifts:['H32'],
    need:{H32:'蒙民偉工程學大樓升降機（G/F → 9/F）'}},
  {id:'yia',name:'經康本／伍何曼原樓 → 苗圃徑 → 蒙民偉工程學大樓升降機',lifts:['C39B','H32'],
    need:{C39B:'伍何曼原樓升降機（G/F → 5/F，或康本扶手電梯）',H32:'蒙民偉工程學大樓升降機（G/F → 9/F）'}},
  {id:'pwl',name:'經龐萬倫及龔約翰學生中心升降機',lifts:['C38','C41B','H32'],
    need:{C38:'龐萬倫學生中心升降機（G/F → 4/F）',C41B:'龔約翰學生中心升降機（LG5/F → LG1/F）',H32:'蒙民偉工程學大樓升降機（G/F → 9/F）'}},
  {id:'pmh',name:'經五旬節會樓低座升降機（往科學館）',lifts:['C34B'],
    need:{C34B:'五旬節會樓低座升降機（G/F → 4/F）'}}
];
const classRides=[
  {code:'C38',from:['G/F'],to:'4/F'},
  {code:'C41B',from:['LG5/F'],to:'LG1/F'},
  {code:'H32',from:['G/F'],to:'9/F'},
  {code:'H24',from:['LG/F','LG1/F'],to:'R/F'}
];
const reverseClassRides=classRides.slice().reverse().map(r=>({
  code:r.code,from:[r.to],down:true,
  to:r.from.find(f=>liftByCode(r.code)?.stops.some(s=>s.floor===f))||r.from[0]
}));
const classRouteName='新生路線 · 四部升降機';
const pathKey=t=>t.points.map(p=>[p.x,p.y,p.kind,p.incoming,p.code,p.from,p.to].join(',')).join(';');
function liftByCode(code){return usingDrawn?activeNetwork.lifts.find(l=>l.code===code):null;}
function viaLifts(a,b,codes){
  const rides=codes.map(code=>classRides.find(r=>r.code===code)||{code});
  return outdoorTrip(a.snap,b.snap,{rides});
}
function usesLeeFootbridge(trip){
  return trip.points.some((p,i)=>p.deck==='lee'&&p.incoming==='bridge'&&trip.points[i-1]?.deck==='lee');
}
// The uphill passage and the two hand-drawn approaches have two common
// pedestrian junctions. Join only at those crossings, within the rounding and
// smoothing tolerance. A future edit that removes either approach disables it.
function isStationToNewAsia(a,b){
  if(netMode!=='proposed')return false;
  const near=(pick,place)=>distance(pick.point,{x:place.point[0],y:place.point[1]})<=65;
  const station=plannerPlaces.find(place=>place.code==='XMTRN');
  if(a.b?a.b.code!=='XMTRN':!near(a,station))return false;
  const atCollege=place=>atlasData.areas[place.area]==='新亞書院'||place.code==='XNAWT';
  if(b.crossing||b.approach)return false;
  if(b.link?.id==='mmw-7f'||(b.port?.code==='H30'&&b.port.floor==='7/F'))return true;
  return b.b?atCollege(b.b):plannerPlaces.some(place=>atCollege(place)&&near(b,place));
}
function viaYasumoto(a,b,stairs=false){
  const corridor=[];
  const ids=stairs?yasumotoPassage.stairs:yasumotoPassage.escalators;
  for(const id of ids){
    const [type,...xyz]=yasumotoPassage.segments[Math.abs(id)];
    if(id<0)xyz.reverse();
    for(const [x,y,elevation] of xyz){
      if(corridor.length&&corridor.at(-1).x===x&&corridor.at(-1).y===y)continue;
      const incoming=type===8?'escalator':type===12?'stairs':'walk';
      corridor.push({x,y,z:elevation*1.15+.7,kind:'walk',incoming,yasumoto:true,absolute:true});
    }
  }
  const lower=nearestLink(corridor[0],groundLinks,2),upper=nearestLink(corridor.at(-1),groundLinks,2);
  if(!lower||!upper||lower.edge.kind!=='walk'||upper.edge.kind!=='walk')return null;
  const approach=outdoorTrip(a.snap,lower,{noLift:true}),onward=outdoorTrip(upper,b.snap,{noLift:stairs});
  if(!approach||!onward)return null;
  // Endpoints are two verified crossings. Keep the surveyed elevation here
  // instead of replaying a second, near-zero-length vertical ground snap.
  const points=[...approach.points.slice(0,-1),...corridor,...onward.points.slice(1)];
  const length=points.slice(1).reduce((sum,p,i)=>sum+distance(points[i],p),0);
  return {points,length,type:'outdoor',yasumoto:stairs?'stairs':'escalators',proposed:approach.proposed+onward.proposed};
}
function pondLibraryTrip(a,b,base){
  if(netMode!=='proposed'||!base||base.type!=='outdoor'||base.proposed||
    a.reader||b.reader||a.link||b.link||base.points.some(p=>isTransfer(p)||p.incoming&&p.incoming!=='walk'))return null;
  const reverse=a.b?.code==='C11';
  if((reverse?b:a).b?.code==='C11'||(reverse?a:b).b?.code!=='C11')return null;
  const station=(reverse?b:a).b?.code;
  if(station!=='XMTRN'&&station!=='XMTRW')return null;
  return pondApproach(base,reverse,station);
}
// Reuse the verified node chain in the four-lift demo up to the existing
// PWL approach. No edits to the underlying drawing, lift doors or levels.
function pondApproach(base,reverse,station,join=-1){
  const north=station==='XMTRN',points=[];
  const point=k=>{const xy=footNetwork.points[k];return xy&&{x:xy[0],y:xy[1],kind:'walk'};};
  const way=id=>footNetwork.ways.find(w=>w[0]===id&&w[1]===0&&w[2]==='walk')?.[3];
  // Reuse actual bidirectional node chains. Reject a broken chain, a one-way
  // replacement or a changed input, without introducing a new junction.
  let at;
  const leg=(id,first,last)=>{
    const nodes=way(id),i=nodes?.indexOf(first)??-1,j=nodes?.indexOf(last)??-1;
    if(i<0||j<0||i===j||(at!=null&&at!==first))return false;
    const sign=i<j?1:-1;
    if(!points.length)points.push(point(first));
    for(let k=i;k!==j;k+=sign){
      // The 48 m unsegmented OSM chord in front of C12 cuts to the road.
      // Keep both endpoints and shape the centre of its available sidewalk
      // between the C12 exterior and Pond Crescent. Intermediate XY estimated.
      if(id===923320395&&nodes[k]===2165&&nodes[k+sign]===2164){
        if(distance(point(2165),{x:1118.48,y:1341.12})>.02||distance(point(2164),{x:1070.16,y:1335.39})>.02)return false;
        for(const [x,y] of [[1113.2,1339.56],[1102.5,1338.03],[1095,1337.13],[1091.8,1336.76],[1081.2,1335.84],[1075,1335.55]])
          points.push({x,y,kind:'walk',incoming:'walk',sidewalkEstimate:true});
      }
      points.push({...point(nodes[k+sign]),incoming:'walk',pavementWay:id});
    }
    at=last;return true;
  };
  if(north){
    // 1442185703 unmarked crossing; 923320387 uncontrolled crossing. Neither
    // is a verified zebra. No station-centroid chord, no added road crossing.
    if(!leg(1442185703,1442,3672)||!leg(1442185702,3672,2143)||
       !leg(923320387,2143,2141)||!leg(923320418,2141,2146))return null;
  }else{
    const [id,start,end]=[923320414,1673,2326];
    const nodes=way(id);
    if(!nodes||nodes.indexOf(start)<0||Math.abs(nodes.indexOf(start)-nodes.indexOf(end))!==1)return null;
    const path=reverse?reverseWalk(base.points):base.points;
    const u=point(start),v=point(end);
    if(!u||!v)return null;
    const ex=v.x-u.x,ey=v.y-u.y;
    for(let k=1;k<path.length;k++){
      const p=path[k-1],q=path[k],dx=q.x-p.x,dy=q.y-p.y;
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-7)continue;
      const f=((u.x-p.x)*ey-(u.y-p.y)*ex)/det;
      const g=((u.x-p.x)*dy-(u.y-p.y)*dx)/det;
      if(f<=0||f>=1||g<0||g>=1)continue;
      points.push(...path.slice(0,k),{x:p.x+f*dx,y:p.y+f*dy,kind:'walk',incoming:'walk'},
        {...v,incoming:'walk',pavementWay:id});
      at=end;break;
    }
    if(at!==end||!leg(id,end,2194)||!leg(923320405,2194,2192)||!leg(923320406,2192,584))return null;
  }
  if(join>=0){
    if(!leg(923320395,2146,2162))return null;
    const a=point(2162),b=point(1296),p=base.points[join];
    const t=(p.x-a.x)/(b.x-a.x),y=a.y+t*(b.y-a.y);
    if(!(t>0&&t<1&&Math.abs(p.y-y)<1.5))return null;
    points.push({x:p.x,y,kind:'walk',incoming:'walk',sidewalkEstimate:true},
      {...p,sidewalkEstimate:true},...base.points.slice(join+1));
    const length=points.slice(1).reduce((sum,p,i)=>sum+distance(points[i],p),0);
    return {...base,points,length,seconds:base.seconds+(length-base.length)/1.32,pondPavement:true};
  }
  if(!leg(923320395,north?2146:584,2155)||!leg(1561388756,2155,3790))return null;
  const route=reverse?reverseWalk(points):points;
  const length=route.slice(1).reduce((sum,p,i)=>sum+distance(route[i],p),0);
  return {type:'outdoor',points:route,length,proposed:0,pondPavement:true};
}
function withPondApproach(a,trip){
  if(netMode!=='proposed'||a.b?.code!=='XMTRN'||a.reader||a.link||!trip)return trip;
  const join=trip.points.findIndex(p=>p.deck==='pwl-approach'&&p.x===1054.31&&p.y===1335.2);
  if(join<1||trip.points.slice(0,join).some(p=>isTransfer(p)||p.viaProposed||p.incoming&&p.incoming!=='walk'))return trip;
  return pondApproach(trip,false,'XMTRN',join)||trip;
}
function routeOptions(a,b,base){
  // Uphill campus detours are not alternatives to a selected indoor ride.
  if(a.port&&a.port.lift===b.port?.lift)return [{id:'best',name:t('升降機'),trip:base,alias:[]}];
  const pond=pondLibraryTrip(a,b,base);
  if(pond)return [{id:'best',name:walkText('經池旁路行人路','经池旁路人行道','Pond Crescent pavement'),trip:pond,alias:[]}];
  const options=[];
  const reverseClass=a.b?.code==='H3'&&b.b?.code==='XMTRN';
  if(usingDrawn&&(reverseClass||(a.b?.code==='XMTRN'&&b.b?.code==='H3'))&&!a.reader&&!b.reader){
    const sequence=reverseClass?reverseClassRides:classRides;
    const ride=outdoorTrip(a.snap,b.snap,{rides:sequence,drawnOnly:true})||
      (netMode==='proposed'&&outdoorTrip(a.snap,b.snap,{rides:sequence}));
    if(ride){
      ride.classDemo=true;ride.downhillDemo=reverseClass;
      const join=ride.points.findIndex(p=>p.viaProposed),lastLift=ride.points.findLastIndex(isTransfer);
      if(ride.proposed===1&&join>lastLift){
        ride.shortLibraryJoin=Math.round(distance(ride.points[join-1],ride.points[join]))===1;
      }
      options.push({id:'class',name:classRouteName,trip:ride});
    }
    else {
      const inOnly=reverseClass&&liftByCode('H32')?.stops.some(s=>s.floor==='G/F'&&s.role==='in');
      options.push({id:'class',name:classRouteName,missing:[inOnly?
        walkText('手繪圖把蒙民偉工程學大樓 G/F 標為只入。下山請選其他路線。',
          '手绘图把蒙民伟工程学大楼 G/F 标为只入。下山请选其他路线。',
          'The drawing marks the G/F door of William M.W. Mong Engineering Building as entry only. Choose another downhill route.'):'經這些升降機的路段在手繪路網中未接通']});
    }
  }
  // Station-side lift chains would send a library-to-United College walk
  // back down the hill. Show the local route and its walking alternative.
  const libraryEnd=a.b?.code==='H3'?b:b.b?.code==='H3'?a:null;
  const libraryUnited=libraryEnd&&(atlasData.areas[libraryEnd.b?.area]==='聯合書院'||libraryEnd.link?.id==='united-road');
  const stationToNewAsia=isStationToNewAsia(a,b);
  if(stationToNewAsia)base=viaYasumoto(a,b)||base;
  const viaLee=libraryUnited&&usesLeeFootbridge(base);
  const rides=base.points.filter(isTransfer);
  const viaCentres=rides.some((ride,i)=>ride.code==='C38'&&!ride.down&&rides[i+1]?.code==='C41B'&&!rides[i+1].down);
  const downhill=(a.port||a.approach||a.crossing||b.port||b.approach||b.crossing)&&
    landings(a.snap.point)[0]-landings(b.snap.point)[0]>10;
  const bestName=reverseClass||downhill?walkText('推薦 · 下山路線','推荐 · 下山路线','Recommended downhill route'):base.yasumoto?'推薦 · 經康本學園往新亞':viaLee?'推薦 · 李兆基樓升降機及 3/F 天橋':viaCentres?'推薦 · 龐萬倫及龔約翰學生中心升降機':'推薦（上山優先升降機）';
  options.push({id:'best',name:bestName,trip:base});
  const foot=(stationToNewAsia&&viaYasumoto(a,b,true))||outdoorTrip(a.snap,b.snap,{noLift:true});
  if(foot)options.push({id:'foot',name:'全程步行（不乘升降機）',trip:foot});
  // Forced campus-wide lift chains can run straight past an explicitly
  // selected door and double back. Keep the best and no-lift routes there.
  if(usingDrawn&&base.type==='outdoor'&&!libraryUnited&&!base.yasumoto&&!a.port&&!b.port&&!a.approach&&!b.approach&&!a.crossing&&!b.crossing){
    const climb=(ground(b.point.x,b.point.y)-ground(a.point.x,a.point.y))/1.15;
    if(climb>=20)for(const alt of uphillAlternatives){
      const missing=alt.lifts.filter(code=>{const l=liftByCode(code);return !l||l.stops.length<2;})
        .map(code=>{const l=liftByCode(code);return alt.need[code]+(l?'：已畫但未接駁各層':'：未畫');});
      if(missing.length){options.push({id:alt.id,name:alt.name,missing});continue;}
      const t=viaLifts(a,b,alt.lifts);
      options.push(t?{id:alt.id,name:alt.name,trip:t}:{id:alt.id,name:alt.name,missing:['經這些升降機的路段在手繪路網中未接通']});
    }
  }
  // Identical paths are shown once, under the first name.
  const seen=new Map();
  const unique=options.filter(o=>{
    if(!o.trip)return true;
    o.trip=withPondApproach(a,o.trip);
    const k=pathKey(o.trip),existing=seen.get(k);
    if(existing){
      const centresAlreadyNamed=viaCentres&&existing.id==='best'&&o.id==='pwl';
      if(!existing.trip.classDemo&&!centresAlreadyNamed)existing.alias.push(o.name);
      return false;
    }
    o.alias=[];seen.set(k,o);return true;
  });
  return [...unique.filter(o=>o.trip),...unique.filter(o=>!o.trip)];
}
function chooseOption(i){
  const o=tripOptions[i];if(!o?.trip)return;
  chosenOption=i;trip=o.trip;resetRoutePlayback();
  if(greenRoute)greenCheck=compareGreen(trip.points,greenRoute.line);
  refreshPlanner();redraw();
}
// Compare only computed, directional alternatives. Unknown stairs and
// missing links cannot be used to certify a step-free or accessible route.
function preferredTrip(options,metric){
  if(!['stairs','walk','climb','lifts'].includes(metric))return -1;
  let best=-1,value=Infinity,metres=Infinity;
  options.forEach(({trip:candidate},i)=>{
    if(!candidate)return;
    const s=walkSummary(candidate.points);
    if(s[metric]<value||s[metric]===value&&s.walk<metres){
      best=i;value=s[metric];metres=s.walk;
    }
  });
  return best;
}
function renderOptions(){
  const box=$('route-options');box.replaceChildren();
  const ready=tripOptions.filter(o=>o.trip);
  if(ready.length<2&&!tripOptions.some(o=>o.missing)){box.hidden=true;return;}
  box.hidden=false;
  box.append(section('p','可選路線','eyebrow'));
  if(ready.length>1){
    const shortcuts=document.createElement('div');
    shortcuts.id='trip-preference';
    const options=[
      ['stairs','少樓梯','少楼梯','Fewer stairs'],
      ['walk','少步行','少步行','Less walking'],
      ['climb','少上坡','少上坡','Less climbing'],
      ['lifts','少乘升降機','少乘电梯','Fewer lifts']
    ];
    const hint=section('p',walkText('只比較下列路線。樓梯按已標路段計算，未核實無障礙通行。','只比较下列路线。楼梯按已标路段计算，未核实无障碍通行。','Compares listed routes and mapped stairs only. Step-free access is unverified.'),'fine');
    for(const [k,...labels] of options){
      const b=document.createElement('button'),target=preferredTrip(tripOptions,k);
      b.type='button';b.dataset.metric=k;b.textContent=walkText(...labels);
      b.onclick=()=>{
        chooseOption(target);fitPlannerView();
        const control=$('trip-preference')?.querySelector('[data-metric="'+k+'"]');
        if(control){
          control.setAttribute('aria-pressed','true');control.focus({preventScroll:true});
          $('route-options').querySelector('.option-card[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
        }
      };
      shortcuts.append(b);
    }
    box.append(shortcuts,hint);
  }
  const grid=document.createElement('div');grid.className='option-grid';
  tripOptions.forEach((o,i)=>{
    if(!o.trip)return;
    const s=walkSummary(o.trip.points),card=document.createElement('button');
    card.type='button';card.className='option-card';card.setAttribute('aria-pressed',i===chosenOption);
    const title=document.createElement('strong');title.textContent=[t(o.name),...o.alias.map(n=>t(n))].join(' ／ ');
    const detail=document.createElement('span');
    detail.textContent=[t('約 {0} 米',metres(s.walk)),t('約 {0} 分鐘',s.minutes),t('上坡 {0} 米',Math.round(s.climb)),t('樓梯 {0} 段',s.stairs),t('升降機 {0} 次',s.lifts)].join(' · ');
    card.append(title,detail);card.onclick=()=>chooseOption(i);grid.append(card);
  });
  box.append(grid);
  const missing=tripOptions.filter(o=>o.missing);
  if(missing.length){
    const list=document.createElement('ul');list.className='option-missing';
    for(const o of missing){const li=section('li',o.name);li.append('：'+o.missing.map(m=>t(m)).join('；'));list.append(li);}
    box.append(section('p','未接通的路段','fine'),list);
  }
}
// Frame a computed trip, or the two ends of a network gap, after a typed choice.
function fitPlannerView(){
  const pts=trip?trip.points:tripGap&&!tripGap.oneWay?[tripGap.a,tripGap.b,...picks.map(p=>p.point)]:null;
  if(!pts?.length)return;
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const sameLift=picks[0]?.port&&picks[0].port.lift===picks[1]?.port?.lift;
  const sameBridge=picks[0]?.crossing&&picks[0].crossing.pair===picks[1]?.crossing?.pair;
  const pad=sameLift||sameBridge?78:180;
  view={...view,x:(x0+x1)/2,y:(y0+y1)/2,zoom:clamp(.75*Math.min(mapWidth/(x1-x0+pad),mapHeight/(y1-y0+pad)),1.6,sameLift||sameBridge?12:7)};
  redraw();
}
// Distance from each sample of one polyline to the other, in metres.
function lineDistance(p,line){
  let best=Infinity;
  for(let i=1;i<line.length;i++){
    const [ax,ay]=line[i-1],[bx,by]=line[i],dx=bx-ax,dy=by-ay;
    const f=clamp(((p[0]-ax)*dx+(p[1]-ay)*dy)/(dx*dx+dy*dy||1),0,1);
    best=Math.min(best,Math.hypot(p[0]-ax-f*dx,p[1]-ay-f*dy));
  }
  return best;
}
function polyLength(line){let n=0;for(let i=1;i<line.length;i++)n+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]);return n;}
function compareGreen(points,official){
  const route=densify(points.map(p=>[p.x,p.y]),4),line=densify(official,4);
  // Official stretches more than 20 m from the Atlas route are listed as differences.
  const apart=[];let run=null;
  for(const p of line){
    const d=lineDistance(p,route.length>1?route:[route[0],route[0]]);
    if(d>20){if(!run){run={points:[],max:0};apart.push(run);}run.points.push(p);run.max=Math.max(run.max,d);}
    else run=null;
  }
  const stretches=apart.filter(r=>r.points.length>2);
  return {official:polyLength(official),max:Math.max(0,...line.map(p=>lineDistance(p,route))),stretches,
    apart:stretches.reduce((n,r)=>n+polyLength(r.points),0)};
}
function drawPlannerGround(project,scale){
  projectedNetwork=netPoints.map(p=>{
    const [x,y]=project([p.x,p.y,landings(p)[0],p.absolute]);return {x,y};
  });
  ctx.beginPath();
  for(const e of links){
    const a=projectedNetwork[e.a],b=projectedNetwork[e.b];
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
  }
  ctx.strokeStyle='#52776199';ctx.lineWidth=clamp(scale*1.5,1,3);ctx.stroke();
  if(greenRoute){
    const official=onGround(densify(greenRoute.line,5),1.1).map(project);
    line(official,'#fffbed',clamp(scale*3,3,6));
    line(official,'#7a3d9a',clamp(scale*1.6,1.6,3.2),[6,4]);
    for(const run of greenCheck?.stretches||[])line(onGround(run.points,1.3).map(project),'#c0392b88',clamp(scale*4,4,9));
  }
  if(trip)drawWalkLines(project,[trip.points]);
}
function drawPlannerOverlay(project){
  if(trip?.yasumoto)drawYasumotoPassage(project,trip.points);
  const busy=[];markerHits=[];
  const flat=typeof flatMap!=='undefined'&&flatMap;
  if(flat&&trip)drawFlatTransfers(project,trip.points,busy);
  for(const code of plannerCodes){
    const b=plannerPlaces.find(b=>b.code===code);
    if(!b)continue;
    const z=Math.max(ground(...b.point),...b.figureShapes.map(s=>s.z+s.h));
    const [x,y]=project([...b.point,z+1]);
    markerHits.push({x,y,b});dot([x,y],3.5,'#335443');
    label([x,y],buildingName(b),busy,false);
  }
  for(const r of walkForGreen.readers){
    const [x,y]=project([r.x,r.y,landings(readerPick(r).point)[0]+1]);
    markerHits.push({x,y,reader:r});
    ctx.fillStyle='#2f7d4f';ctx.strokeStyle='#fffbed';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.roundRect(x-6,y-6,12,12,3);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff';ctx.font='700 8px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(r.n,x,y+.5);
  }
  if(tripGap&&!tripGap.oneWay){
    const ends=[tripGap.a,tripGap.b].map(p=>project([p.x,p.y,landings(p)[0]]));
    line(ends,'#fffbed',5);line(ends,'#c0392b',2.4,[4,3]);
    for(const p of ends){ctx.beginPath();ctx.arc(p[0],p[1],9,0,Math.PI*2);ctx.strokeStyle='#c0392b';ctx.lineWidth=2.5;ctx.stroke();}
    label([(ends[0][0]+ends[1][0])/2,(ends[0][1]+ends[1][1])/2],t('資料缺口 約 {0} 米',Math.round(tripGap.length)),busy,false,'#a3311f');
  }
  if(trip&&!flat)for(const p of trip.points.filter(isTransfer)){
    const [z1,z2]=landings(p),a=project([p.x,p.y,z1,p.absolute]),b=project([p.x,p.y,z2,p.absolute]);
    drawLiftShaft(project,p.x,p.y,Math.min(z1,z2),Math.max(z1,z2),{active:true});label(b,floorLabel(p),busy,false,'#176558');
  }
  picks.forEach((pick,i)=>{
    if(!pick)return;
    const p=trip?trip.points[i?trip.points.length-1:0]:pick.snap?.point||pick.point;
    const pos=project([p.x,p.y,landings(p)[i?1:0],p.absolute]);
    dot(pos,6,i?'#ac4c25':'#164d40');label(pos,t(i?'終點':'起點')+(pick.port?' · '+pick.port.floor:''),busy,!flat&&!pick.port,flat||pick.port?(i?'#984720':'#214839'):undefined);
  });
}
let listLanguage='';
const capitalise=text=>text.charAt(0).toUpperCase()+text.slice(1);
function greenRouteLabel(r){
  const reader=n=>walkForGreen.readers.find(x=>x.n===n);
  const name=n=>language==='en'?reader(n).en:t(reader(n).zh);
  return name(r.from)+' ↔ '+name(r.to)+' · '+t('{0} 分',r.points);
}
function refreshPlanner(){
  if(!pointMode)return;
  syncPlaybackControls();
  $('map-year').textContent=t('立體地圖');$('map-caption').textContent=t(usingDrawn?'兩點選路 · 手繪路網':'兩點選路');
  $('branch-key').hidden=true;
  const types=trip?.points.slice(1).map((b,i)=>edgeType(trip.points[i],b))||[];
  $('escalator-key').hidden=!types.includes('escalator');
  $('bridge-key').hidden=!types.includes('bridge');$('stairs-key').hidden=!types.includes('stairs');
  $('green-key').hidden=!greenRoute;$('gap-key').hidden=!tripGap||tripGap.oneWay;
  syncPickSlots();renderOptions();
  if(listLanguage!==language){
    listLanguage=language;
    $('pick-place').replaceChildren(new Option(t('請選點'),''),...plannerPlaces.map(b=>new Option(labelFor(b),b.id)));
    appendBridgeChoices($('pick-place'));
    $('green-route').replaceChildren(new Option(t('選擇校方建議線'),''),...walkForGreen.routes.map((r,i)=>new Option((i+1)+'. '+greenRouteLabel(r),i)));
    if(greenRoute)$('green-route').value=walkForGreen.routes.indexOf(greenRoute);
    const green=$('green-guide');
    green.replaceChildren(section('p',greenNote),section('p','李兆基樓 3/F 天橋與蒙民偉樓 7/F 是兩個不同的拍卡點。'),
      section('p','綠色方格標出 10 個拍卡點。使用前請留意門禁、讀卡機和無障礙通道的現場指示。'),
      section('p','龔約翰學生中心已補錄 LG5/F 及 LG1/F 出入口。'),
      external('校方拍卡點',readerURL),document.createTextNode(' · '),external('校方步行圖',guideURL),document.createTextNode(' · '),external('jengmap','https://jengmap.com/'));
  }
  $('pick-place').value='';
  $('pick-status').textContent=pickNotice==='missingDoor'?walkText('找不到指定的出入口，請重新選擇。','找不到指定的出入口，请重新选择。','Door not found. Choose another entrance.'):pickNotice?(entranceNotice()||t(pickNotice)):trip?
    (trip.classDemo?t(classRouteName):trip.type==='guide'?t('已有捷徑 · 路線示意'):t('步行路網約 {0} 米',Math.round(trip.length))):
    t(pickSlot?'請輸入或點選終點。':'請輸入或點選起點。');
  const summary=$('pick-summary'),steps=$('pick-steps');
  summary.replaceChildren();steps.replaceChildren();
  if(trip){
    const s=walkSummary(trip.points);
    summary.textContent=[t('約 {0} 米',metres(s.walk)),t('約 {0} 分鐘',s.minutes),t('上坡 {0} 米',Math.round(s.climb)),t('下坡 {0} 米',Math.round(s.descent)),
      t('樓梯 {0} 段',s.stairs),t('升降機 {0} 次',s.lifts)].join(' · ');
    summary.title=t('時間按每分鐘 75 米、每 12 米上坡加 1 分鐘、每次升降機加 1 分鐘估算。');
    const start=picks[0],end=picks[1];
    const lines=[t('由{0}出發。',pickName(start))];
    if(start.approach)lines.push(pathNotice(start));
    lines.push(...tripGuidance(trip),window.atlasTools?.arrival?.()||t('到達{0}。',pickName(end)));
    if(end.approach)lines.push(pathNotice(end));
    steps.replaceChildren(...lines.map(text=>{const li=document.createElement('li');li.textContent=capitalise(text);return li;}));
  }else if(tripGap&&!tripGap.oneWay){
    summary.textContent=t('紅圈標出兩段步道的缺口，相距約 {0} 米。試選同一段步道上的位置。',Math.round(tripGap.length));
  }
  const compare=$('green-compare');compare.replaceChildren();
  if(greenRoute){
    compare.append(t('紫色虛線：校方建議線（約 {0} 米）。',metres(polyLength(greenRoute.line))));
    if(greenCheck)compare.append(' '+(greenCheck.stretches.length?
      t('Atlas 路線與建議線有 {0} 段相距超過 20 米（共約 {1} 米，最大 {2} 米），以紅色標出。',greenCheck.stretches.length,metres(greenCheck.apart),Math.round(greenCheck.max)):
      t('Atlas 路線沿校方建議線走，最大偏離約 {0} 米。',Math.round(greenCheck.max))));
    else if(!trip)compare.append(' '+t('目前路網未能接通這條建議線。'));
    compare.append(' ',external('Walk for Green',walkForGreen.source));
  }
  const evidence=$('pick-evidence');evidence.replaceChildren();
  if(trip?.type==='guide'){
    evidence.append(t(trip.note)+' ',external('路線參考',trip.url));
    if(trip.local)evidence.append(' · '+t('已套用本機描線'));
  }else if(trip){
    const liftExample=picks[0]?.example&&picks[0].example===picks[1]?.example?collegeLinks[picks[0].example]:null;
    if(trip.classDemo){
      evidence.textContent=t('升降機樓層和出入口取自手繪路線。');
    }else if(trip.pondPavement&&picks.some(p=>p?.b?.code==='C11')){
      evidence.textContent=walkText('圖書館入口待核。','图书馆入口待核。','Library entrance unconfirmed.');
    }else if(trip.yasumoto){
      evidence.append(t('康本段參考地政總署三維行人道路網及善衡書院的步行指引，之後沿手繪路網前往新亞。'),' ',
        external('路線參考','https://www.shho.cuhk.edu.hk/sc/map-and-location/'));
    }else if(trip.points.some(p=>p.surveyId)||picks.some(p=>p?.approach)){
      evidence.append(external(walkText('地政總署三維行人道路網','地政总署三维行人道路网','LandsD 3D Pedestrian Network'),
        'https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1637222018065_52265/FeatureServer/0'),
        walkText(' · 步道及橋頭可定位，樓宇入口及通行安排待核。',' · 步道及桥头可定位，楼宇入口及通行安排待核。',
          ' · Routes end on mapped paths or bridgeheads. Check doors and access on site.'));
      if(picks.some(p=>p?.b?.code==='E12'))evidence.append(walkText(
        ' 金禧校友園的圖釘與地政總署同名步道位置不一致。',' 金禧校友园的图钉与地政总署同名步道位置不一致。',
        ' The garden pin and the path named for the garden are in different locations.'));
    }else if(picks.some(p=>p?.crossing)){
      evidence.textContent=walkText('橋頭依據橋面模型與路網，門位及接駁待核。','桥头依据桥面模型与路网，门位及连接待核。',
        'Bridge ends follow the deck model and route network. Doors and connections are unverified.');
    }else if(usingDrawn&&usesLeeFootbridge(trip)){
      evidence.textContent=t('李兆基樓升降機的樓層及出入口來自手繪補錄。3/F 天橋接聯合路，橋頭位置參考既有地圖。');
    }else if(picks.some(p=>p?.port)){
      evidence.textContent=walkText('路線以所選出入口為準。請按現場指示確認門禁及開放時間。',
        '路线以所选出入口为准。请按现场指示确认门禁及开放时间。',
        'The route uses the selected doors. Check access and opening hours on site.');
    }else if(liftExample)evidence.append(external('路線參考',liftExample.url));
    else evidence.textContent=t(usingDrawn?'手繪路線接到樓旁步道。入口及室內樓層待核。':'路線接到樓旁步道。入口及室內樓層待核。');
    if(trip.pondPavement&&picks.some(p=>p?.b?.code==='XMTRW'))evidence.append(walkText(
      ' 大學站西面首段沿用手繪線，銜接待核。',' 大学站西面首段沿用手绘线，衔接待核。',' The west station approach follows a sketch. Check the junction on site.'));
    if(trip.pondPavement)evidence.append(' ',external('© OpenStreetMap','https://www.openstreetmap.org/way/923320395'),walkText(
      ' · 池旁路部分路段及接駁為估算。過路請看現場指示。',
      ' · 池旁路部分路段及连接为估算。过路请看现场指示。',
      ' · Parts of the Pond Crescent path are estimated. Follow crossing signs.'));
    const liftNotes=transferNotes(trip.points);
    if(liftNotes)evidence.append(' '+liftNotes);
    if(trip.shortLibraryJoin)evidence.append(' '+t('邵逸夫夫人樓天台至圖書館有約 1 米的推算接駁。'));
    else if(trip.proposed)evidence.append(' '+t('沿途有 {0} 處推算接駁，涉及升降機停靠層或不足 5 米的缺口。',trip.proposed));
    if(picks.some(p=>p?.path?.code==='V1'))evidence.append(' · ',external(
      walkText('翠巒路私家路標記','翠峦路私人道路标记','High View Road access tag')+' © OpenStreetMap',
      'https://www.openstreetmap.org/way/157735257'));
    if(picks.some(p=>p?.path?.code==='XALUM'))evidence.append(' · ',external(
      walkText('校友園歷史位置','校友园历史位置','Historical garden location'),
      'https://www.alumni.cuhk.edu.hk/magazine/200512/htm/p56.htm'));
    if(trip.classDemo)evidence.append(' · ',external('路線參考','https://www.cuhk.edu.hk/ics/21c/media/articles/c196-202303005.pdf#page=4'));
  }
  window.atlasTools?.routeNotice();
}
$('pick-place').onchange=e=>{
  const path=pathPlaces.find(place=>place.id===e.target.value);
  if(path){acceptPick(pathPick(path));fitPlannerView();return;}
  const bridge=bridgePlaces.find(place=>place.id===e.target.value);
  if(bridge){acceptPick(bridgePick(bridge));fitPlannerView();return;}
  const b=byId.get(e.target.value);if(b)selectPlannerBuilding(b);
};
for(const [i,id] of ['pick-a','pick-b'].entries())$(id).onclick=()=>{
  pickSlot=i;pickNotice='';refreshPlanner();
  $('pick-status').textContent=t(i?'請在地圖點終點：樓宇、綠色拍卡點或步行線。':'請在地圖點起點：樓宇、綠色拍卡點或步行線。');
  if(matchMedia('(max-width:840px)').matches)$('map').scrollIntoView({block:'center',behavior:'smooth'});
};
$('pick-reset').onclick=()=>{picks=[null,null];pickSlot=0;greenRoute=null;$('green-route').value='';pickInputs.forEach(i=>{i.value='';});computeTrip();};
$('pick-swap').onclick=()=>{picks.reverse();if(greenRoute)greenRoute={...greenRoute,line:greenRoute.line.slice().reverse()};computeTrip();};
$('green-route').onchange=e=>{
  const r=walkForGreen.routes[e.target.value];
  if(!r){greenRoute=null;computeTrip();return;}
  greenRoute=r;
  const reader=n=>walkForGreen.readers.find(x=>x.n===n);
  picks=[readerPick(reader(r.from)),readerPick(reader(r.to))];pickSlot=1;
  computeTrip();
  const xs=r.line.map(p=>p[0]),ys=r.line.map(p=>p[1]);
  view={...view,x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2,
    zoom:clamp(.7*Math.min(mapWidth/(Math.max(...xs)-Math.min(...xs)+160),mapHeight/(Math.max(...ys)-Math.min(...ys)+160)),2,7)};
  redraw();
};

function openClassRoute(){
  leaveExterior();
  setMode('route');
  greenRoute=null;$('green-route').value='';pickSlot=0;
  picks=['XMTRN','H3'].map(code=>{
    const b=plannerPlaces.find(place=>place.code===code);
    return {b,snap:buildingSnap(b),point:{x:b.point[0],y:b.point[1],kind:'walk'}};
  });
  pickSlot=1;computeTrip();fitPlannerView();
}
const classExampleButton=$('class-example');
if(classExampleButton)classExampleButton.onclick=openClassRoute;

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
    picks=[[link.lower,link.lowLabel],[link.end,link.highLabel]].map(([id,label])=>anchorPick(id,{label,example:code}));
    pickSlot=1;computeTrip();
  }else if(active!==latest)setYear(latest);
  const end=link.bridgeEnd||link.exit;
  Object.assign(view,{x:(link.shaft.x+end.x)/2,y:(link.shaft.y+end.y)/2,zoom:8,tilt:.74,angle:-.22});
  redraw();
}
