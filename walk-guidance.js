// Turn-by-turn text, route summary and network-gap diagnosis for planner trips.
// Directions are derived from the same points the map draws and the dot plays back.
const walkText=(tc,sc,en)=>typeof language==='undefined'?tc:language==='en'?en:language==='zh-Hans'?sc:tc;
const compassNames=['北','東北','東','東南','南','西南','西','西北'];
const bearing=(a,b)=>(Math.atan2(b.x-a.x,a.y-b.y)*180/Math.PI+360)%360;
const compass=deg=>t(compassNames[Math.round(deg/45)%8]);
const metres=n=>Math.max(5,Math.round(n/5)*5);

// Lift instructions. Sources: CUHK Walk for Green map notes ("Express lift to 9/F / 10/F"),
// CUHK walking-route map (route D), New Asia access page, community shortcut guide,
// and the project's on-site confirmations recorded in engineering-link.js.
const liftGuides={
  H23A:{up:['由百萬大道／大學圖書館一側進入李兆基樓，往大樓北側升降機。','乘升降機按 3 樓。','出升降機向右（北），經天橋往聯合路。'],
    down:['由聯合路經天橋進入李兆基樓 3/F。','乘北側升降機到地面入口層（樓層名稱待核）。','出升降機後往南，前往百萬大道／大學圖書館。']},
  H32:{up:['由苗圃徑一側的低層入口進入蒙民偉工程學大樓，找快速升降機。','乘升降機按 9 樓。','出升降機到 9/F，在高錕像旁經天橋往何善衡工程學大樓 5/F 平台。'],
    down:['由何善衡工程學大樓 5/F 平台經天橋進入蒙民偉工程學大樓 9/F。','乘快速升降機按地下（G/F）。','出升降機後往苗圃徑方向下山。']},
  H30:{up:['由國際生舍堂一側入口進入蒙民偉樓。','乘升降機按 7 樓。','出升降機穿過大樓，由新亞書院側出口離開，直行往新亞書院。往合一亭可出門右轉上坡。'],
    down:['由新亞書院一側在 7/F 進入蒙民偉樓。','乘升降機到地面入口層（社群資料稱地下，待核）。','出升降機後由國際生舍堂一側離開。']},
  U11:{up:['由和聲書院一側 G/F 入口進入陳震夏宿舍。','乘快速升降機按 10 樓。','出升降機後過陳橋，到湯若望宿舍旁的橋頭。'],
    down:['由湯若望宿舍一側橋頭經陳橋進入陳震夏宿舍 10/F。','乘升降機按 G/F。','出升降機由和聲書院一側 G/F 入口離開。']},
  C34B:{up:['由大學道旁行人路的入口進入五旬節會樓低座。','乘升降機按 4 樓。','出升降機經 4/F 天橋向西離開。'],
    down:['由西面天橋進入五旬節會樓低座 4/F。','乘升降機按地下（G/F）。','出升降機由大學道一側入口離開。']}
};

function walkingRise(a,b){
  const z=p=>p.survey||p.approachHeight||p.yasumoto?p.z:ground(p.x,p.y)+.7;
  return (z(b)-z(a))/1.15;
}
function walkSummary(points){
  let walk=0,climb=0,descent=0,stairs=0,lifts=isTransfer(points[0])?1:0,bridges=0,last='';
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],type=edgeType(a,b),length=Math.hypot(b.x-a.x,b.y-a.y);
    walk+=length;
    if(type!==last&&type==='stairs')stairs++;
    if(type!==last&&type==='bridge')bridges++;
    last=type;
    if(type!=='bridge'&&!a.deck&&!b.deck&&!isTransfer(a)&&!isTransfer(b)){
      const dz=walkingRise(a,b);
      if(dz>0)climb+=dz;else descent-=dz;
    }
    if(isTransfer(b))lifts++;
  }
  const minutes=Math.max(1,Math.round(walk/75+climb/12+lifts));
  return {walk,climb,descent,stairs,lifts,bridges,minutes};
}

