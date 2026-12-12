// Walk geometry shared by the planner, the guidance and route playback: building owners,
// lift shafts, landing heights, edge types and terrain-following samples.
// Round 4: the public route library and its editor were removed. Source routes (校方示範路線)
// and any drafts saved under 'cuhk-atlas-walk-v1/' in this browser are still read, because the
// OSM network mode (?net=osm) uses them as curated shortcuts. Nothing here writes to localStorage.
const walkKey = 'cuhk-atlas-walk-v1/';
const walkDrafts = new Map(), walkBase = new Map();
const walkBuildings = buildings.filter(b => b.point && !b.legacyPeriod && b.figureShapes.length);
const walkOwners = new Map(walkBuildings.map(b => [b.code, b]));
const walkAnchors = new Map(walkBuildings.map(b => [b.point.join(','), b.code]));
const partKey = (route, part) => route.id + '/' + part;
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

// Approximate road-facing position inside the north end of the H23A footprint.

function defaultShaft(p, code) {
  return fitShaft(code==='H23A' ? leeLift : p,code);
}
function restoreWalkPath(key,path) {
  const oldLeePositions = [[506,974],routeAnchors.get('H23A'),routes.find(r=>r.id==='library-tower').nodes[1]]
    .map(([x,y])=>fitShaft({x,y},'H23A'));
  return alignLeeLink(alignEngineeringLink(alignNurseryPath(key,path)).map(p=>isTransfer(p) && p.code==='H23A' &&
    oldLeePositions.some(old=>old.x===p.x && old.y===p.y) ? {...p,...leeLift} : p));
}

// These labels come from the route descriptions. Unspecified landings remain blank.
function sourceTransfer(route, index, a, b) {
  const official = route.group === officialGroup;
  const code = official ? (route.id==='library-tower'?'H23A':{2:'C39A',4:'C39B',10:'H32',12:'H25'}[index]) : walkAnchors.get(a.slice(0,2).join(','));
  if(!code) return null;
  const location=defaultShaft({x:a[0],y:a[1]},code);
  if(!location) return null;
  const down=b[2]<a[2];
  let kind='lift', from='', to='';
  const upper={C39B:'5F',H32:'9F',C34B:'4F',H30:'7F',H23A:'3F',U11:'10F',C38:'4F',C41B:'LG1/F'}[code];
  if(official){
    if(route.id==='library-tower')to='3F';
    else {kind='level';if(code==='H25')to='5F';}
  }else{
    if(!upper)kind='level';
    if(upper){if(down)from=upper;else to=upper;}
    if(down && ['U11','H32','H23A','H30','C34B'].includes(code))to='G/F';
  }
  const lower={C38:'G/F',C41B:'LG5/F',H32:'G/F',H30:'G/F',C34B:'G/F',U11:'G/F'}[code];
  if(lower){if(down)to=lower;else from=lower;}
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
    if(route.vertical?.includes(i) && points.length)p.incoming='stairs';
    points.push(p);
  }
  return points;
}

function validPath(path) {
  return Array.isArray(path) && path.length<=12000 && path.every(p=>
    p && Number.isFinite(p.x) && p.x>=0 && p.x<=mapWidth &&
    Number.isFinite(p.y) && p.y>=0 && p.y<=mapHeight &&
    ['walk','bridge','lift','level'].includes(p.kind) &&
    (p.incoming===undefined || ['walk','stairs','bridge'].includes(p.incoming)) &&
    (p.offset===undefined || (Number.isFinite(p.offset)&&p.offset>=0&&p.offset<=160)) &&
    (!isTransfer(p) || (walkOwners.has(p.code) && typeof p.from==='string' && p.from.length<=20 &&
    typeof p.to==='string' && p.to.length<=20 && typeof p.down==='boolean' &&
    Number.isFinite(p.rise) && p.rise>0 && p.rise<=160 &&
    walkOwners.get(p.code).figureShapes.some(s=>insideRing(p.x,p.y,s.ring)))));
}
function reverseWalk(path) {
  return path.map((p,i)=>{
    const copy={...p};
    if(isTransfer(p)){
      Object.assign(copy,{from:p.to,to:p.from,down:!p.down});
      if(Array.isArray(p.z))copy.z=[p.z[1],p.z[0]];
      if(p.entry||p.exit){copy.entry=p.exit;copy.exit=p.entry;}
    }
    if('viaProposed' in p)copy.viaProposed=Boolean(path[i+1]?.viaProposed);
    delete copy.incoming;
    if(path[i+1]?.incoming)copy.incoming=path[i+1].incoming;
    return copy;
  }).reverse();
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
    paths[0]=alignEngineeringLink(alignNurseryPath(partKey(route,0),applySharedStationTrace(route,paths[0])));
    paths.forEach((p,i)=>{paths[i]=collegePath(alignLeeLink(p));});
    walkBase.set(route.id,paths);
    paths.forEach((_,i)=>{
      const key=partKey(route,i);
      try{
        const raw=localStorage.getItem(walkKey+key);
        if(raw){const value=JSON.parse(raw);if(validPath(value))walkDrafts.set(key,restoreWalkPath(key,value));}
      }catch{}
    });
  }
  return walkBase.get(route.id).map((path,i)=>walkDrafts.get(partKey(route,i))??path);
}

