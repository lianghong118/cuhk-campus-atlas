// Geometry: © OpenStreetMap contributors, ODbL. Ways 136995433 (bridge),
// 1492178658 and 1548082087 (approaches), elevator node 13674323072.
// Floor connection: CUHK Engineering visitor directions and project confirmation.
// Deck elevation is illustrative. The physical bridge has a single shared deck.
const engineeringLift={x:910.79,y:1173.43};
const engineeringDeck=[
  {x:910.16,y:1158.13},{x:893.35,y:1158.27},
  {x:871.87,y:1158.40},{x:845.61,y:1158.17}
];
const engineeringLabel='蒙民偉工程學大樓 9/F ↔ 何善衡工程學大樓 5/F';
function engineeringDeckZ(){
  const mong=walkOwners.get('H32').figureShapes[0],ho=walkOwners.get('H25').figureShapes[0];
  return Math.min(mong.z+mong.h-2,ho.z+ho.h-2,Math.max(mong.z+mong.h*.75,ho.z+ho.h*.32));
}
function engineeringUpper(p){return p.code==='H32'&&isTransfer(p)&&(p.down?p.from:p.to)==='9F';}
function engineeringSegment(){
  const old=stationShawTrace[7];
  return [{...old,...engineeringLift,to:'9F'},...engineeringDeck.map((p,i)=>({...p,kind:'walk',deck:'engineering',incoming:i===2?'bridge':'walk'}))];
}
function alignEngineeringLink(path){
  // Upgrade just the untouched old connection; never replace hand-moved vertices.
  const i=path.findIndex(engineeringUpper);
  if(i<0||path.length+4>12000)return path;
  const shaft=path[i],old=stationShawTrace[7],next=path[i+(shaft.down?-1:1)],landing=stationShawTrace[8];
  if(shaft.x!==old.x||shaft.y!==old.y||!next||next.x!==landing.x||next.y!==landing.y||next.kind!=='bridge')return path;
  const corrected=engineeringSegment();corrected[0]={...shaft,...engineeringLift,down:false};
  const tail={...next,deck:'engineering',incoming:'walk'};
  if(shaft.down){corrected[0].from=shaft.to;corrected[0].to=shaft.from;}
  const replacement=[...corrected,tail];
  const result=path.slice(),start=shaft.down?i-1:i;
  const arranged=shaft.down?reverseWalk(replacement):replacement;
  arranged[0].incoming=path[start].incoming;
  result.splice(start,2,...arranged);
  return result;
}
// Lee Shau Kee north lift and walkway: OSM node 13674323073, way 1492178660.
// Footbridge way 188010214 meets United Road way 33412236 at a shared node.
const leeLift={x:499.17,y:981.53},leeExit={x:499.02,y:972.95},unitedRoad={x:498.15,y:931.31};
const leeDeckZ=()=>ground(unitedRoad.x,unitedRoad.y)+.7;
function alignLeeLink(path){
  const i=path.findIndex(p=>isTransfer(p)&&p.code==='H23A');
  if(i<0||path[i].leeRevision||path.length+2>12000)return path;
  const q=path[i],floor=q.down?'from':'to';
  if(!['3F','4F'].includes(q[floor])||q.x!==leeLift.x||q.y!==leeLift.y)return path;
  const shaft={...q,[floor]:'3F',leeRevision:1};
  const result=path.slice();result[i]=shaft;
  const nextIndex=i+(q.down?-1:1),next=path[nextIndex];
  if(!next)return result;
  const oldBridge=next.x===522.67&&next.y===935.6&&next.kind==='bridge';
  const known=oldBridge||['XUCWT','H28'].some(code=>{
    const [x,y]=routeAnchors.get(code);return next.x===x&&next.y===y;
  });
  if(!known)return result;
  const exit={...leeExit,kind:'walk',deck:'lee'},road={...unitedRoad,kind:'walk',deck:'lee'};
  if(q.down){exit.incoming='bridge';shaft.incoming='walk';result.splice(i-(oldBridge?1:0),oldBridge?1:0,road,exit);}
  else {exit.incoming='walk';road.incoming='bridge';result.splice(i+1,oldBridge?1:0,exit,road);}
  return result;
}
function addFootbridge(items,project,depth,a,b,z){
  const len=Math.hypot(b.x-a.x,b.y-a.y),nx=1.9*(b.y-a.y)/len,ny=1.9*(a.x-b.x)/len;
  const corners=[[a.x-nx,a.y-ny],[b.x-nx,b.y-ny],[b.x+nx,b.y+ny],[a.x+nx,a.y+ny]];
  const surface=(ring,h)=>ring.map(([x,y])=>project([x,y,h]));
  const top=surface(corners,z),low=surface(corners,z-1.3);
  const order=depth((a.x+b.x)/2,(a.y+b.y)/2,z);
  items.push({structure:true,points:top,fill:'#cfddd2',stroke:'#385e58',order});
  for(const [i,j] of [[0,1],[2,3]]){
    items.push({structure:true,points:[low[i],low[j],top[j],top[i]],fill:'#608780',stroke:'#41625c',order:order-.1});
    const rail=surface([corners[i],corners[j]],z+1.2);
    items.push({structure:true,rail,order:order+.1});
  }
}
function drawLiftMarker(project,scale,code,{x,y},z,floor){
  const base=project([x,y,walkOwners.get(code).figureShapes[0].z+.4]),top=project([x,y,z]);
  line([base,top],'#fff9e8',4);line([base,top],'#176454',2,[3,2]);dot(top,3,'#176454');
  if(scale>1.55){
    const busy=[];
    label(top,floor,busy,false,'#176454');
    if(code==='H32'){const ho=engineeringDeck.at(-1);label(project([ho.x,ho.y,z]),'5/F',busy,false,'#176454');}
  }
}
function focusEngineeringLink(lee=false){
  leaveExterior();
  if(pointMode){
    if(lee){
      const start=snapNode(entryNodes.H23A),end=snapNode(anchors['2275708282']);
      picks=[{snap:start,point:start.point,label:'李兆基樓北側升降機'},{snap:end,point:end.point,label:'聯合路'}];
    }else{
      picks=['H32','H25'].map(code=>{
        const b=walkOwners.get(code),snap=snapNode(entryNodes[code]);
        return {b,snap,point:{x:b.point[0],y:b.point[1]}};
      });
    }
    pickSlot=1;computeTrip();
  }else if(mode==='history'&&active!==latest)setYear(latest);
  Object.assign(view,{x:lee?499:877,y:lee?956:1164,zoom:8.5,tilt:walkEditing?Math.PI/2:.70,angle:walkEditing?0:-.06});
  redraw();
}