// Round 2: instructions are built from merged legs, not from every drawn vertex.
// 1. Douglas-Peucker (8 m) finds the real corners; the drawn path itself is untouched.
// 2. Footbridges of 10 m or more stay separate legs (they are landmarks).
// 3. Neighbouring legs merge when their bearings differ by less than 35°, or when either is
//    a jog shorter than 15 m; pieces under 8 m join a neighbouring leg; stair pieces inside a leg are counted, not listed.
// 4. A turn is announced only above 40°.
function cornerIndexes(run,tolerance=8){
  const keep=new Set([0,run.length-1]);
  (function split(i,j){
    if(j-i<2)return;
    const a=run[i],b=run[j],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    let worst=0,index=-1;
    for(let k=i+1;k<j;k++){
      const p=run[k],d=Math.abs(dy*p.x-dx*p.y+b.x*a.y-b.y*a.x)/len;
      if(d>worst){worst=d;index=k;}
    }
    if(worst>tolerance){keep.add(index);split(i,index);split(index,j);}
  })(0,run.length-1);
  return keep;
}
function turnWord(delta){
  const d=((delta+540)%360)-180;
  if(Math.abs(d)>150)return t('掉頭，');
  if(d>40)return t('右轉，');
  if(d<-40)return t('左轉，');
  return '';
}
const angleGap=(a,b)=>Math.abs(((a-b+540)%360)-180);
function runLegs(run){
  const types=run.map((p,i)=>i?edgeType(run[i-1],p):null);
  const corners=cornerIndexes(run);
  // Keep both ends of every footbridge of 10 m or more.
  for(let i=1;i<run.length;){
    if(types[i]!=='bridge'){i++;continue;}
    let j=i,len=0;
    while(j<run.length&&types[j]==='bridge'){len+=Math.hypot(run[j].x-run[j-1].x,run[j].y-run[j-1].y);j++;}
    if(len>=10){corners.add(i-1);corners.add(j-1);}
    i=j;
  }
  const cut=[...corners].sort((a,b)=>a-b),legs=[];
  for(let c=1;c<cut.length;c++){
    const leg={from:cut[c-1],to:cut[c],len:0,stairs:0,stairLen:0,bridgeLen:0,climb:0,descent:0};
    let last='';
    for(let i=leg.from+1;i<=leg.to;i++){
      const a=run[i-1],b=run[i],len=Math.hypot(b.x-a.x,b.y-a.y),type=types[i];
      leg.len+=len;
      if(type==='stairs'){leg.stairLen+=len;if(last!=='stairs')leg.stairs++;}
      if(type==='bridge')leg.bridgeLen+=len;
      last=type;
      if(type!=='bridge'&&!a.deck&&!b.deck&&!isTransfer(a)&&!isTransfer(b)){
        const dz=walkingRise(a,b);
        if(dz>0)leg.climb+=dz;else leg.descent-=dz;
      }
    }
    if(leg.len>=.5)legs.push(leg);
  }
  const head=leg=>bearing(run[leg.from],run[leg.to]);
  const isBridge=leg=>leg.bridgeLen>=10&&leg.bridgeLen>leg.len*.5;
  const merged=[];
  for(const leg of legs){
    const prev=merged.at(-1);
    if(prev&&!isBridge(prev)&&!isBridge(leg)&&(angleGap(head(prev),head(leg))<35||leg.len<15||prev.len<15)){
      prev.to=leg.to;
      for(const k of ['len','stairs','stairLen','bridgeLen','climb','descent'])prev[k]+=leg[k];
    }else merged.push({...leg});
  }
  // A stub under 8 m (e.g. lift door to bridge) is folded into its neighbour.
  for(let i=0;i<merged.length&&merged.length>1;){
    const leg=merged[i];
    if(leg.len>=8){i++;continue;}
    const next=merged[i+1],prev=merged[i-1];
    if(next)next.from=leg.from;else prev.to=leg.to;
    for(const k of ['len','stairs','stairLen','bridgeLen','climb','descent'])(next||prev)[k]+=leg[k];
    merged.splice(i,1);
  }
  return merged.map(leg=>({...leg,heading:head(leg),bridge:isBridge(leg)}));
}
function runSteps(run,heading){
  const steps=[];
  for(const leg of runLegs(run)){
    const turn=heading===null?'':turnWord(leg.heading-heading),dir=compass(leg.heading),n=leg.len<5?Math.max(1,Math.round(leg.len)):metres(leg.len);
    const up=leg.climb-leg.descent;
    const slope=leg.bridge?'':leg.climb>=3&&up>=0?t('（上坡約 {0} 米）',Math.round(leg.climb)):leg.descent>=3&&up<0?t('（下坡約 {0} 米）',Math.round(leg.descent)):'';
    let text;
    if(leg.bridge)text=t('向{0}過天橋約 {1} 米',dir,n);
    else if(leg.stairLen>=leg.len*.8)text=t(up>=0?'向{0}上樓梯約 {1} 米':'向{0}落樓梯約 {1} 米',dir,n);
    else text=t('向{0}走約 {1} 米',dir,n)+(leg.stairs?t('，途經 {0} 段樓梯',leg.stairs):'');
    steps.push(turn+text+slope);
    heading=leg.heading;
  }
  return {steps,heading};
}
function doorLabel(label,fallback){
  const numbered=/^(出入口|入|出)(\d+)$/.exec(label||'');
  if(!numbered)return t(label||fallback);
  const kind=numbered[1]==='出入口'?'出入口 {0}':numbered[1]==='入'?'入口 {0}':'出口 {0}';
  return t(kind,numbered[2]);
}
function doorText(p,fallback='入口'){
  const role=p.role==='in'?walkText('只入','只进','entry only'):p.role==='out'?walkText('只出','只出','exit only'):'';
  return [doorLabel(p.label,fallback),role].filter(Boolean).join(' · ');
}
function doorSource(p){
  if(p.proposed)return walkText('推定接駁，現場待核','推定连接，现场待核','Inferred link · unverified');
  if(p.estimated)return walkText('手繪樓層，門位推定，現場待核','手绘楼层，门位推定，现场待核','Drawn floor · estimated door · unverified');
  return walkText('手繪出入口，現場待核','手绘出入口，现场待核','Drawn door · unverified');
}
function entranceNotice(){
  const [a,b]=picks.map(p=>p?.port);
  if(!a||!b||a.lift!==b.lift)return '';
  if(a===b)return walkText('已選同一出入口，請改選另一樓層。','已选同一出入口，请改选另一楼层。',
    'Same door selected. Choose a different floor.');
  if(!tripGap?.oneWay)return '';
  const blocked=b.role==='in'?b:a.role==='out'?a:null;
  if(!blocked)return '';
  return blocked.code+' '+blocked.floor+' · '+doorText(blocked)+walkText(
    '。手繪圖不支援此方向，請改選出入口。','。手绘图不支持此方向，请改选出入口。',
    '. This direction is unavailable in the drawing. Choose a different door.');
}
function transferNotes(points){
  const lifts=points.filter(p=>p.drawn&&isTransfer(p));
  const has=(code,floor)=>lifts.some(p=>p.code===code&&(!floor||p.from===floor||p.to===floor));
  const notes=[];
  if(has('U11')&&netMode==='proposed')notes.push(walkText('陳震夏宿舍門位及陳橋標高為推定，請向宿舍確認通行安排。',
    '陈震夏宿舍门位及陈桥标高为推定，请向宿舍确认通行安排。',
    'Hostel door positions and Chan Bridge elevation are estimated. Check access with Chan Chun Ha Hostel.'));
  if(has('H32','4/F')&&netMode==='proposed')notes.push(walkText('工程大樓 4/F 接口高度為推定，轉層請看路牌。',
    '工程大楼 4/F 接口高度为推定，换层请看路牌。',
    'The engineering 4/F landing height is estimated. Follow signs to change levels.'));
  if(lifts.some(p=>p.entry?.role==='in'))notes.push(walkText('手繪圖標示只入，實際方向待核。',
    '手绘图标示只进，实际方向待核。','Entry-only markings come from the drawing. Check signs on site.'));
  return notes.join(' ');
}
function liftSteps(p,before,after){
  const owner=walkOwners.get(p.code),guide=liftGuides[p.code],name=owner?buildingName(owner):p.name||t('升降機');
  if(p.surveyId===150001561)return [name+' · '+t(p.down?'乘升降機下行':'乘升降機上行')+' · '+floorLabel(p)+walkText(
    '。上端接新亞坊天橋，下端接步道。數字為標高，樓層編號及通行安排待核。',
    '。上端接新亚坊天桥，下端接步道。数字为标高，楼层编号及通行安排待核。',
    '. The upper landing meets the New Asia Circle bridge, the lower one a path. These are elevations. Check floor numbers and access on site.')];
  if(p.kind==='level')return [name+' · '+t('樓層轉換中')+' '+floorLabel(p)];
  if(guide&&!p.drawn)return (p.down?guide.down:guide.up).map(text=>t(text));
  if(p.drawn&&p.entry&&p.exit&&(p.entry.label||p.exit.label)){
    const entry=doorText(p.entry),exit=doorText(p.exit,'出口');
    const ride=t(p.down?'乘升降機下行':'乘升降機上行');
    // Side labels identify a door. Reaching that door does not entail crossing the bridge.
    const side=p.exit.side?' · '+t(p.exit.side):'';
    const approach=p.entry.side&&!/往|天橋/.test(p.entry.side)?t(p.entry.side)+' · ':'';
    return [name+' · '+ride+' · '+p.from+' ('+approach+entry+') → '+p.to+' ('+exit+')'+side];
  }
  const exit=after?' '+t('出升降機後往{0}。',compass(bearing(p,after))):'';
  return [t(p.down?'在{0}乘升降機下行，{1} → {2}。':'在{0}乘升降機上行，{1} → {2}。',name,p.from||t('待核'),p.to||t('待核'))+exit];
}
function tripGuidance(trip){
  if(!trip)return [];
  const pts=trip.points,out=[];
  let run=[pts[0]],heading=null;
  if(isTransfer(pts[0]))out.push(...liftSteps(pts[0],null,pts[1]));
  const flush=()=>{
    if(run.length>1){const r=runSteps(run,heading);out.push(...r.steps);heading=r.heading;}
  };
  for(let i=1;i<pts.length;i++){
    const p=pts[i],prev=pts[i-1];
    // A run of switchbacks points almost back to its starting position.
    // Give the actual stair direction instead of a misleading compass bearing.
    if(p.surveyId>=290054944&&p.surveyId<=290054950){
      flush();
      while(pts[i+1]?.surveyId>=290054944&&pts[i+1]?.surveyId<=290054950)i++;
      const end=pts[i],up=end.z>prev.z;
      out.push(up?walkText('沿新亞坊樓梯上行至天橋。','沿新亚坊楼梯上行至天桥。','Climb the New Asia Circle stairs to the footbridge.'):
        walkText('從天橋沿新亞坊樓梯下行至步道。','从天桥沿新亚坊楼梯下行至步道。','Descend the New Asia Circle stairs from the footbridge to the path.'));
      heading=null;run=[end];continue;
    }
    // These flags describe the incoming edge. Announce before traversing it
    // in either direction. Adjacent crossing / refuge segments share a cue.
    if(p.surveyId&&((p.crossing&&!prev.crossing)||(p.uncertainLevel&&!prev.uncertainLevel))){
      flush();run=[prev];
      out.push(p.crossing?walkText('前方有過路處或車輛出入口，請按現場指示通行。',
        '前方有过路处或车辆出入口，请按现场指示通行。','Crossing or driveway ahead. Follow signs on site.'):
        walkText('前方步道高差較大，轉層方式待核。','前方步道高差较大，换层方式待核。',
          'Level change ahead. The connection between levels is unverified.'));
    }
    if(p.viaProposed&&(p.survey||prev.survey)){
      flush();run=[p];heading=null;
      out.push(walkText('此處為手繪線與行人路網的推定接駁，請核對路牌。',
        '此处为手绘线与行人路网的推定连接，请核对路牌。',
        'The junction between the drawing and mapped path is inferred. Check signs here.'));
      continue;
    }
    run.push(p);
    if(p.deck==='mall-join'){
      flush();
      out.push(walkText('北橋與百萬大道有高差。轉層位置待核，請看路牌。','北桥与百万大道有高差。换层位置待核，请看路牌。','Follow signs between the north bridge and the Mall. The level change is unverified.'));
      heading=null;run=[p];continue;
    }
    if(p.yasumoto){
      flush();
      out.push(t(trip.yasumoto==='stairs'?'進入康本國際學術園，沿樓梯上行，接往上層步行通道。':'進入康本國際學術園，沿扶手電梯上行，接往上層步行通道。'));
      while(pts[i+1]?.yasumoto)i++;
      heading=null;run=[pts[i]];
      continue;
    }
    if(isTransfer(p)){
      flush();
      out.push(...liftSteps(p,pts[i-1],pts[i+1]));
      heading=null;run=[p];
    }
  }
  flush();
  return out;
}

