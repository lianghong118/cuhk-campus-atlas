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
function placeEntries(){
  const entries=[];
  for(const b of plannerPlaces){
    const names=[b.name,zhHans(b.name),b.en,...(b.aliases||[]).flatMap(name=>[name,zhHans(name)])];
    // The official library-to-college walk ends at the water tower. Keep the
    // landmark's full name in the result so the chosen end of the walk is clear.
    if(b.code==='XUCWT')names.push('聯合書院','联合书院','United College');
    const abbr=(placeAliases[b.code]||[]).map(([name])=>name);
    entries.push({kind:'building',id:b.id,b,code:b.code,names,abbr});
  }
  for(const r of walkForGreen.readers){
    const b=walkOwners.get(r.code)||plannerPlaces.find(p=>p.code===r.code);
    entries.push({kind:'reader',id:'reader-'+r.n,reader:r,b,code:r.code,
      names:[r.zh,zhHans(r.zh),r.en,'Walk for Green '+r.n,'拍卡點'+r.n,'拍卡点'+r.n],abbr:[]});
  }
  for(const link of linkPlaces){
    if(footNetwork.anchors[link.anchor]===undefined)continue;
    entries.push({kind:'link',id:link.id,link,code:link.code,b:walkOwners.get(link.code)||plannerPlaces.find(p=>p.code===link.code),
      names:[link.label,zhHans(link.label),...link.terms],abbr:[]});
  }
  for(const e of entries)e.keys={code:searchKey(e.code),abbr:e.abbr.map(searchKey),names:e.names.filter(Boolean).map(searchKey)};
  return entries;
}
let placeIndex=null;
function searchPlaces(query,limit=8){
  placeIndex||=placeEntries();
  const q=searchKey(query);
  if(!q)return [];
  const scored=[];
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
    if(!score)continue;
    if(e.kind==='building'&&e.b.code.startsWith('X'))score-=1;
    if(e.kind!=='building')score-=2;
    scored.push({e,score,via});
  }
  return scored.sort((a,b)=>b.score-a.score||collator.compare(a.e.code,b.e.code)||a.e.kind.localeCompare(b.e.kind)).slice(0,limit);
}
function entryTitle(e){
  if(e.kind==='building')return buildingName(e.b);
  if(e.kind==='reader')return language==='en'?e.reader.en:t(e.reader.zh);
  return t(e.link.label);
}
function entryDetail(e,via){
  const parts=[];
  if(e.kind==='reader')parts.push('Walk for Green '+t('拍卡點')+' '+e.reader.n);
  if(e.kind==='link')parts.push(t('樓層連接點'));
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
  if(p.reader)return entryTitle({kind:'reader',reader:p.reader});
  if(p.link)return entryTitle({kind:'link',link:p.link});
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
    li.addEventListener('pointerdown',event=>{event.preventDefault();choosePlace(slot,e);});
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
  else if(e.kind==='reader')acceptPick(readerPick(e.reader));
  else {
    acceptPick(anchorPick(e.link.anchor,{link:e.link,b:null}));
  }
  pickInputs[slot].value=pickName(picks[slot]);
  const other=1-slot;
  if(!picks[other])pickInputs[other].focus();
  else fitPlannerView();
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
  });
  $('pick-swap').disabled=!picks.every(Boolean);$('pick-reset').disabled=!picks.some(Boolean);
}
