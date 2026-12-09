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
// Round 1: the H25 5/F podium opens at grade onto the walk toward Lady Shaw Building
// (hand-drawn trace point 9). With the LandsD DTM that ground is ~94 mPD, about 40 m above
// the H32 Nursery Path entrance (~54 mPD): consistent with an express lift G/F → 9/F.
const engineeringPodium={x:839.1628048000448,y:1080.0035493472315};
function engineeringDeckZ(){
  const model=typeof facadeDeck==='function'?facadeDeck('engineering'):null;if(model!=null)return model;
  const mong=walkOwners.get('H32').figureShapes[0],ho=walkOwners.get('H25').figureShapes[0];
  const terrain=ground(engineeringPodium.x,engineeringPodium.y)+.7;
  return Math.min(mong.z+mong.h-2,ho.z+ho.h-2,typeof landsdTerrain!=='undefined'?terrain:Math.max(mong.z+mong.h*.75,ho.z+ho.h*.32));
}
function engineeringUpper(p){return p.code==='H32'&&isTransfer(p)&&(p.down?p.from:p.to)==='9F';}
function engineeringSegment(){
  const old=stationShawTrace[7];
  // Lower floor G/F: community shortcut guide ("搭升降機至地下"); Walk for Green map: express lift to 9/F.
  return [{...old,...engineeringLift,from:old.from||'G/F',to:'9F'},...engineeringDeck.map((p,i)=>({...p,kind:'walk',deck:'engineering',incoming:i===2?'bridge':'walk'}))];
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
const leeDeckZ=()=>(typeof facadeDeck==='function'?facadeDeck('lee'):null)??ground(unitedRoad.x,unitedRoad.y)+.7;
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
// Round 2: a lift is drawn as a solid shaft (about 3 m square) with a tick at each floor,
// so it reads as a vertical structure rather than a thin line. Used by both maps and the route views.
function drawLiftShaft(project,x,y,low,high,style={}){
  // 實景立面：電梯井在模型樓內的部分以半透明虛線透視顯示，露出樓外的部分照常實色。
  const count=Math.max(2,Math.ceil((high-low)/2)+1),steps=count-1;
  const runs=typeof facadeRuns==='function'&&high>low?facadeRuns(Array.from({length:count},(_,i)=>[x,y,low+(high-low)*i/steps]),project):null;
  if(!runs)return drawShaftPiece(project,x,y,low,high,style,false,true);
  let top;
  runs.forEach((run,i)=>{
    const end=i+1<runs.length?runs[i+1].from:steps;
    const lo=low+(high-low)*run.from/steps,hi=low+(high-low)*end/steps;
    top=drawShaftPiece(project,x,y,lo,hi,style,run.hidden,i===runs.length-1);
  });
  return top;
}
function drawShaftPiece(project,x,y,low,high,{fill='#1f7a66',edge='#0d4a3e',active=false}={},ghost=false,cap=true){
  const r=2.2,ring=[[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]];
  if(ghost){
    const bottom=ring.map(([a,b])=>project([a,b,low])),top=ring.map(([a,b])=>project([a,b,high]));
    ctx.save();ctx.globalAlpha=.55;
    ring.forEach((_,i)=>{const j=(i+1)%4;polygon([bottom[i],bottom[j],top[j],top[i]],fill+'40');});
    ctx.setLineDash([4,3]);
    for(let i=0;i<4;i++)line([bottom[i],top[i]],'#e9fff4',1.6,[4,3]);
    for(let i=0;i<4;i++)line([bottom[i],top[i]],edge,1,[4,3]);
    if(cap)polygon(top,'#e9f5ee99','#0d4a3e',.8);
    ctx.restore();
    return top;
  }
  const bottom=ring.map(([a,b])=>project([a,b,low])),top=ring.map(([a,b])=>project([a,b,high]));
  const sides=ring.map((_,i)=>{const j=(i+1)%4;return [bottom[i],bottom[j],top[j],top[i]];})
    .sort((a,b)=>(a[0][1]+a[1][1])-(b[0][1]+b[1][1]));
  sides.forEach((face,i)=>polygon(face,i<2?edge+'cc':fill+(active?'':'e6'),'#fffbeb',.6));
  polygon(top,'#e9f5ee','#0d4a3e',.8);
  const step=3.6*1.15,count=Math.min(40,Math.floor((high-low)/step));
  for(let k=1;k<=count;k++){
    const z=low+k*step;if(z>=high-.5)break;
    const tick=ring.map(([a,b])=>project([a,b,z]));
    path(tick,true);ctx.strokeStyle='#fffbeb';ctx.lineWidth=.7;ctx.stroke();
  }
  return top;
}
function drawLiftMarker(project,scale,code,{x,y},z,floor){
  const shape=walkOwners.get(code).figureShapes[0],top=project([x,y,z]);
  drawLiftShaft(project,x,y,shape.z+.4,z);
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
      picks=[anchorPick('2389077300',{label:'李兆基樓北側升降機'}),anchorPick('2275708282',{label:'聯合路'})];
    }else{
      picks=[['H32','10026093827'],['H25','14080034298']].map(([code,id])=>{
        const b=walkOwners.get(code);return {...anchorPick(id),b,point:{x:b.point[0],y:b.point[1]}};
      });
    }
    pickSlot=1;computeTrip();
  }else if(mode==='history'&&active!==latest)setYear(latest);
  Object.assign(view,{x:lee?499:877,y:lee?956:1164,zoom:8.5,tilt:.70,angle:-.06});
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
    lowLabel:'和聲書院側 G/F 入口',highLabel:'湯若望宿舍側橋頭',url:'https://wacc.osa.cuhk.edu.hk/wp-content/uploads/SENS/accessibility-accessible-entrance-upper.pdf'},
  // Round 1: OSM indoor way 1204917332 with elevator node 5265882264 joins entrance 4426450236
  // (University Avenue footway) to entrance 2231893464 on footbridge way 213508866.
  // Floors: Walk for Green map "4/F Pentecostal Mission Hall Complex (Low Block)"; community guide "升降機至地下".
  C34B:{shaft:{x:1091.16,y:1087.9},exit:{x:1089.17,y:1085.74},bridgeEnd:{x:1067.34,y:1088.3},
    lower:'4426450236',upper:'2231893464',end:'2231893464',floor:'4F',rise:14,base:'G/F',
    lowLabel:'大學道側 G/F 入口',highLabel:'4/F 天橋出口',url:'https://srsdo.cuhk.edu.hk/en-gb/walk-for-green/how-it-works/'}
};
function collegeDeckZ(link){
  const model=typeof facadeDeck==='function'?facadeDeck(Object.keys(collegeLinks).find(k=>collegeLinks[k]===link)):null;if(model!=null)return model;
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