function landings(p) {
  // Drawn-network lifts carry their own heights: [entry, exit] in travel order.
  if(isTransfer(p)&&Array.isArray(p.z))return p.z;
  if(!isTransfer(p)&&Number.isFinite(p.z))return [p.z,p.z];
  const z=ground(p.x,p.y)+.7;
  if(collegeLinks[p.deck])return [collegeDeckZ(collegeLinks[p.deck]),collegeDeckZ(collegeLinks[p.deck])];
  if(p.deck==='lee')return [leeDeckZ(),leeDeckZ()];
  if(p.deck==='engineering')return [engineeringDeckZ(),engineeringDeckZ()];
  if(!isTransfer(p)){
    const h=z+(p.kind==='bridge'?(p.offset??8):0);
    return [h,h];
  }
  const shape=fitShaft(p,p.code).shape;
  const bottom=shape.z+.4, top=collegeLinks[p.code]&&(p.down?p.from:p.to)===collegeLinks[p.code].floor?collegeDeckZ(collegeLinks[p.code]):p.code==='H23A'&&(p.down?p.from:p.to)==='3F'?leeDeckZ():engineeringUpper(p)?engineeringDeckZ():bottom+Math.min(p.rise,shape.h*.9);
  return p.down?[top,bottom]:[bottom,top];
}

function edgeType(a,b) {
  if(b.incoming)return b.incoming;
  const upperExit=a.kind==='bridge'||(isTransfer(a)&&!a.down);
  const upperEntry=b.kind==='bridge'||(isTransfer(b)&&b.down);
  return upperExit&&upperEntry?'bridge':'walk';
}
// Interpolate the deck along its whole traced length, including intermediate bends.
function routeHeights(path) {
  const levels=path.map(landings);
  for(let i=1;i<path.length;i++){
    if(edgeType(path[i-1],path[i])!=='bridge')continue;
    const first=i-1, distances=[0];
    let end=first;
    do {
      const a=path[end],b=path[++end];
      distances.push(distances.at(-1)+Math.hypot(b.x-a.x,b.y-a.y));
    } while(end+1<path.length && !isTransfer(path[end]) && !path[end].absolute && edgeType(path[end],path[end+1])==='bridge');
    const z0=levels[first][1],z1=levels[end][0];
    for(let j=first+1;j<end;j++){
      const z=z0+(z1-z0)*distances[j-first]/(distances.at(-1)||1);
      levels[j]=[z,z];
    }
    i=end;
  }
  return levels;
}

