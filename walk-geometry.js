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
  const upper={C39B:'5F',H32:'9F',C34B:'4F',H30:'7F',H23A:'3F',U11:'10F',C38:'4F'}[code];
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
    if(isTransfer(p))Object.assign(copy,{from:p.to,to:p.from,down:!p.down});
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
    } while(end+1<path.length && !isTransfer(path[end]) && edgeType(path[end],path[end+1])==='bridge');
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
    const h=upperWalk||type!=='walk'||length<8 ? start+(end-start)*f :
      z+wa*(start-ground(a.x,a.y)-.7)+wb*(end-ground(b.x,b.y)-.7);
    return [x,y,h];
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