// Lift positions and corridor bends follow OSM ways 1492178655–57.
// Chan Bridge (way 230183235) ends on the path toward Adam Schall Residence.
const collegeLinks={
  H30:{shaft:{x:1047.63,y:980.17},bend:{x:1034.18,y:982.85},exit:{x:1018.98,y:910.82},
    lower:'13233153897',upper:'13674323070',end:'13674323070',floor:'7F',rise:20,
    lowLabel:'國際生舍堂側入口',highLabel:'新亞書院側出口',url:'https://www.na.cuhk.edu.hk/access-to-new-asia/'},
  U11:{shaft:{x:594.8,y:750.08},lowerBend:{x:588.42,y:749.48},exit:{x:616.43,y:750.3},bridgeEnd:{x:634.76,y:750.29},
    lower:'13674323065',upper:'2387139730',end:'2385966451',floor:'10F',rise:29,base:'G/F',
    lowLabel:'和聲書院側 G/F 入口',highLabel:'湯若望宿舍側橋頭',url:'https://wacc.osa.cuhk.edu.hk/wp-content/uploads/SENS/accessibility-accessible-entrance-upper.pdf'}
};
function collegeDeckZ(link){
  const end=link.bridgeEnd||link.exit;
  return ground(end.x,end.y)+.7;
}
function collegePath(path){
  return path.flatMap(p=>{
    const link=collegeLinks[p.code];
    if(!link||!isTransfer(p))return [p];
    const segment=[];
    if(link.lowerBend)segment.push({...link.lowerBend,kind:'walk'});
    segment.push({...p,...link.shaft,from:link.base||'',to:link.floor,down:false});
    if(link.bend)segment.push({...link.bend,kind:'walk',deck:p.code,incoming:'walk'});
    segment.push({...link.exit,kind:'walk',deck:p.code,incoming:'walk'});
    if(link.bridgeEnd)segment.push({...link.bridgeEnd,kind:'walk',deck:p.code,incoming:'bridge'});
    const result=p.down?reverseWalk(segment):segment;
    result[0].incoming=p.incoming;
    return result;
  });
}