function walkEdgeSamples(a,b,start,end,type){
  const coords=densify([[a.x,a.y],[b.x,b.y]],5);
  const length=Math.hypot(a.x-b.x,a.y-b.y);

  return coords.map(([x,y],j)=>{
    const f=j/(coords.length-1), z=ground(x,y)+.7;
    // Outdoor segments follow the terrain; only short approaches meet a landing.
    const wa=Math.max(0,1-f*length/8), wb=Math.max(0,1-(1-f)*length/8);
    const leeWalk=(a.deck==='lee'||a.code==='H23A')&&(b.deck==='lee'||b.code==='H23A');
    const collegeWalk=collegeLinks[a.deck||a.code]&&(a.deck||a.code)===(b.deck||b.code);
    const upperWalk=(a.yasumoto && b.yasumoto)||collegeWalk||leeWalk||(a.deck==='engineering'||engineeringUpper(a))&&(b.deck==='engineering'||engineeringUpper(b));
    const onLanding=(a.doorFloor&&isTransfer(b)&&a.doorFloor===b.from)||
      (b.doorFloor&&isTransfer(a)&&b.doorFloor===a.to);
    const fixed=a.absolute&&b.absolute;
    const h=fixed||onLanding||upperWalk||type!=='walk'||length<8 ? start+(end-start)*f :
      z+wa*(start-ground(a.x,a.y)-.7)+wb*(end-ground(b.x,b.y)-.7);
    return fixed||(f===0&&a.absolute)||(f===1&&b.absolute)?[x,y,h,true]:[x,y,h];
  });
}

function drawWalkLines(project,paths,visibleEdge) {
  paths.forEach((path,part)=>{
    const levels=routeHeights(path);
    for(let i=1;i<path.length;i++){
      const a=path[i-1], b=path[i], start=levels[i-1][1], end=levels[i][0];
      if(visibleEdge && !visibleEdge(a,b))continue;
      const type=edgeType(a,b);
      const samples=walkEdgeSamples(a,b,start,end,type);
      const colour={walk:'#a74c13',stairs:'#92517a',bridge:'#176b83',escalator:'#514894'}[type]||'#a74c13';
      // 實景立面：被模型擋住（樓內或樓後）的部分改用虛線透視，不改動路線本身。
      const runs=typeof facadeRuns==='function'?facadeRuns(samples,project):null;
      for(const run of runs||[{hidden:false,points:samples.map(project)}]){
        const projected=run.points;
        if(run.hidden){
          line(projected,'#fffbedb3',3.6,[4,3]);
          line(projected,colour+'b3',2,[4,3]);
          continue;
        }
        line(projected,'#fffbed',5);
        line(projected,colour,2.8,part?[5,4]:[]);
        if(type==='stairs')line(projected,'#fff1d0',1,[1,4]);
      }
    }
  });
}
// Draw the selected passage over the solid building faces so the indoor turns remain visible.
function drawYasumotoPassage(project,path){
  drawWalkLines(project,[path],(a,b)=>a.yasumoto && b.yasumoto);
}
const floorLabel=p=>(p.from||t('待核'))+' → '+(p.to||t('待核'));

