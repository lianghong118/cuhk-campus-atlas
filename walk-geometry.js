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
  // Keep bridgeheads distinct from lift doors and podiums, even on one floor.
  const ends=addCampusApproaches(network,put);
  network.crossings={
    chan:[1824,at],eng:route(66)[3].slice(5,7),chung:route(66)[3].slice(2,4),
    pmh:[1945,head],shaw:[route(85)[3][1],end],
    fok:[ends[150001510]?.[1],ends[150001561]?.[1]],
    asia:ends[150001495],kao:ends[150007601],shawScience:ends[150007962],
    pond:ends[150006794],hall:ends[150007515],
    church:[ends[150007384]?.[0],ends[150007913]?.[1]],
    tang:[ends[150006997]?.[0],ends[150007597]?.[1]]
  };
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

// LandsD 3D pedestrian network, snapshot 2026-12-07. Each branch has ONE
// reviewed attachment to the drawing. Its interior is a contiguous sequence
// of shared XYZ endpoints. Do not merge projected crossings with other paths.
// See collaboration/research/20261213-walk/links-followup.md for source IDs,
// coordinates, clipped ends and limitations. No survey endpoint asserts a door.
function addCampusApproaches(network,put){
  const {points,heights,ways}=network;
  const ends={},approaches=network.approaches={};
  // [drawn way, consecutive vertex IDs, first XYZ, [LandsD ID,type,...XYZ]]
  const paths=[
    // Via the Tai Po Road crossing and refuge to the public pavement at
    // High View Road. Stop before the side road. No private ways or V1 door.
    [168,1698,1699,[465.945,1092.717,93.331],[
      [150006720,1,[439.843,1112.307,91.363]],
      [150041714,1,[409.329,1137.583,90.063],[394.531,1163.301,89.524],[392.245,1167.283,89.342],[390.422,1169.267,89.395],[386.895,1170.537,89.524],[342.062,1159.544,92.121],[326.833,1154.721,93.101]],
      [150041713,32,[325.217,1159.901,93.277]],
      [150041712,6,[325.04,1160.472,93.956]],
      [150041711,32,[323.308,1165.547,93.289]],
      [150041715,1,[313.778,1162.791,94.089],[309.551,1164.06,94.134],[309.309,1163.941,94.137]],
    ]],
    // H40A via New Asia Circle. Lift 150001561 has elevations but no FloorID.
    [175,1767,1768,[697.577,824.962,140.554],[
      [150001078,1,[726.864,825.127,139.767]],
      [150001203,1,[732.815,825.185,139.895]],
      [150001245,32,[741.466,825.188,141.22]],
      [150001256,1,[742.338,825.188,142.04]],
      [150001085,1,[742.363,815.007,139.845]],
      [150001166,1,[742.361,811.745,139.738],[742.658,809.959,139.687],[744.376,807.842,139.964],[747.91,804.304,140.746],[749.727,803.014,141.147],[753.36,801.725,142.683],[760.806,800.535,144.326]],
      [150001210,1,[761.219,800.469,144.355],[768.584,798.751,145.672],[775.519,796.04,146.56],[781.398,792.766,146.08],[785.362,790.088,144.525],[794.887,782.906,140.076]],
      [150001331,12,[796.079,782.443,139.917]],
      [150001198,1,[797.869,781.812,139.737]],
      [150000985,1,[799.528,781.228,139.571]],
      [150000975,12,[801.581,780.507,139.408]],
      [150001173,1,[806.552,778.899,139.437],[810.515,777.365,140.167],[815.799,774.455,140.761],[819.709,773.45,141.38],[827.952,773.346,141.149],[838.234,774.034,140.89]],
      [150001268,1,[838.112,777.053,140.035]],
      [290054937,1,[837.716,787.179,140.188]],
      [290054939,1,[834.769,785.814,140.218]],
      [290054940,12,[834.036,784.529,140.674]],
      [290054941,1,[833.85,783.919,140.651]],
      [290054938,1,[832.952,781.994,140.533]],
      [150001386,1,[832.266,780.44,140.3]],
      [150001561,10,[833.07,780.112,156.3]],
      [150001378,2,[833.71,781.759,156.3]],
      [290054958,2,[834.242,782.812,156.3],[831.962,783.84,156.3],[830.274,784.601,156.3]],
      [150001510,2,[811.642,792.997,156.3]],
    ]],
    // C3
    [34,471,472,[786.665,1413.47,32.248],[
      [150007098,1,[785.561,1414.022,32.529]],
      [150007160,12,[783.302,1415.249,33.113]],
      [150007430,1,[780.824,1422.261,34.06]],
      [150006996,1,[794.374,1430.242,33.668],[793.621,1434.37,33.802]],
      [150006920,1,[797.918,1435.525,33.6],[802.277,1442.968,33.179]],
      [150006734,1,[803.131,1444.419,33.13]],
      [150007635,1,[812.916,1461.056,32.318],[814.699,1464.197,32.113]],
      [150007995,1,[819.117,1471.978,30.246]],
      [150007987,1,[810.915,1476.974,31.857]],
      [150007577,1,[807.355,1478.701,34.865],[820.427,1501.196,36.226],[824.945,1499.21,37.318]],
    ]],
    // East
    [13,172,173,[1205.997,1408.33,10.684],[
      [150008323,32,[1209.847,1404.585,10.729]],
      [150008322,1,[1212.182,1402.291,10.678]],
      [150008214,1,[1220.861,1409.02,10.668]],
      [150008459,1,[1224.507,1408.147,10.621],[1229.183,1404.259,10.634]],
      [150008357,1,[1230.132,1405.252,10.51]],
      [150008359,32,[1235.044,1410.387,10.535]],
      [150008358,1,[1235.653,1411.024,10.538]],
      [150008200,1,[1253.051,1393.794,10.762],[1257.378,1389.683,11.53]],
      [150008238,1,[1257.673,1390.637,11.511]],
      [150008148,1,[1261.062,1405.226,11.085],[1264.408,1427.375,10.05]],
      [150008239,12,[1269.945,1425.204,9.88],[1269.165,1423.074,10.254],[1274.972,1420.841,10.618]],
      [150008320,1,[1277.351,1419.913,10.77]],
      [150008321,32,[1282.652,1417.843,11.107]],
      [150008319,1,[1283.272,1417.601,12.808]],
      [150008210,1,[1286.996,1427.429,9.831],[1297.767,1455.851,15.571],[1301.125,1464.167,14.623]],
      [150008115,1,[1303.538,1463.063,14.54]],
      [150008253,12,[1308.56,1461.158,11.788],[1309.115,1463.857,11.604],[1320.304,1462.616,5.939],[1322.005,1462.591,5.765]],
      [150008068,1,[1329.816,1463.531,5.912],[1337.942,1454.933,6.117],[1334.376,1451.625,5.907],[1349.393,1436.853,6.057]],
      [150008444,1,[1336.133,1423.154,6.186],[1331.696,1418.707,6.186],[1329.953,1415.928,6.172],[1328.765,1412.514,6.15],[1329.638,1408.466,6.124],[1335.029,1403.148,6.098],[1342.993,1395.49,5.838]],
    ]],
    // H31
    [59,895,896,[1418.15,1014.912,17.369],[
      [150008368,1,[1417.673,1014.962,17.461]],
      [150008223,1,[1415.507,1012.58,17.6],[1412.443,1012.367,17.6]],
      [150008203,1,[1406.419,1012.789,17.6],[1404.676,1013.0,17.6],[1400.185,1013.052,17.6],[1396.169,1012.469,18.321],[1392.577,1011.357,19.248]],
      [150008173,1,[1390.041,1010.139,19.956],[1387.98,1008.868,20.567],[1385.55,1006.857,21.352],[1385.048,1006.37,21.522]],
      [150008169,1,[1384.219,1007.564,21.555],[1383.562,1007.048,21.764]],
      [150008179,12,[1381.974,1005.579,22.295],[1376.672,1006.994,23.28]],
      [150008218,1,[1373.703,1007.848,23.709]],
      [150008182,1,[1355.224,994.759,25.424]],
      [150008083,1,[1326.509,996.217,25.604]],
      [150008074,1,[1307.597,996.092,25.612]],
    ]],
    // SciencePark
    [62,932,933,[1528.118,940.422,5.42],[
      [150008307,1,[1526.639,940.58,5.455]],
      [150008373,32,[1527.651,947.285,5.807]],
      [150008372,1,[1527.659,947.902,5.838]],
      [150008435,1,[1530.697,949.094,5.749],[1534.065,950.947,5.677]],
      [150008308,1,[1536.178,952.8,5.666],[1537.432,955.115,5.72],[1538.224,957.365,5.794],[1538.223,960.871,5.97],[1537.562,964.377,6.037],[1534.056,985.479,6.085],[1532.657,994.068,6.068]],
      [150008309,1,[1531.807,999.289,6.057]],
      [150008310,1,[1530.572,1006.867,6.046]],
      [150008369,1,[1531.299,1006.994,6.05]],
      [150008370,32,[1538.555,1008.26,6.093]],
      [150008371,1,[1539.686,1008.457,6.1]],
      [150008296,1,[1539.508,1010.356,6.097]],
      [150008429,1,[1539.224,1013.378,6.093],[1539.189,1013.652,6.093]],
      [150008431,1,[1539.018,1014.983,6.091],[1539.183,1016.703,6.09],[1539.645,1018.887,6.091],[1540.14,1020.276,6.093],[1540.998,1021.566,6.097],[1541.625,1022.261,6.101],[1542.715,1022.989,6.107],[1543.838,1023.287,6.113],[1545.258,1023.354,6.122],[1546.413,1023.122,6.129],[1547.933,1022.263,6.139],[1547.951,1022.236,6.139]],
      [150008430,1,[1548.725,1021.105,6.145],[1549.452,1019.352,6.151],[1549.783,1017.235,6.154]],
      [150008352,1,[1550.978,1017.41,6.161]],
      [150008432,32,[1557.477,1018.362,6.2]],
      [150008433,6,[1563.072,1019.181,6.233]],
      [150008354,32,[1569.096,1020.063,6.269]],
      [150008353,1,[1570.532,1020.273,6.276]],
      [150008120,1,[1569.793,1026.27,6.246],[1564.7,1056.303,6.195],[1563.866,1075.715,6.175],[1559.183,1100.958,6.021],[1552.68,1119.136,5.927]],
    ]],
    // CW2
    [54,823,824,[873.957,400.803,26.218],[
      [150001127,1,[873.63,401.347,26.272],[870.539,400.076,26.688],[868.122,399.639,27.073],[864.753,399.321,27.558],[861.662,399.717,28.289],[861.179,399.06,28.403]],
      [150001394,1,[859.554,398.02,28.205]],
      [150001484,32,[857.962,392.556,28.561]],
      [150001483,1,[858.855,391.366,28.56]],
      [150001175,1,[852.986,389.874,29.428],[849.063,391.035,29.561],[838.976,393.89,31.315],[832.718,395.957,34.017]],
      [150001130,1,[830.573,395.078,32.914]],
      [150001030,7,[825.676,393.269,32.924]],
      [290045983,1,[823.199,392.902,32.936],[820.599,392.753,32.692],[817.344,392.922,32.267]],
      [290045984,7,[814.343,393.239,31.922],[810.301,394.932,31.583]],
      [150001400,1,[803.521,398.021,31.113],[795.531,402.063,30.675],[782.346,409.416,30.343],[776.533,413.649,30.201],[771.618,417.671,30.062],[770.793,418.548,30.043]],
      [150001399,1,[767.443,422.115,30.648],[759.336,433.102,30.846]],
    ]],
    // CW3
    [45,683,684,[761.234,340.72,16.276],[
      [160004401,1,[761.026,342.128,16.378]],
      [160004398,1,[774.175,343.756,16.663]],
      [160004395,1,[774.707,344.959,16.665]],
      [150001168,1,[775.113,345.877,16.663],[774.637,348.523,16.725],[773.233,349.492,16.721]],
      [150001063,12,[770.116,351.217,16.761]],
      [150000981,1,[767.455,352.499,16.9],[752.791,350.211,17.3]],
      [150001215,1,[753.237,347.645,17.144],[733.753,344.201,16.838],[732.865,348.729,17.3]],
    ]],
    // H1A
    [23,314,315,[725.198,1128.033,79.387],[
      [150006944,12,[726.863,1128.404,78.854],[728.58,1130.468,77.803],[730.284,1131.241,77.576]],
      [150007233,1,[733.39,1131.608,77.53]],
      [150007168,1,[725.299,1133.393,77.233],[714.335,1136.103,80.199],[713.08,1136.831,80.714],[711.891,1137.988,81.185],[711.362,1138.947,81.378],[710.536,1140.568,81.676],[708.058,1148.837,81.848],[707.133,1154.327,80.398],[706.801,1160.413,78.498],[706.635,1167.26,76.999],[706.104,1177.216,76.59],[705.707,1184.063,75.37],[705.244,1187.073,74.896],[704.848,1187.635,74.944],[704.208,1187.801,75.236]],
      [150007911,12,[691.451,1188.025,78.534]],
      [150007910,12,[691.074,1188.032,78.535]],
      [150007929,1,[689.609,1188.007,78.425],[689.567,1188.392,78.328]],
      [150007928,1,[689.509,1188.932,78.192]],
      [150007657,1,[689.238,1191.447,77.556],[687.864,1193.829,76.7],[686.226,1195.839,76.606],[683.478,1198.062,76.615],[680.413,1199.755,76.734],[675.922,1200.389,77.163],[670.902,1200.811,77.682],[665.619,1201.181,78.239],[661.445,1200.651,78.792],[657.905,1199.856,79.262],[653.52,1198.479,79.883],[647.127,1195.885,79.87],[640.312,1192.973,79.394],[636.878,1191.861,79.476],[628.583,1189.795,79.677],[614.74,1187.464,79.52],[615.216,1185.03,79.577],[613.051,1179.472,79.219],[606.395,1172.167,81.924],[604.495,1169.205,83.561]],
    ]],
    // E12
    [62,952,953,[1466.893,734.576,6.17],[
      [150001960,32,[1460.595,737.043,6.088]],
      [150001959,1,[1459.926,737.305,6.079]],
      [150002059,1,[1459.519,736.357,6.079],[1453.505,724.038,6.17]],
      [150001776,1,[1441.8,700.062,6.348]],
      [150001947,32,[1446.648,696.229,6.549]],
      [150001948,1,[1447.332,695.688,6.57]],
      [150001715,1,[1446.774,695.114,6.582],[1444.859,692.798,6.61],[1442.351,689.027,6.631],[1431.26,664.613,6.654],[1431.063,662.562,6.645],[1431.592,659.983,6.629]],
      [150001986,1,[1431.138,659.561,6.629]],
      [150001987,32,[1426.419,655.178,6.635]],
      [150001985,1,[1425.677,654.489,6.636]],
    ]],
    // S7
    [44,627,628,[191.189,591.257,59.567],[
      [150000238,1,[180.994,573.23,56.703],[178.934,568.202,56.143],[180.275,564.266,55.375],[181.491,562.203,54.846]],
      [150000266,1,[184.146,561.264,54.364],[187.29,560.828,55.148],[190.407,561.503,55.614],[193.815,562.059,55.659],[201.266,561.108,55.697],[216.325,557.3,55.796],[220.058,556.736,55.822]],
      [150041143,1,[222.468,556.372,55.839]],
      [150041147,1,[223.132,556.272,55.844],[227.501,555.714,55.875],[230.908,557.619,56.926]],
      [150041148,33,[242.85,558.673,56.926]],
      [150041149,1,[249.216,562.611,56.977]],
      [150041150,33,[257.445,567.937,57.264]],
    ]],
    // XSPORT
    [121,1270,1271,[1216.939,1134.931,32.237],[
      [150008134,32,[1216.965,1134.35,32.193]],
      [150008213,1,[1216.867,1126.064,31.911],[1214.358,1126.13,32.587],[1214.364,1099.602,34.417],[1212.775,1099.671,35.017]],
      [150008151,1,[1213.021,1091.328,35.508]],
      [150008140,1,[1213.024,1091.202,35.515],[1221.811,1081.546,34.464],[1226.333,1074.819,36.984]],
      [150008137,1,[1236.986,1057.693,37.992],[1243.93,1057.456,33.799]],
      [150008285,1,[1247.171,1057.357,33.447]],
      [150008286,1,[1247.796,1057.338,33.379],[1247.902,1054.189,33.599],[1249.244,1054.137,33.455]],
      [150008102,12,[1262.723,1054.17,30.106]],
      [150008278,1,[1263.948,1054.17,29.789],[1263.949,1053.354,29.861]],
    ]],
    // NA
    [142,1485,1486,[1121.861,791.334,140.18],[
      [150001178,1,[1119.695,790.857,140.244],[1118.665,789.454,140.235],[1118.93,788.025,140.267],[1120.039,786.782,140.307],[1121.968,786.438,140.264],[1123.421,787.153,140.285],[1124.134,788.397,140.274],[1124.054,789.879,140.249],[1123.288,790.884,140.179],[1121.861,791.334,140.18],[1122.076,792.865,140.179]],
      [150001301,1,[1123.237,792.836,140.115],[1132.289,787.992,139.954]],
      [150001297,12,[1137.666,786.667,137.06],[1137.824,787.977,137.079],[1137.269,789.008,137.134],[1141.311,790.557,134.645],[1142.342,788.136,133.822],[1143.362,788.209,133.749],[1148.309,791.431,130.95],[1151.191,794.438,129.124],[1151.436,795.173,128.838]],
      [150001045,1,[1152.406,795.958,128.029],[1167.972,796.279,128.029]],
      [150001302,1,[1175.149,798.683,128.029]],
      [150001495,2,[1176.278,800.117,128.029],[1179.161,803.777,128.029],[1184.838,810.987,128.029]],
    ]],
    // SCI
    [95,1181,1182,[986.459,981.875,97.213],[
      [150007014,1,[986.425,980.835,97.226]],
      [150007956,1,[982.357,977.553,97.228],[979.715,975.7,97.688],[977.851,974.765,97.774]],
      [150007957,1,[976.229,973.953,97.531],[972.319,972.364,98.163],[966.824,971.093,98.906],[961.276,970.615,99.191],[940.934,970.452,99.462],[913.248,970.418,99.193]],
      [150007418,1,[913.247,971.379,98.643]],
      [150006808,12,[913.143,975.203,97.1]],
      [150007206,1,[912.134,993.013,101.1]],
      [150007601,2,[912.131,1002.614,101.1],[912.128,1016.068,101.1],[912.126,1025.902,101.1]],
      [150007027,1,[915.194,1043.331,101.1]],
      [150007962,2,[915.315,1043.837,101.1],[916.897,1050.491,101.1],[920.044,1063.72,101.1]],
    ]],
    // CCT
    [155,1589,1590,[1088.521,1303.877,10.974],[
      [150006997,2,[1063.307,1301.491,10.9]],
      [150007570,2,[1059.811,1301.16,10.9]],
      [150007596,2,[1045.492,1299.594,10.907]],
      [150007597,2,[1042.946,1299.316,10.907],[1033.532,1289.454,11.603]],
    ]],
    // CHAPEL
    [34,506,507,[766.182,1279.13,34.591],[
      [150007025,1,[765.471,1278.641,34.621]],
      [150007065,12,[760.348,1273.99,36.66]],
      [150006787,1,[759.87,1273.501,36.66]],
      [150007015,1,[756.152,1269.814,36.66]],
      [150007366,1,[758.638,1258.913,36.66],[758.098,1258.471,36.66]],
      [150007283,12,[753.262,1253.998,38.587]],
      [150006983,1,[751.031,1251.819,37.549]],
      [150007364,1,[734.922,1269.394,33.8]],
      [150007361,1,[733.538,1270.816,33.8],[741.699,1278.071,38.503]],
      [150007384,2,[746.126,1281.745,38.503]],
      [150007913,2,[746.116,1283.091,38.503],[746.083,1287.504,38.503],[745.991,1299.88,38.503]],
    ]],
    // POND
    [10,142,143,[1021.372,1342.221,10.355],[
      [150007682,1,[1021.714,1343.629,10.193]],
      [150007684,32,[1023.009,1348.961,9.579]],
      [150007683,1,[1023.184,1349.681,9.496]],
      [150007518,12,[1025.581,1356.552,8.683],[1028.409,1355.204,8.745],[1030.311,1359.854,8.187]],
      [150006972,1,[1030.574,1360.523,8.107],[1045.157,1358.965,6.799]],
      [150007562,1,[1049.135,1379.914,5.036]],
      [150007101,1,[1046.968,1380.601,5.224],[1044.696,1381.765,5.375],[1042.53,1383.458,5.277],[1041.261,1385.839,5.058],[1040.732,1388.591,4.829],[1040.732,1391.026,4.838]],
      [150007421,1,[1041.072,1392.948,4.837]],
      [150007574,1,[1038.815,1396.54,4.871]],
      [150007485,1,[1037.032,1396.143,4.93],[1035.183,1395.844,4.99],[1033.003,1395.745,5.059],[1030.692,1396.108,5.126],[1028.693,1396.62,5.183]],
      [150006794,2,[1028.677,1420.247,4.944]],
    ]],
    // HALL
    [3,32,33,[1134.909,1540.394,5.541],[
      [150008516,1,[1112.072,1540.385,5.933]],
      [150008478,1,[1111.444,1515.088,5.392],[1109.131,1462.693,5.146],[1107.027,1450.106,5.068]],
      [150007337,1,[1101.257,1441.009,5.001]],
      [150007515,2,[1124.163,1432.837,5.442],[1128.13,1410.452,5.853],[1151.538,1401.818,6.2]],
    ]],
  ];
  for(const [way,a,b,first,rows] of paths){
    const row=ways.find(w=>w[0]===way&&w[1]===0)?.[3],i=row?.indexOf(a);
    if(i==null||i<0||row[i+1]!==b)continue;
    const [x,y]=points[a],dx=points[b][0]-x,dy=points[b][1]-y;
    const f=((first[0]-x)*dx+(first[1]-y)*dy)/(dx*dx+dy*dy);
    if(!(f>0&&f<1)||Math.hypot(first[0]-x-f*dx,first[1]-y-f*dy)>3.3)continue;
    // Preserve the original XY trace. Mark even sub-metre joins as inferred.
    const split=points.push([x+f*dx,y+f*dy])-1;
    heights[split]={junctionZ:walkAtMpd(first[2])};
    row.splice(i+1,0,split);
    let prev=put(...first);
    heights[prev].survey=true;
    ways.push(['access-'+way+'-'+a,0,'walk',[split,prev],2,'access']);
    appendRows(rows,prev);
  }
  // The independent stair flight shares two XYZ junctions with the lift route.
  // Keep the upper bridge separate from the path directly underneath it.
  if(ends[150001561]){
    network.fokLift=ends[150001561];
    appendRows([
      [150001514,1,[831.731,784.929,140.887]],
      [290054942,1,[831.64,782.717,140.887]],
      [290054944,12,[829.886,778.767,144.74]],
      [290054945,1,[829.475,777.842,144.74],[827.816,778.583,144.74],[828.214,779.496,144.74]],
      [290054946,12,[829.365,782.136,148.594]],
      [290054947,1,[829.685,782.87,148.594],[831.239,782.193,148.594],[830.919,781.474,148.594]],
      [290054948,12,[829.754,778.857,152.447]],
      [290054949,1,[829.401,778.064,152.447],[827.752,778.816,152.447],[828.083,779.572,152.447]],
      [290054950,12,[829.237,782.211,156.3]],
      [290054959,2,[830.274,784.601,156.3]],
    ],ends[290054941][1],ends[290054958][1]);
  }
  function appendRows(rows,prev,last){
    for(const [id,type,...xyz] of rows){
      const nodes=[prev];
      for(const p of xyz){
        const next=last!=null&&id===rows.at(-1)[0]&&p===xyz.at(-1)?last:put(...p);
        heights[next].survey=true;
        nodes.push(next);prev=next;
      }
      ends[id]=[nodes[0],prev];
      if(type===10)continue; // lift edges are never XY snapping targets
      if(id===150041715)network.highViewJunction=prev;
      if(id===150007657){
        approaches.H1A=nodes[5];
        network.poolWest=nodes[16]; // preserve the original pool-west link
        network.gardenPath=prev; // footpath junction below the BFC terrace, not a gate
      }
      ways.push([id,0,type===12?'stairs':type===2?'bridge':'walk',nodes,1,'access',type]);
    }
  }
  // A named path, crossing or pavement endpoint; never an inferred entrance.
  for(const [code,id] of Object.entries({C3:150007577,E5:150008444,E5A:150008253,
    H31:150008074,E4:150008120,E13:150008353,CW2:150001399,CW3:150001215,
    E12:150001985,S7:150041150,XSPORT:150008278})){
    if(ends[id])approaches[code]=ends[id][1];
  }
  return ends;
}

// A terrain sample can lie on a roof or a retaining wall. Applying an
// elevation correction at just one vertex produces a vertical step (notably
// by the pool). Blend the display approach only when this branch is used.
// Never touch the source graph, measured XYZ vertices, decks or lift stops.
function alignSurveyJunctions(path){
  for(const [i,p] of path.entries()){
    if(!Number.isFinite(p.junctionZ))continue;
    const step=path[i-1]?.survey?1:path[i+1]?.survey?-1:0;
    if(!step)continue;
    const correction=p.junctionZ-ground(p.x,p.y)-.7;
    const span=Math.max(12,Math.min(48,Math.abs(correction)*3));
    let d=0;
    for(let j=i;path[j];j+=step){
      const q=path[j];
      if(j!==i){
        if(q.z!=null||q.deck||q.junctionZ!=null||isTransfer(q))break;
        d+=distance(q,path[j-step]);
        if(d>=span)break;
      }
      q.z=ground(q.x,q.y)+.7+correction*(1-d/span);
      q.absolute=true;q.approachHeight=true;
    }
  }
}