// Undirected components show where the published network stops.
let networkComponents=null;
function componentOf(index){
  if(!networkComponents){
    networkComponents=new Int32Array(adjacency.length).fill(-1);
    const undirected=adjacency.map(()=>[]);
    adjacency.forEach((edges,a)=>edges.forEach(({to})=>{undirected[a].push(to);undirected[to].push(a);}));
    let id=0;
    for(let s=0;s<adjacency.length;s++){
      if(networkComponents[s]>=0)continue;
      const stack=[s];networkComponents[s]=id;
      while(stack.length){const a=stack.pop();for(const b of undirected[a])if(networkComponents[b]<0){networkComponents[b]=id;stack.push(b);}}
      id++;
    }
  }
  return networkComponents[index];
}
let componentSizes=null;
function componentSize(index){
  if(!componentSizes){
    componentSizes=new Map();
    for(let i=0;i<adjacency.length;i++){const c=componentOf(i);componentSizes.set(c,(componentSizes.get(c)||0)+1);}
  }
  return componentSizes.get(componentOf(index));
}
function networkGap(start,end){
  const ca=componentOf(start.edge.a),cb=componentOf(end.edge.a);
  if(ca===cb)return {oneWay:true};
  const A=[],B=[];
  for(let i=0;i<netPoints.length;i++){
    const c=componentOf(i);
    if(c===ca)A.push(i);else if(c===cb)B.push(i);
  }
  let best=Infinity,pair=null;
  for(const i of A){
    const p=netPoints[i];
    for(const j of B){
      const q=netPoints[j],d=Math.abs(p.x-q.x)+Math.abs(p.y-q.y);
      if(d<best*1.42&&distance(p,q)<best){best=distance(p,q);pair=[i,j];}
    }
  }
  return pair&&{a:netPoints[pair[0]],b:netPoints[pair[1]],length:best,sizes:[A.length,B.length]};
}
