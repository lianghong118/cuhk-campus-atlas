// Typed endpoint search for the two-point walk planner.
// Matches Traditional and Simplified Chinese, English, Atlas building codes and the
// official abbreviations in place-aliases.js. Selecting a result calls choosePlace().
const searchSimplified=new Map();
// Character pairs from the Simplified locale table let mixed input such as 「蒙民伟樓」 match.
for(const [hant,hans] of Object.entries(atlasTranslations['zh-Hans'])){
  if(hant.length!==hans.length||hant.length>40)continue;
  for(let i=0;i<hans.length;i++)if(hans[i]!==hant[i]&&!searchSimplified.has(hans[i]))searchSimplified.set(hans[i],hant[i]);
}
const searchKey=value=>[...String(value).normalize('NFKC').toLowerCase()]
  .map(c=>searchSimplified.get(c)||c).join('').replace(/[\s·・.,，、'’‘()（）\-–—_/]+/g,'');

// Fixed endpoints for the tested floor connections. Each one binds to a published OSM node.
const linkPlaces=[
  {id:'lee-lift',code:'H23A',anchor:'2389077300',label:'李兆基樓北側升降機',floor:'',terms:['Lee Shau Kee north lift','李兆基楼北侧升降机','LSK lift']},
  {id:'lee-bridge',code:'H23A',anchor:'1986352068',label:'李兆基樓 3/F 天橋',floor:'3/F',terms:['Lee Shau Kee 3/F footbridge','李兆基楼 3/F 天桥']},
  {id:'united-road',code:'XUCWT',anchor:'2275708282',label:'聯合路',floor:'',terms:['United Road','联合路','李兆基樓天橋 聯合路']},
  {id:'erb-9f',code:'H32',anchor:'1502845935',label:'蒙民偉工程學大樓 9/F 天橋',floor:'9/F',terms:['ERB 9/F bridge','William M.W. Mong Engineering Building 9/F','蒙民伟工程学大楼 9/F']},
  {id:'shb-5f',code:'H25',anchor:'14080034298',label:'何善衡工程學大樓 5/F 平台',floor:'5/F',terms:['SHB 5/F podium','Ho Sin-Hang Engineering Building 5/F','何善衡工程学大楼 5/F']},
  {id:'mmw-low',code:'H30',anchor:'13233153897',label:'蒙民偉樓 · 國際生舍堂側入口',floor:'',terms:['MMW lower entrance','Mong Man Wai Building International House side','蒙民伟楼 国际生舍堂']},
  {id:'mmw-7f',code:'H30',anchor:'13674323070',label:'蒙民偉樓 7/F · 新亞書院側出口',floor:'7/F',terms:['MMW 7/F New Asia exit','Mong Man Wai Building 7/F','蒙民伟楼 7/F 新亚']},
  {id:'cch-gf',code:'U11',anchor:'13674323065',label:'陳震夏宿舍 · 和聲書院側 G/F 入口',floor:'G/F',terms:['Chan Chun Ha Hostel G/F','陈震夏宿舍 G/F 和声']},
  {id:'chan-bridge',code:'U11',anchor:'2385966451',label:'陳橋 · 湯若望宿舍側橋頭',floor:'10/F',terms:['Chan Bridge','Adam Schall Residence bridgehead','陈桥 汤若望']}
];
// These legacy search names point to approaches several metres away from
// their doors. Keep their search terms, and retain the OSM links in OSM mode.
// The far ends of bridges (including Chan Bridge) remain separate places.
const doorAliases={'cch-gf':'G/F','mmw-low':'G/F','mmw-7f':'7/F','lee-bridge':'3/F'};
// The two ends of each deck are independent graph vertices. A side name
// locates the end; it does not grant access to an adjoining building.
const bridgePlaces=[];
for(const [id,names,sides] of [
  ['chan',['陳橋','陈桥','Chan Bridge'],[['U11','10/F'],['U5']]],
  ['eng',['工程天橋','工程天桥','Engineering bridge'],[['H25','5/F'],['H32','9/F']]],
  ['chung',['崇基路天橋','崇基路天桥','Chung Chi Road bridge'],[['H24'],['H25']]],
  ['pmh',['五旬節天橋','五旬节天桥','Pentecostal bridge'],[['C34B','4/F'],['C34A']]],
  ['shaw',['邵逸夫夫人樓北橋','邵逸夫夫人楼北桥','Lady Shaw north bridge'],[['H24','R/F'],['H24','', ['百萬大道側','百万大道侧','Mall side']]]],
  ['lee',['李兆基樓天橋','李兆基楼天桥','Lee Shau Kee bridge'],[['H23A','3/F'],['H23A','',['聯合路側','联合路侧','United Road side']]]],
  ['fok',['新亞坊天橋','新亚坊天桥','New Asia Circle Footbridge'],[
    ['H40A','',['科學館側','科学馆侧','Science building side']],
    ['H40A','156.3 mPD',['升降機上端','电梯上端','Upper lift landing']]]],
  ['asia',['誠明徑天橋','诚明径天桥','New Asia bridge'],[['N8'],['N9']]],
  ['kao',['科學館北橋','科学馆北桥','Science north bridge'],[['XKAO'],['XMAL']]],
  ['shawScience',['科學館南橋','科学馆南桥','Science south bridge'],[['XMAL'],['H34']]],
  ['tang',['眾志堂架空步道','众志堂架空步道','Chung Chi Tang walkway'],[['C12'],['C38']]],
  ['church',['教堂路天橋','教堂路天桥','Chapel Road bridge'],[['C5'],['C5A']]],
  ['pond',['牟路思怡圖書館旁橋','牟路思怡图书馆旁桥','Elisabeth Luce Moore Library bridge'],[['C11','',['北端','北端','North end']],['C11','',['南端','南端','South end']]]],
  ['hall',['方潤華堂西側橋','方润华堂西侧桥','Fong Yun Wah Hall west bridge'],[['C14'],['C13']]]
]){
  const pair=activeNetwork.crossings?.[id];
  if(!pair?.every(index=>netPoints[index]))continue;
  sides.forEach(([code,floor,custom],i)=>{
    const b=plannerPlaces.find(b=>b.code===code);
    if(!b)return;
    const side=custom||[b.name+'側',zhHans(b.name)+'侧',b.en+' side'];
    const labels=names.map((name,j)=>[name,side[j],floor].filter(Boolean).join(' · '));
    const terms=[...labels,...names,...side,...names.map(name=>code+' '+name),
      code+' 天橋',code+' 天桥',code+' bridge',b.name+'天橋',zhHans(b.name)+'天桥',b.en+' bridge'];
    if(id==='fok'&&i===1)terms.push('H40A 156.3','H40A 上端','H40A upper','H40A lift','H40A 電梯','H40A 电梯','H40A 升降機','霍英東遙感科學館升降機','霍英东遥感科学馆电梯',b.en+' lift');
    bridgePlaces.push({kind:'bridge',id:'bridge-'+id+'-'+i,code,labels,names:terms,
      abbr:[],node:pair[i],pair:id,floor});
  });
}
// Explicit alternatives only. Neither the private residence nor the garden
// pin has a verified walking connection. Do not rewrite their locations.
const pathPlaces=[
  {id:'fok-low',code:'H40A',node:activeNetwork.fokLift?.[0],
    labels:['霍英東遙感科學館升降機下端 · 140.3 mPD','霍英东遥感科学馆电梯下端 · 140.3 mPD','Fok Ying Tung Remote Sensing Science Building · lower lift landing · 140.3 mPD'],
    names:['H40A 140.3','H40A 下端','H40A lower','H40A lift','H40A 電梯','H40A 电梯','H40A 升降機','霍英東遙感科學館升降機','霍英东遥感科学馆电梯','Fok Ying Tung Remote Sensing Science Building lift']},
  {id:'high-view-junction',code:'V1',node:activeNetwork.highViewJunction,alternative:true,
    labels:['大埔公路 · 翠巒路口行人路','大埔公路 · 翠峦路口人行道','Tai Po Road · pavement at High View Road'],
    names:['漢園','汉园',"Vice-Chancellor's Residence",'翠巒路','翠峦路','High View Road','V1 path']},
  {id:'garden-path',code:'XALUM',node:activeNetwork.gardenPath,alternative:true,
    labels:['范克廉樓南側 · 泳池西側岔路','范克廉楼南侧 · 泳池西侧岔路','Path junction south of BFC, west of the pool'],
    names:['校友園','校友园','Alumni Garden','校友徑','校友径','Alumni Trail','XALUM junction']},
  {id:'pool-west',code:'XALUM',node:activeNetwork.poolWest,
    labels:['大學泳池西側步道','大学泳池西侧步道','Path west of University Swimming Pool'],
    names:['校友園','校友园','Alumni Garden','泳池西側','泳池西侧','XALUM path']}
].filter(e=>e.node!=null).map(e=>({...e,kind:'path',names:[...e.names,...e.labels],abbr:[]}));
function pathPick(e){
  const snap=vertexSnap(e.node);
  return {path:e,approach:true,snap,point:snap.point};
}
function pathNotice(p){
  if(p.path)return entryDetail(p.path);
  const gap=walkText('步道與圖釘平距約 ','步道与图钉平距约 ','Map pin ≈ ')+p.offset+
    walkText(' 米，入口及高差待核。',' 米，入口及高差待核。',' m away in plan. Door and level unverified.');
  return /^CW[23]$/.test(p.b.code)?gap+walkText('只到書院外圍，兩處步道不同層。','只到书院外围，两处步道不同层。',
    ' The two paths outside the college are at different levels.'):gap;
}
function unlinkedNotice(code){
  if(netMode!=='proposed')return '';
  if(code==='V1')return walkText('漢園為校長官邸，未核實公眾通道。','汉园为校长官邸，未核实公众通道。',
    'The Vice-Chancellor’s residence has no verified public walking route.');
  if(code==='XALUM')return walkText('校友園舊址在泳池西側，圖釘位置及現時園門待核。',
    '校友园旧址在泳池西侧，图钉位置及现时园门待核。','Historical site west of the pool. The map pin and current entrance are unverified.');
  return '';
}
function bridgePick(e){
  const snap=vertexSnap(e.node);
  return {crossing:e,snap,point:snap.point};
}
function appendBridgeChoices(select){
  if(!bridgePlaces.length)return;
  const group=document.createElement('optgroup');
  group.label=walkText('天橋兩端','天桥两端','Bridge ends');
  group.append(...bridgePlaces.map(e=>new Option(entryTitle(e),e.id)));
  select.append(group);
  if(pathPlaces.length){
    const paths=document.createElement('optgroup');
    paths.label=walkText('升降機及步道','电梯及步道','Lift and path');
    paths.append(...pathPlaces.map(e=>new Option(entryTitle(e),e.id)));
    select.append(paths);
  }
}
function placeEntries(){
  const entries=[];
  for(const b of plannerPlaces){
    const names=[b.name,zhHans(b.name),b.en,...(b.aliases||[]).flatMap(name=>[name,zhHans(name)])];
    // The official library-to-college walk ends at the water tower. Keep the
    // landmark's full name in the result so the chosen end of the walk is clear.
    if(b.code==='XUCWT')names.push('聯合書院','联合书院','United College');
    const abbr=(placeAliases[b.code]||[]).map(([name])=>name);
    entries.push({kind:'building',id:b.id,b,code:b.code,names,abbr});
    for(const port of walkEntrances.get(b.code)||[]){
      const floor=port.floor.replace('/F','');
      const levels=[port.floor,floor+'樓',floor+'層',floor+'层'];
      if(floor==='G')levels.push('地下','ground floor');
      if(floor==='R')levels.push('天台','roof');
      const terms=[b.code,...abbr,...names].filter(Boolean).flatMap(n=>levels.map(f=>n+' '+f));
      terms.push(port.floor);
      for(const link of linkPlaces)if(link.code===b.code&&doorAliases[link.id]===port.floor)
        terms.push(link.label,zhHans(link.label),...link.terms);
      if(port.side)terms.push(port.side,zhHans(port.side),atlasTranslations.en[port.side]);
      entries.push({kind:'door',id:port.id,b,port,code:b.code,names:terms,abbr});
    }
  }
  for(const r of walkForGreen.readers){
    const b=walkOwners.get(r.code)||plannerPlaces.find(p=>p.code===r.code);
    entries.push({kind:'reader',id:'reader-'+r.n,reader:r,b,code:r.code,
      names:[r.zh,zhHans(r.zh),r.en,'Walk for Green '+r.n,'拍卡點'+r.n,'拍卡点'+r.n],abbr:[]});
  }
  for(const link of linkPlaces){
    if(footNetwork.anchors[link.anchor]===undefined)continue;
    // Keep the original Chan Bridge result and search terms on the same
    // mapped far end without offering two identical options.
    const same=link.id==='chan-bridge'&&bridgePlaces.find(e=>e.id==='bridge-chan-1');
    if(same){
      same.link=link;
      same.names=[...new Set([...same.names,link.label,zhHans(link.label),...link.terms])];
      continue;
    }
    if(walkEntrances.get(link.code)?.some(p=>p.floor===doorAliases[link.id]))continue;
    entries.push({kind:'link',id:link.id,link,code:link.code,b:walkOwners.get(link.code)||plannerPlaces.find(p=>p.code===link.code),
      names:[link.label,zhHans(link.label),...link.terms],abbr:[]});
  }
  entries.push(...bridgePlaces,...pathPlaces);
  for(const e of entries)e.keys={code:searchKey(e.code),abbr:e.abbr.map(searchKey),names:e.names.filter(Boolean).map(searchKey)};
  return entries;
}
let placeIndex=null;
function searchPlaces(query,limit=8){
  placeIndex||=placeEntries();
  const q=searchKey(query);
  if(!q)return [];
  const scored=[],bridgeQuery=['天橋','天桥','bridge'].map(searchKey).includes(q);
  for(const e of placeIndex){
    let score=0,via='';
    const {code,abbr,names}=e.keys;
    if(code===q){score=100;via=e.code;}
    for(const [i,a] of abbr.entries()){
      if(a===q&&score<99){score=99;via=e.abbr[i];}
      else if(a.startsWith(q)&&score<84){score=84;via=e.abbr[i];}
    }
    if(score<85&&code.startsWith(q)&&q.length>1){score=85;via=e.code;}
    for(const n of names){
      if(n===q)score=Math.max(score,95);
      else if(n.startsWith(q))score=Math.max(score,80);
      // Latin fragments need four letters, so "erb" does not hit "herb".
      else if(n.includes(q)&&(q.length>3||!/^[a-z0-9]+$/.test(q)))score=Math.max(score,q.length>1?62:40);
    }
    // English word starts, e.g. "mong" or "engineering".
    if(score<70&&/^[a-z0-9]+$/.test(q)&&e.names.some(n=>/[a-z]/i.test(n)&&n.toLowerCase().split(/[^a-z0-9]+/).some(w=>w.startsWith(q))))score=70;
    if(!score&&!(e.kind==='bridge'&&bridgeQuery))continue;
    if(e.kind==='building'&&e.b.code.startsWith('X'))score-=1;
    // Prefer the floor-specific door over an old nearby bridge/road label.
    if(e.kind==='bridge'&&bridgeQuery)score=94;
    else if(e.kind==='bridge'&&e.labels.some(label=>searchKey(label)===q))score=101;
    else if(e.kind==='bridge')score-=3;
    else if(e.kind==='door'&&names.includes(q))score=101;
    else if(e.kind!=='building')score-=2;
    scored.push({e,score,via});
  }
  if(bridgeQuery)return scored.filter(r=>r.e.kind==='bridge');
  return scored.sort((a,b)=>b.score-a.score||collator.compare(a.e.code,b.e.code)||a.e.kind.localeCompare(b.e.kind)).slice(0,limit);
}
function entryTitle(e){
  if(e.labels)return walkText(...e.labels);
  if(e.kind==='building')return buildingName(e.b);
  if(e.kind==='door')return e.port.floor+' · '+buildingName(e.b);
  if(e.kind==='reader')return language==='en'?e.reader.en:t(e.reader.zh);
  return t(e.link.label);
}
function entryDetail(e,via){
  const parts=[];
  if(e.kind==='building'&&e.code==='H40A'&&activeNetwork.fokLift)return walkText(
    '樓宇定位 · 換層請另選升降機下端或新亞坊天橋。','楼宇定位 · 换层请另选电梯下端或新亚坊天桥。',
    'Building pin · for the lift, select the lower landing or New Asia Circle Footbridge.');
  if(e.kind==='building'&&unlinkedNotice(e.code))return unlinkedNotice(e.code);
  if(e.id==='high-view-junction')return walkText(
    '只到大埔公路行人路。翠巒路標為私家路，請勿進入。距漢園圖釘約 169 米（平距）。',
    '只到大埔公路人行道。翠峦路标为私人道路，请勿进入。距汉园图钉约 169 米（平距）。',
    'Pavement only. High View Road is marked private. Do not enter. Residence pin ≈ 169 m away in plan.');
  if(e.id==='garden-path')return walkText(
    '只到泳池西側岔路。校友園歷史位置在這一帶，圖釘相距約 110 米，現時園門待核。',
    '只到泳池西侧岔路。校友园历史位置在这一带，图钉相距约 110 米，现时园门待核。',
    'Junction only, near the historical garden. The map pin is ≈ 110 m away in plan. Current entrance unverified.');
  if(e.kind==='path'&&e.code==='XALUM')return walkText(
    '只到泳池西側。校友園歷史位置僅供參考，園門及後續步道待核。',
    '只到泳池西侧。校友园历史位置仅供参考，园门及后续步道待核。',
    'Route ends west of the pool. The garden location is historical. Entrance and onward path unverified.');
  if(e.code==='H40A'&&(e.kind==='path'||e.kind==='bridge'))return walkText(
    '地政總署標高 · 樓層編號及門禁待核，接近段有樓梯。',
    '地政总署标高 · 楼层编号及门禁待核，接近段有楼梯。',
    'LandsD elevations · check floor numbers and access. Approach includes stairs.');
  if(e.kind==='bridge')return walkText('橋頭位置 · 門禁及接駁待核','桥头位置 · 门禁及连接待核','Bridge end · check access and connections');
  if(e.kind==='building'&&activeNetwork.approaches?.[e.code]!=null)parts.push(walkText('附近步道','附近步道','Nearby path'));
  if(e.kind==='reader')parts.push('Walk for Green '+t('拍卡點')+' '+e.reader.n);
  if(e.kind==='link')parts.push(t('樓層連接點'));
  if(e.kind==='door')return [doorText(e.port),e.port.side&&t(e.port.side),doorSource(e.port)].filter(Boolean).join(' · ');
  if(e.kind==='building'&&walkEntrances.has(e.code))parts.push(walkEntrances.get(e.code).map(p=>p.floor).join(' / '));
  if(e.b){
    parts.push(language==='en'?e.b.name:e.b.en);
    parts.push(areaName(e.b));
  }
  const abbr=e.kind==='building'?e.abbr.join(' / '):'';
  if(abbr)parts.push(abbr);
  if(via&&via!==e.code&&!abbr.includes(via))parts.push(via);
  return parts.filter(Boolean).join(' · ');
}

// Combobox behaviour for both endpoint inputs.
const pickInputs=['pick-input-a','pick-input-b'].map($),pickLists=['pick-list-a','pick-list-b'].map($);
const pickResults=[[],[]],pickActive=[-1,-1];
function pickName(p){
  if(!p)return '';
  if(p.path)return entryTitle(p.path);
  if(p.crossing)return entryTitle(p.crossing);
  if(p.approach)return labelFor(p.b)+walkText('附近步道','附近步道',' · nearby path');
  if(p.reader)return entryTitle({kind:'reader',reader:p.reader});
  if(p.link)return entryTitle({kind:'link',link:p.link});
  if(p.port)return p.port.floor+' · '+labelFor(p.b);
  if(p.b&&liftByCode(p.b.code)?.stops.length===0)
    return labelFor(p.b)+walkText('附近步道','附近步道',' · nearby path');
  if(p.b)return labelFor(p.b);
  if(p.label)return (p.example?buildingName(walkOwners.get(p.example))+' · ':'')+t(p.label);
  return t('步行線上的點');
}
function closePickList(slot){
  pickLists[slot].hidden=true;pickActive[slot]=-1;
  pickInputs[slot].setAttribute('aria-expanded','false');pickInputs[slot].removeAttribute('aria-activedescendant');
}
function renderPickList(slot){
  const list=pickLists[slot],input=pickInputs[slot],results=pickResults[slot];
  if(!input.value.trim()){closePickList(slot);return;}
  list.replaceChildren(...(results.length?results.map(({e,via},i)=>{
    const li=document.createElement('li');
    li.id=list.id+'-'+i;li.setAttribute('role','option');li.setAttribute('aria-selected',i===pickActive[slot]);
    const title=document.createElement('strong');title.textContent=entryTitle(e);
    const code=document.createElement('span');code.className='pick-code';code.textContent=e.code.startsWith('X')?'':e.code;
    const detail=document.createElement('small');detail.textContent=entryDetail(e,via);
    li.append(title,code,detail);
    // A touch scroll through multiple floors must not pick the first row.
    li.addEventListener('mousedown',event=>event.preventDefault());
    li.addEventListener('click',()=>choosePlace(slot,e));
    return li;
  }):[section('li','沒有相符地點，可改用地圖點選。','pick-empty')]));
  list.hidden=false;input.setAttribute('aria-expanded','true');
  if(pickActive[slot]>=0)input.setAttribute('aria-activedescendant',list.id+'-'+pickActive[slot]);
  else input.removeAttribute('aria-activedescendant');
}
function choosePlace(slot,e){
  closePickList(slot);
  pickSlot=slot;
  if(e.kind==='building')selectPlannerBuilding(e.b);
  else if(e.kind==='path')acceptPick(pathPick(e));
  else if(e.kind==='bridge')acceptPick(bridgePick(e));
  else if(e.kind==='door')acceptPick(plannerBuildingPick(e.b,e.port));
  else if(e.kind==='reader')acceptPick(readerPick(e.reader));
  else {
    acceptPick(anchorPick(e.link.anchor,{link:e.link,b:null}));
  }
  pickInputs[slot].value=pickName(picks[slot]);
  const other=1-slot;
  if(!picks[other])pickInputs[other].focus();
  else {pickInputs[slot].blur();fitPlannerView();}
}
pickInputs.forEach((input,slot)=>{
  input.addEventListener('focus',()=>{pickSlot=slot;pickNotice='';syncPickSlots();});
  input.addEventListener('input',()=>{
    pickResults[slot]=searchPlaces(input.value);pickActive[slot]=pickResults[slot].length?0:-1;
    renderPickList(slot);
  });
  input.addEventListener('keydown',event=>{
    const results=pickResults[slot];
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      if(!results.length)return;
      event.preventDefault();
      pickActive[slot]=(pickActive[slot]+(event.key==='ArrowDown'?1:-1)+results.length)%results.length;
      renderPickList(slot);
      $(pickLists[slot].id+'-'+pickActive[slot])?.scrollIntoView({block:'nearest'});
    }else if(event.key==='Enter'){
      if(pickLists[slot].hidden||!results.length)return;
      event.preventDefault();choosePlace(slot,results[Math.max(0,pickActive[slot])].e);
    }else if(event.key==='Escape'){
      closePickList(slot);input.value=pickName(picks[slot]);
    }
  });
  input.addEventListener('blur',()=>{
    closePickList(slot);
    // Typed text that was never chosen is kept visible but does not count as an endpoint.
    if(picks[slot]&&input.value!==pickName(picks[slot])&&!input.value.trim())input.value=pickName(picks[slot]);
  });
});
function syncPickSlots(){
  ['pick-a','pick-b'].forEach((id,i)=>{
    $(id).setAttribute('aria-pressed',i===pickSlot);
    pickInputs[i].closest('.endpoint').classList.toggle('picking',i===pickSlot);
    if(document.activeElement!==pickInputs[i])pickInputs[i].value=pickName(picks[i]);
    syncDoorPicker(i);
  });
  $('pick-swap').disabled=!picks.every(Boolean);$('pick-reset').disabled=!picks.some(Boolean);
}


// A native selector keeps the same door available after map picks, typed
// choices and swaps. Don't replace a focused control when the route refreshes.
const doorControls=[];
function syncDoorPicker(i){
  const pick=picks[i],port=pick?.port;
  const missing=pick?.b&&!pick.reader&&liftByCode(pick.b.code)?.stops.length===0;
  const unlinked=!pick?.snap&&unlinkedNotice(pick?.b?.code);
  if(!port&&!missing&&!pick?.approach&&!pick?.crossing&&!unlinked){
    if(doorControls[i])doorControls[i].box.hidden=true;
    return;
  }
  if(!doorControls[i]){
    const box=document.createElement('div'),select=document.createElement('select'),note=document.createElement('div');
    box.className='picker';box.style.gridTemplateColumns='minmax(0,1fr)';
    select.id='pick-door-'+(i?'b':'a');
    select.style.cssText='min-width:0;min-height:44px;font-size:16px;color:var(--green)';
    note.id=select.id+'-note';note.className='fine';note.style.fontWeight='400';
    select.setAttribute('aria-describedby',note.id);
    select.onchange=()=>{
      const b=picks[i]?.b,chosen=walkEntrances.get(b?.code)?.find(p=>p.id===select.value);
      if(!chosen)return;
      pickSlot=i;acceptPick(plannerBuildingPick(b,chosen));fitPlannerView();
    };
    const alternative=document.createElement('button');
    alternative.type='button';alternative.id=select.id+'-path';
    alternative.style.cssText='min-width:0;min-height:44px;white-space:normal;overflow-wrap:anywhere';
    alternative.setAttribute('aria-describedby',note.id);
    box.append(select,note,alternative);
    const endpoint=pickInputs[i].closest('.endpoint');
    endpoint.style.minWidth='0';
    endpoint.append(box);
    doorControls[i]={box,select,note,alternative};
  }
  const {box,select,note,alternative}=doorControls[i];
  // Explicit opt-in. Preserve the original unsnapped place on search and
  // deep links. A selected alternative shares its own path ID in the URL.
  const path=unlinked&&pathPlaces.find(p=>p.alternative&&p.code===pick.b.code);
  alternative.hidden=!path;
  alternative.onclick=path?()=>choosePlace(i,path):null;
  if(path)alternative.textContent=walkText('改選','改选','Use ')+entryTitle(path);
  box.hidden=false;select.hidden=!port;
  if(unlinked||pick.approach){
    note.textContent=unlinked||pathNotice(pick);
    return;
  }
  if(pick.crossing){
    note.textContent=entryDetail(pick.crossing);
    return;
  }
  if(!port){
    note.textContent=walkText('未畫升降機停靠點，只顯示附近步道。','未画电梯停靠点，只显示附近步道。',
      'No lift stops mapped. Only nearby paths are shown.');
    return;
  }
  const title=t(i?'終點':'起點')+' · '+walkText('樓層及出入口','楼层及出入口','Floor and door');
  select.setAttribute('aria-label',title+' · '+buildingName(pick.b));
  const key=language+'-'+pick.b.code;
  if(select.dataset.key!==key){
    select.dataset.key=key;
    select.replaceChildren(...walkEntrances.get(pick.b.code).map(p=>new Option(p.floor+' · '+doorText(p),p.id)));
  }
  select.value=port.id;
  note.textContent=[port.side&&t(port.side),doorSource(port)].filter(Boolean).join(' · ');
}
