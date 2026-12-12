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

function walkSummary(points){
  let walk=0,climb=0,descent=0,stairs=0,lifts=isTransfer(points[0])?1:0,bridges=0,last='';
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],type=edgeType(a,b),length=Math.hypot(b.x-a.x,b.y-a.y);
    walk+=length;
    if(type!==last&&type==='stairs')stairs++;
    if(type!==last&&type==='bridge')bridges++;
    last=type;
    if(type!=='bridge'&&!a.deck&&!b.deck&&!isTransfer(a)&&!isTransfer(b)){
      const dz=(a.yasumoto&&b.yasumoto?b.z-a.z:ground(b.x,b.y)-ground(a.x,a.y))/1.15;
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
        const dz=(a.yasumoto&&b.yasumoto?b.z-a.z:ground(b.x,b.y)-ground(a.x,a.y))/1.15;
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
    const turn=heading===null?'':turnWord(leg.heading-heading),dir=compass(leg.heading),n=metres(leg.len);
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
function liftSteps(p,before,after){
  const owner=walkOwners.get(p.code),guide=liftGuides[p.code],name=owner?buildingName(owner):p.name||t('升降機');
  if(p.kind==='level')return [name+' · '+t('樓層轉換中')+' '+floorLabel(p)];
  if(guide&&!p.drawn)return (p.down?guide.down:guide.up).map(text=>t(text));
  // Drawn lifts with named ports: 「由北側入口（入1）進升降機，按 7 樓；出1 出門，往新亞。」
  if(p.drawn&&p.entry&&p.exit&&(p.entry.label||p.exit.label)){
    const press=f=>{const m=String(f).match(/^(\d+)\/F$/i);return m?t('{0} 樓',m[1]):f;};
    const portLabel=(label,fallback)=>{
      const numbered=/^(出入口|入|出)(\d+)$/.exec(label||'');
      if(!numbered)return t(label||fallback);
      const kind=numbered[1]==='出入口'?'出入口 {0}':numbered[1]==='入'?'入口 {0}':'出口 {0}';
      return t(kind,numbered[2]);
    };
    // A hand-drawn side note describes an exit. Do not tell a traveller
    // entering on that side to head back to the same destination.
    const entrySide=p.entry.side&&!/往|天橋/.test(p.entry.side)?p.entry.side:'';
    const door=portLabel(p.entry.label,'入口');
    const entry=t('{0}（{1}）',entrySide?t('{0}（{1}）',t(entrySide),door):door,p.from||t('待核'));
    return [t('在{0}從{1}乘升降機到 {2}，經{3}離開{4}。',name,entry,press(p.to||'?'),portLabel(p.exit.label,'出口'),p.exit.side?t('，{0}',t(p.exit.side)):'')];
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
    const p=pts[i];run.push(p);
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