// Correct the display graph only. drawn-network.js and the ?net=raw survey
// remain intact. Heights are metres PD before conversion to Atlas display units.
// Sources and caveats: collaboration/research/20261213-walk/README.md.
// Trace anchors come from isometric/map-data.js (LandsD pedestrian lines).
// Door levels not measured in that survey are estimates, not access guarantees.
const walkAtMpd = z=>z*1.15+.7;
function prepareWalkNetwork(source){
  const network=structuredClone(source),{ways,points,lifts}=network;
  const heights={},fixedAnchors={},doorHeights={
    C38:{'G/F':11.20,'4/F':25.90},C41B:{'LG5/F':25.90,'LG1/F':39.90},
    H32:{'G/F':42.61,'4/F':62.61,'9/F':87.61},
    H24:{'LG1/F':84.62,'R/F':92.94},
    H23A:{'LG1/F':100.44,'G/F':103.10,'3/F':125.40},
    C34B:{'G/F':56.09,'4/F':73.429},H30:{'G/F':94.28,'7/F':134.35},
    U11:{'G/F':104.38,'10/F':142.89}
  };
  const route=id=>ways.find(w=>w[0]===id);
  const lift=code=>lifts.find(l=>l.code===code);
  const stop=(code,floor)=>lift(code)?.stops.find(s=>s.floor===floor);
  const set=(id,z,deck)=>{heights[id]={z:walkAtMpd(z),deck,absolute:true};return id;};
  const put=(x,y,z,deck)=>set(points.push([x,y])-1,z,deck);
  // Guard the patch against changing line IDs in later drawings.
  if(route(66)?.[3].at(-1)!==stop('H32','9/F')?.point ||
     route(182)?.[3][0]!==stop('U11','10/F')?.point ||
     route(201)?.[3].at(-1)!==stop('C34B','4/F')?.point ||
     route(85)?.[3][0]!==1119||points[1777]?.[0]!==634.71)return network;
  network.heights=heights;network.fixedAnchors=fixedAnchors;
  // The converter allocated fresh indexes for three proposed joins even
  // where the proposal referred to an existing endpoint. Check both source
  // line and coordinates, keeping origin 2 so the warning survives routing.
  for(const [join,target,lineId] of [[206,817,52],[209,1061,77],[210,1060,76]]){
    const segment=route(join);
    if(segment?.[4]===2&&route(lineId)?.[3].includes(target)&&
       points[segment[3][1]].join()===points[target].join())segment[3][1]=target;
  }
  // Proposals 209 and 210 describe the same 3.8 m gap in opposite directions.
  if(route(209)[3][1]===1061&&route(210)[3][1]===1060)ways.splice(ways.indexOf(route(210)),1);
  // The A8 drawing ends on a distinct node group. LandsD footways
  // 160004102 and 160004146 share (688.97,213.63,6.99). Use that bend,
  // not a diagonal across the junction. Both trace-to-survey gaps stay
  // explicitly proposed (2.70 and 3.36 m), never inserted in raw mode.
  const insert=(id,start,next,x,y,z)=>{
    const row=route(id)[3],i=row.indexOf(start);
    if(i<0||row[i+1]!==next)return null;
    const n=put(x,y,z,'north-approach');row.splice(i+1,0,n);return n;
  };
  const a=insert(57,861,862,690.667,215.734,6.99);
  const b=insert(58,874,875,687.605,198.441,6.69);
  if(a!=null&&b!=null){
    const lead=[[688.97,213.63,6.99],[689.60,208.32,6.8],[689.13,206.25,6.66],
      [687.54,203.16,6.63],[685.64,201.17,6.69]].map(([x,y,z])=>put(x,y,z,'north-approach'));
    ways.push(['A8-west',0,'walk',[a,lead[0]],2],['160004146',0,'walk',lead,1],
      ['A8-north',0,'walk',[lead.at(-1),b],2]);
  }
  // The university's accessible entrance list calls the LSB car-park landing LG1/F.
  const lg=stop('H24','LG/F');
  if(lg){lg.floor='LG1/F';lift('H24').floors=lift('H24').floors.map(f=>f==='LG/F'?'LG1/F':f);}
  for(const l of lifts)for(const s of l.stops){
    const z=doorHeights[l.code]?.[s.floor];
    if(Number.isFinite(z))s.mpd=z;
  }
  const line=(id,z,deck)=>{for(const n of route(id)[3])set(n,z,deck);};
  // Both ends of the podium are on the same storey. Do not fall back to
  // ground between lifts. Which of the two CCLINK spans serves LG1 is unknown.
  line(197,25.9,'C38');line(198,25.9,'C38');line(196,39.9,'C41B');
  set(965,11.2,'C38');
  // Short entrance transitions use neighbouring LandsD approach heights.
  // The hand-traced locations are retained, not a measurement of each door.
  const profile=(id,levels,deck)=>{
    const row=route(id)[3];
    levels.forEach((z,j)=>set(row[row.length-levels.length+j],z,deck));
  };
  profile(63,[11.2,11.6,11.6,11.5,11.1,10.7],'pwl-approach');
  profile(78,[42.61,42.61,42.57,41,39.8],'erb-low');
  profile(77,[45.52,45.25,44.6,44.2,43.9,42.61],'erb-low');
  profile(124,[56.09,55.8,55.4,55.1,54.6,54],'pmh-low');
  profile(127,[74.6,73.85],'pmh-approach');
  profile(138,[134.35,134.12,134.0,134.04,134.09,134.3],'mmw-north');
  profile(147,[134.22,134.2,134.35],'mmw-north');
  profile(202,[92.60,94.28],'mmw-low');
  profile(47,[105.0,104.9,104.6,104.38],'chan-low');
  profile(48,[104.38,104.4,104.4,104.37,104.2,103.85,102.3,102.25,100.3],'chan-low');
  set(1269,100.44,'lee-low');set(1730,127.719,'lee');
  // ERB entrance, covered bridge (150007360) and the separate SHB approach.
  set(1090,42.61,'erb-low');set(1086,42.61,'erb-low');
  set(1091,62.61,'erb-4');
  const eng=(x,y)=>put(x,y,87.61,'engineering');
  route(66)[3]=[set(976,87.61,'engineering'),eng(846.64,1100.53),
    eng(846.64,1126.25),eng(846.63,1150.86),eng(846.64,1154.2),
    eng(865.76,1154.2),eng(891.61,1153.88),set(981,87.61,'engineering')];
  fixedAnchors['1502845935']=route(66)[3][6];
  fixedAnchors['14080034298']=route(66)[3][4];
  fixedAnchors['10026093827']=1086;
  // Keep the hand-drawn Lady Shaw approach. Its R/F connection uses
  // 150007958. The change in height to the Mall is a separate, uncertain leg.
  const lobby=route(83)[3];
  lobby.slice(1).forEach((n,i)=>set(n,87.61-(i+1)*2.99/(lobby.length-1),'lsb-low'));
  line(84,92.94,'lsb-high');
  const end=put(801.54,1023.72,92.94,'lsb-high');
  route(85)[3]=[1119,put(801.60,1045.03,92.94,'lsb-high'),put(801.51,1032.41,92.94,'lsb-high'),end];
  // Keep the original endpoints. 150008023 provides a level change but
  // does not by itself prove that there are stairs here.
  ways.push(['85-access',0,'walk',[end,put(801.57,1016.22,100.35,'mall-join'),1120],0]);
  // C34B. Land on the mapped crossing and follow the short approach from
  // 150007279. The hand-drawn line north of this approach is retained.
  const pmh=(x,y,z)=>put(x,y,z,'C34B');
  set(1304,56.09,'pmh-low');
  points[1945]=[1088.479,1083.972];set(1945,73.429,'C34B');
  const head=pmh(1067.814,1086.759,73.4291),step=pmh(1064.934,1087.224,73.592);
  route(201)[3]=[head,1945];
  ways.push(['201-step',0,'stairs',[head,step],0],['201-approach',0,'walk',[step,pmh(1063.9,1087.38,73.591),set(1309,73.59,'C34B')],0]);
  fixedAnchors['2231893464']=1945;fixedAnchors['4426450236']=1304;
  // Chan Bridge is about 15 m south of the drawn line. Split the *same*
  // path at the surveyed bridgehead. Never merge crossing lines by proximity.
  const chan=lift('U11');
  Object.assign(chan,collegeLinks.U11.shaft);
  // Door coordinates here follow the model, not a field measurement. Keep
  // that distinction separate from the graph's proposed-link count.
  stop('U11','G/F').estimatedDoor=stop('U11','10/F').estimatedDoor=true;
  stop('U11','G/F').door=[588.42,749.48];
  stop('U11','10/F').door=[616.43,750.30];
  points[1824]=[619,750.30];set(1824,142.89,'U11');
  const at=put(634.76,750.29,142.89,'U11');
  route(177)[3].splice(1,0,at);route(182)[3]=[1824,at];
  fixedAnchors['2385966451']=at;fixedAnchors['13674323065']=761;
  set(761,104.38,'chan-low');
  set(1946,94.28,'mmw-low');set(1414,134.35,'H30');
  fixedAnchors['13233153897']=1946;fixedAnchors['13674323070']=1414;
  fixedAnchors['2389077300']=1269;fixedAnchors['2275708282']=1730;
  stop('H23A','3/F').estimatedDoor=true;
  stop('H23A','3/F').door=[498.822,971.42];
  return network;
}

// A vertical line collapses to a single mark on the plan. Use one label
// per shaft and one collision list shared with the building names.
function drawFlatTransfers(project,path,busy){
  const seen=new Set();
  for(const p of path.filter(isTransfer)){
    const key=p.code+'@'+p.x+','+p.y;
    if(seen.has(key))continue;
    seen.add(key);
    const pos=project([p.x,p.y,landings(p)[1],p.absolute]);
    dot(pos,5,'#176558');
    label(pos,floorLabel(p),busy,false,'#176558');
  }
}
