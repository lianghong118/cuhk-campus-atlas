'use strict';
(()=>{
  if(terrainFrame)return;
  const tr=(tc,sc,en)=>language==='en'?en:language==='zh-Hans'?sc:tc;
  const bar=document.createElement('div');bar.id='atlas-tools';
  bar.innerHTML=`<div class="dimension"><button id="flat-view">2D</button><button id="solid-view">3D</button></div>
    <span id="layer-state"></span><button id="fresh-walk"></button><div class="destinations">
    <button id="archive-open"></button><button id="fast-flight"></button><select id="camera-select"></select><button id="film-open"></button>
    <button id="settings-open" aria-expanded="false" aria-controls="facade-panel"></button></div>`;
  document.querySelector('.atlas').before(bar);
  const dialog=(id,body)=>{
    const d=document.createElement('dialog');d.className='atlas-dialog';d.id=id;
    d.setAttribute('aria-labelledby',id+'-title');
    d.innerHTML='<div class="dialog-top"><h2 id="'+id+'-title"></h2><button type="button">×</button></div>'+body;
    document.body.append(d);d.querySelector('button').onclick=()=>d.close();
    d.onclick=e=>{
      const r=d.getBoundingClientRect();
      if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
    };
    d.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();d.close()}};
    return d;
  };
  const film=dialog('film','<video id="campus-video" controls playsinline preload="none"></video><p class="hint" id="film-note"></p>');
  const video=$('campus-video');
  $('film-open').onclick=()=>{
    if(window.campusFly?.active)campusFly.close();window.rehearsal?.stop();stop();
    if(!video.getAttribute('src'))video.src='blender/campus-film.mp4';
    film.showModal();video.play().catch(()=>{});
  };
  film.onclose=()=>video.pause();
  const archive=dialog('archive',`<p class="hint" id="archive-note"></p><div class="archive-inputs"><input type="search" id="archive-query">
  <select id="archive-filter"></select></div><div id="archive-count"></div><div id="archive-list"></div>`);
  const phases=()=>({
    start:tr('動工','动工','Groundbreaking'),construction:tr('施工','施工','Construction'),
    done:tr('竣工','竣工','Completion'),open:tr('啟用','启用','Opening'),
    works:tr('擴建／翻新','扩建／翻新','Alterations'),map:tr('校圖首見','校图首见','First map')
  });
  function phaseList(id,year=Infinity){
    const info=window.buildingEvidence?.records[id];
    if(!info)return null;
    const list=document.createElement('dl');list.className='phase-list';
    for(const [key,label] of Object.entries(phases())){
      const values=info.phases[key]||[],dates=Array.isArray(values)?values:[values];
      const cell=document.createElement('div'),term=document.createElement('dt'),value=document.createElement('dd');
      term.textContent=label;
      value.textContent=(key==='map'?dates.slice(0,1):dates).join(' · ')||tr('待查','待查','Unknown');
      if(!dates.length||dates.every(y=>+y>year))cell.className='pending';
      cell.append(term,value);list.append(cell);
    }
    return list;
  }
  function directory(){
    const query=$('archive-query').value.trim().toLowerCase(),filter=$('archive-filter').value;
    const list=$('archive-list');list.replaceChildren();
    const records=window.buildingEvidence?.records||{};
    for(const b of ordered){
      const info=records[b.id],ph=info?.phases||{};
      if(query&&![b.code,b.name,zhHans(b.name),b.en,...b.aliases||[]].join(' ').toLowerCase().includes(query))continue;
      if(filter==='unknown'?ph.done?.length:filter&&!ph[filter]?.length)continue;
      const button=section('button','','archive-row'),name=section('span',labelFor(b));
      button.append(name,phaseList(b.id)||section('small','—'));
      button.onclick=()=>{
        archive.close();stop();if(mode!=='history')setMode('history');
        if(!state(b)){
          const i=snapshots.findLastIndex((_,i)=>state(b,i));
          if(i>=0)setYear(i);
        }
        showBuilding(b,Boolean(b.point),true);
        $('building-story').scrollIntoView({block:'nearest'});
      };
      list.append(button);
    }
    $('archive-count').textContent=list.childElementCount+' / '+buildings.length+'  ·  '+tr('選取樓宇查看地圖及原始出處','选择楼宇查看地图及原始出处','Select a building for location and sources');
    list.scrollTop=0;
  }
  $('archive-open').onclick=()=>{if(window.campusFly?.active)campusFly.close();window.rehearsal?.stop();stop();directory();archive.showModal();$('archive-query').focus()};
  $('archive-query').oninput=directory;$('archive-filter').onchange=directory;
  const info=document.createElement('a');info.href='https://github.com/lianghong118/cuhk-campus-atlas/blob/main/blender/README.md';info.target='_blank';info.rel='noopener';
  const sources=document.querySelector('details.about');
  const details=document.createElement('p');
  if(sources)sources.querySelector('summary').after(details);
  const select=$('camera-select'),settings=$('settings-open'),map=$('map');
  function configure(on){
    map.classList.toggle('show-settings',on);settings.setAttribute('aria-expanded',String(on));
  }
  function sync(){
    const photo=mode==='photo';
    if(mode==='route'){
      const label=flatMap?tr('步行地圖','步行地图','Walking map'):tr('三維校園','三维校园','3D campus');
      if($('map-year').textContent!==label)$('map-year').textContent=label;
    }
    map.classList.toggle('walk-mode',mode==='route');
    const help=flatMap||matchMedia('(max-width:640px)').matches?'© OpenStreetMap · Lands Department / CSDI':t('拖動旋轉 · Shift＋拖動平移 · 地政總署／CSDI · © OpenStreetMap');
    if($('map-help').textContent!==help)$('map-help').textContent=help;
    bar.hidden=photo||!!exteriorReturn;
    if($('growth-bar'))$('growth-bar').hidden=mode!=='history'||!!exteriorReturn||!!window.campusFly?.active;
    if(bar.hidden)return;
    const current=mode==='route'||active===latest&&!comparison;
    const literal=facadeWanted&&facadeAllowed(),labels=$('layer-state');
    $('flat-view').setAttribute('aria-pressed',flatMap);
    $('solid-view').setAttribute('aria-pressed',!flatMap);
    document.documentElement.classList.toggle('flat-map',flatMap);
    $('fresh-walk').hidden=!!window.rehearsal?.active||!!trip&&mode==='route';
    settings.hidden=flatMap;
    $('fast-flight').hidden=!!window.rehearsal?.active;
    if(flatMap)configure(false);
    const scene=$('scene-3d').dataset,periodNote=$('period-note');
    periodNote.hidden=current||!literal;
    if(!periodNote.hidden){
      const message=tr('歷年校舍 · 地形及多數立面取自現況 ','历年校舍 · 地形及多数立面取自现况 ','Period map · Modern terrain and most façades ');
      if(periodNote.textContent!==message)periodNote.textContent=message;
    }
    let note=flatMap?tr('正北向上 · 拖動平移','正北向上 · 拖动平移','North up · Drag to pan')
      :!literal?tr('體量示意 · 拖動旋轉','体量示意 · 拖动旋转','Massing · Drag to orbit')
      :facadeLayer.error?tr('實景未載入 · 體量示意','实景未载入 · 体量示意','Models unavailable · Massing')
      :!facadeLayer.displayable?tr('載入眼前三維模型','载入眼前三维模型','Loading nearby models')
      :!current&&(scene.archive==='failed'||scene.textures==='partial')?tr('部分立面未載入','部分立面未载入','Some façades unavailable')
      :!current?tr('分期校舍 · 多數為現況立面','分期校舍 · 多数为现况立面','Period map · Mostly modern façades')
      :!facadeLayer.ready?tr('近景材質 ','近景材质 ','Nearby textures ')+(scene.focusMaterials||'…')+tr(' · 全校 ',' · 全校 ',' · Campus ')+(facadeLoad.percent||0)+'%'
      :['forest','landmarks','paving','region','closeup'].some(k=>scene[k]==='failed')||scene.textures==='partial'?tr('部分資源載入失敗','部分资源载入失败','Some assets unavailable')
      :scene.textures==='loading'?tr('原始材質 ','原始材质 ','Materials ')+scene.materials
      :facadeLoad.key==='loading'||!scene.blender?.includes('region')?tr('載入遠景','载入远景','Loading surroundings')
      :tr('Blender · 拖動旋轉','Blender · 拖动旋转','Blender · Drag to orbit');
    if(labels.textContent!==note)labels.textContent=note;
    const tag=$('building-tag'),b=byId.get(chosen);
    if(comparison){delete tag.dataset.period;return}
    if(b&&!current&&literal&&facadeLayer.displayable){
      const extra=!periodRecords[active].has(b.id)?'':facadeLayer.shared(b.id)?tr(' · 共用現況模型',' · 共用现况模型',' · Shared present-day model'):
        facadeLayer.linked(b.id)?tr(' · 現況立面',' · 现况立面',' · Present-day façade'):
        tr(' · 示意',' · 示意',' · Schematic');
      const text=areaName(b)+' · '+t(statusNames[state(b)])+extra;
      if(tag.textContent!==text)tag.textContent=text;
      tag.dataset.period='on';
    }else if(tag.dataset.period){
      delete tag.dataset.period;
      if(b&&state(b))tag.textContent=areaName(b)+' · '+t(statusNames[state(b)]);
    }
  }
  const here=document.createElement('button');here.id='walk-here';$('library-focus').after(here);
  here.onclick=()=>{
    const goal=plannerPlaces.find(p=>p.id===chosen);
    if(!goal)return;
    setMode('route');picks=[null,null];pickSlot=0;
    selectPlannerBuilding(plannerPlaces.find(p=>p.code==='XMTRN'));
    selectPlannerBuilding(goal);fitPlannerView();map.scrollIntoView({block:'nearest'});
  };
  function localize(){
    details.textContent=tr(
      'Blender 場景匯出於 2026 年 12 月 13 日。各年代共用現況地形與海岸。歷年按校圖及文獻顯示，立面借用現況模型。共用模型的翼樓未逐期拆分。未圓湖 6.86 mPD 與合一亭池面 141.75 mPD 屬估算。路寬、鋪裝、樹位、橋高、立面與雕塑細節為示意。試走時隱藏擋路的樹木。',
      'Blender 场景导出于 2026 年 12 月 13 日。各年代共用现况地形与海岸。历年按校图及文献显示，立面借用现况模型。共用模型的翼楼未逐期拆分。未圆湖 6.86 mPD 与合一亭池面 141.75 mPD 属估算。路宽、铺装、树位、桥高、立面与雕塑细节为示意。试走时隐藏挡路的树木。',
      'Blender export dated 13 December 2026. All years share the present terrain and shoreline. Period records use modern façades. Wings within a shared model appear together. Lake and pool levels of 6.86 and 141.75 mPD are estimates. Road widths, surfacing, trees, bridge heights, facades and sculpture details are illustrative. Trees obscuring the path are hidden during rehearsal.');
    info.textContent=tr('地標模型說明 ↗','地标模型说明 ↗','Landmark model notes ↗');
    details.append(' ',info);
    accessButton.textContent=$('access-book-title').textContent=tr('入口與天橋索引','入口与天桥索引','Entrances & bridges');
    $('access-query').placeholder=tr('搜尋樓名、編號、樓層或天橋','搜索楼名、编号、楼层或天桥','Search buildings, codes, floors or bridges');
    $('access-query').setAttribute('aria-label',$('access-query').placeholder);
    here.textContent=tr('由大學站步行至此','由大学站步行至此','Walk here from University Station');
    $('history-mode').textContent=tr('探索校園','探索校园','Explore');
    $('route-mode').textContent=tr('校園尋路','校园寻路','Directions');
    document.querySelector('#route-panel h2').textContent=tr('規劃步行路線','规划步行路线','Plan your walk');
    $('class-example').textContent=tr('新生路線 · 大學站 → 圖書館（四梯）','新生路线 · 大学站 → 图书馆（四梯）','University Station → Library · 4 lifts');
    $('fresh-walk').textContent='▶ '+tr('新生試走','新生试走','First walk');
    $('fresh-walk').title=tr('大學站至大學圖書館','大学站至大学图书馆','University Station to Library');
    $('flat-view').title=tr('平面地圖','平面地图','Plan view');
    $('fast-flight').textContent=tr('自由飛行','自由飞行','Free flight');
    $('solid-view').title=tr('立體地圖','立体地图','3D view');
    $('archive-open').textContent=tr('校舍年表','校舍年表','Buildings');
    $('archive-title').textContent=tr('校舍興建與變遷','校舍兴建与变迁','Building histories');
    $('archive-note').textContent=tr('「校圖首見」指已收錄校圖中最早可辨的年份。竣工與啟用年份另列。','“校图首见”指已收录校图中最早可辨的年份。竣工与启用年份另列。','First map gives the earliest identifiable appearance in the collected maps. Completion and opening dates are listed separately.');
    $('archive-query').value='';
    $('archive-query').placeholder=tr('樓宇編號、中英文名稱','楼宇编号、中英文名称','Building code or name');
    $('archive-query').setAttribute('aria-label',$('archive-query').placeholder);
    $('archive-filter').replaceChildren(new Option(tr('全部紀錄','全部记录','All records'),''),...Object.entries(phases()).map(([k,v])=>new Option(v,k)),new Option(tr('竣工年待查','竣工年待查','Completion unknown'),'unknown'));
    $('archive-filter').setAttribute('aria-label',tr('按年代資料篩選','按年代资料筛选','Filter by evidence'));
    $('film-title').textContent=tr('山城漫遊','山城漫游','Around the campus')+'  /  Blender';
    $('film-open').textContent='▶ '+tr('漫遊','漫游','Film')+' 30s';
    $('source-film').textContent=tr('Blender · 原始材質','Blender · 原始材质','Blender · Source materials');
    $('film-note').textContent=tr('山城漫遊和 3D 地圖共用 Blender 模型與貼圖。影片以 Metal 渲染，網頁播放為 1080p。地圖以 WebGL 即時呈現光影、水面和玻璃。','山城漫游和 3D 地图共用 Blender 模型与贴图。影片用 Metal 渲染，网页播放为 1080p。地图用 WebGL 实时呈现光影、水面和玻璃。','The film and map share Blender models and textures. The 1080p web film uses Metal. The map renders light, water and glass in real time with WebGL.');
    for(const x of document.querySelectorAll('.dialog-top button'))x.setAttribute('aria-label',t('關閉'));
    settings.textContent=tr('光影與圖層','光影与图层','Layers');
    const names=[tr('現況機位','现况机位','Views today'),tr('山城鳥瞰','山城鸟瞰','Campus from above'),tr('未圓湖 · 曲橋','未圆湖 · 曲桥','Lake Ad Excellentiam'),tr('未圓湖 · 獅子亭','未圆湖 · 狮子亭','Lions Pavilion'),tr('仲門','仲门','The Gate of Wisdom'),tr('百萬大道','百万大道','The University Mall'),tr('天人合一','天人合一','Pavilion of Harmony'),tr('自由穿梭','自由穿梭','Free flight'),...atlasDetail.views.map(v=>tr(...v.name))];
    select.replaceChildren(...names.map((x,i)=>new Option(x,i-1)));
    select.setAttribute('aria-label',names[0]);
    const desc=document.querySelector('.intro h1+p');
    if(desc)desc.textContent=tr('試走山城的步道與天橋，逐棟追查校舍變遷。','试走山城的步道与天桥，逐栋追查校舍变迁。','Rehearse a walk across campus or trace a building through time.');
    window.rehearsal?.localize();sync();
  }
  function dimension(flat){
    if(window.campusFly?.active)campusFly.close();
    const resume=window.rehearsal?.snapshot;
    window.rehearsal?.stop();leaveExterior();
    if(flat!==flatMap){
      if(flat)sessionAngle=[view.angle,view.tilt];
      else [view.angle,view.tilt]=sessionAngle;
    }
    flatMap=flat;
    if(!flat&&mode==='history'&&$('map-colour').value!=='terrain'){
      $('map-colour').value='terrain';updateMapColour();
    }
    setFacade(!flat&&facadeAllowed());sync();if(mode==='route')routeNotice();
    if(resume)rehearsal.start(resume);
  }
  let sessionAngle=[startView.angle,startView.tilt];
  $('fresh-walk').onclick=()=>{
    if(!flatMap)dimension(true);
    openClassRoute();window.rehearsal?.start();
  };
  $('flat-view').onclick=()=>dimension(true);
  $('solid-view').onclick=()=>dimension(false);
  settings.onclick=()=>configure(!map.classList.contains('show-settings'));
  function visit(i){
    if(!Number.isInteger(i)||i<0||i>6+atlasDetail.views.length)return;
    window.atlasGrowth?.exit();stop();resetRoutePlayback();configure(false);
    if(mode==='history'&&active!==latest)setYear(latest);
    if(mode==='photo')setMode('route');
    if(!window.campusFly?.active)dimension(false);
    const card=$('building-story-card');if(card)card.hidden=true;
    campusFly.open(i);map.scrollIntoView({block:'nearest'});
  }
  $('fast-flight').onclick=()=>visit(6);
  select.onchange=()=>{const i=+select.value;select.selectedIndex=0;visit(i)};
  const routeFoot=document.createElement('p');routeFoot.id='route-foot';routeFoot.className='hint';$('pick-status').after(routeFoot);
  function endpointDistance(i){
    if(!trip||!picks[i]?.b||!picks[i].point)return 0;
    return Math.round(distance(picks[i].point,trip.points.at(i?-1:0)));
  }
  function arrival(){
    const gap=endpointDistance(1);
    return gap>8?tr('到達步道終點','到达步道终点','End of path')+' · '+tr('距定位點','距定位点','Map pin')+' '+gap+' m':'';
  }
  // Only share reproducible routes. No local edits, search terms, URL
  // fragments or arbitrary coordinates are copied to a link.
  const share=document.createElement('button'),urlField=document.createElement('input');
  share.id='route-link';share.type='button';share.hidden=true;$('pick-reset').after(share);
  urlField.id='route-url';urlField.readOnly=true;urlField.hidden=true;
  share.parentElement.after(urlField);
  function routeLink(){
    if(!trip||greenRoute||!picks.every(p=>p?.path||p?.crossing||p?.b?.code&&!p.reader&&!p.link&&!p.example))return;
    const url=new URL(location.href);url.search='';url.hash='';
    const q=url.searchParams;
    q.set('walk','points');
    if(netMode!=='proposed')q.set('net',netMode);
    for(const [i,key] of ['from','to'].entries()){
      const p=picks[i];q.set(key,p.path?.id||p.crossing?.id||p.b.code);
      if(p.port)q.set(key+'Floor',p.port.floor.replace(/\/F$/,''));
    }
    const option=tripOptions[chosenOption];
    if(chosenOption&&option?.id)q.set('variant',option.id);
    q.set('layer',flatMap?'2d':'3d');
    return url.href;
  }
  share.onclick=async()=>{
    const href=routeLink();if(!href)return;
    try{
      await navigator.clipboard.writeText(href);
      if(href===routeLink())share.textContent=tr('已複製','已复制','Copied');
    }catch{
      urlField.hidden=false;urlField.value=href;urlField.focus();urlField.select();
    }
  };
  const rail=document.createElement('div');rail.id='lift-itinerary';$('pick-summary').after(rail);
  const references=document.createElement('div');references.id='entrance-refs';$('pick-evidence').after(references);
  // Evidence rows never create routing edges. Only an existing graph
  // entrance may be chosen by floor, including the graph's one-way rules.
  const refs=window.atlasAccess,accessButton=section('button',''),currentAccess=section('div','');
  accessButton.id='door-directory';$('class-example').after(accessButton);
  currentAccess.id='site-entrances';$('building-note').after(currentAccess);
  const book=dialog('access-book','<input type="search" id="access-query"><p class="hint" id="access-count"></p><div id="access-bridges"></div><div id="access-sites"></div>');
  function accessRows(code){
    const rows=refs.buildings[code],node=section('details','','access-row');
    const owner=buildings.find(b=>b.code===code);
    const floors=[...new Set(rows.map(r=>r.floor).filter(x=>x!=='—'))];
    node.append(section('summary',(owner?labelFor(owner):code)+(floors.length?' · '+floors.join(', '):'')));
    for(const row of rows){
      const src=refs.sources[row.source];
      const item=section('p',(row.floor==='—'?'':row.floor+' · ')+tr(row.tc,row.sc,row.en)+' ');
      item.append(external(src.title+' ↗',src.url));node.append(item);
    }
    return node;
  }
  function access(owner){
    currentAccess.replaceChildren();
    if(owner&&active===latest&&!comparison&&refs.buildings[owner.code]){
      currentAccess.append(section('small',tr('現況入口資料','现况入口资料','Entrance references')),accessRows(owner.code));
    }
  }
  function listAccess(){
    const list=$('access-sites'),q=$('access-query').value.toLowerCase().trim().split(/\s+/);
    list.replaceChildren();
    const decks=$('access-bridges');decks.replaceChildren();
    for(const pair of new Set(bridgePlaces.map(e=>e.pair))){
      const ends=bridgePlaces.filter(e=>e.pair===pair);
      const text=['天橋 天桥 bridge',...ends.flatMap(e=>[e.code,...e.names])].join(' ').toLowerCase();
      if(ends.length!==2||!q.every(word=>text.includes(word)))continue;
      const item=section('details','','access-row');
      item.append(section('summary',entryTitle(ends[0]).split(' · ')[0]+' · '+ends.map(e=>e.code).join(' ↔ ')));
      for(const end of ends){
        const pick=section('button',tr('設為終點','设为终点','Set destination')+' · '+entryTitle(end));
        pick.onclick=()=>{book.close();pickSlot=1;acceptPick(bridgePick(end));fitPlannerView();if(!picks[0])$('pick-input-a').focus()};
        item.append(pick);
      }
      const cross=section('button',tr('查看過橋路線','查看过桥路线','Show crossing'));
      cross.onclick=()=>{
        book.close();greenRoute=null;$('green-route').value='';
        picks=ends.map(bridgePick);pickSlot=1;computeTrip();fitPlannerView();map.scrollIntoView({block:'nearest'});
      };
      item.append(cross);decks.append(item);
    }
    if(decks.childElementCount===1)decks.firstChild.open=true;
    for(const [code,rows] of Object.entries(refs.buildings)){
      const owner=buildings.find(b=>b.code===code);
      const text=[code,owner?.name,owner&&zhHans(owner.name),owner?.en,...owner?.aliases||[],...rows.flatMap(r=>[r.floor,r.tc,r.sc,r.en])].join(' ').toLowerCase();
      if(!q.every(word=>text.includes(word)))continue;
      const block=accessRows(code),goal=plannerPlaces.find(p=>p.code===code);
      const doors=walkEntrances.get(code)||[];
      if(goal){
        for(const port of doors.length?doors:[undefined]){
          const btn=section('button',tr('設為終點','设为终点','Set destination')+' · '+(port?.floor||tr('附近步道','附近步道','Nearby path')));
          btn.onclick=()=>{
            book.close();pickSlot=1;acceptPick(plannerBuildingPick(goal,port));fitPlannerView();
            if(!picks[0])$('pick-input-a').focus();
          };
          block.append(btn);
        }
      }
      list.append(block);
    }
    if(list.childElementCount===1)list.firstChild.open=true;
    $('access-count').textContent=decks.childElementCount+tr(' 座天橋 · ',' 座天桥 · ',' crossings · ')+list.childElementCount+' / '+Object.keys(refs.buildings).length+' · '+
      tr('展開查看校方資料。可選樓層依步行路網顯示。','展开查看校方资料。可选楼层依步行路网显示。','Expand for CUHK sources. Available stops follow the selected walking network.');
  }
  $('access-query').oninput=listAccess;
  accessButton.onclick=()=>{window.rehearsal?.stop();stop();$('access-query').value='';listAccess();book.showModal();$('access-query').focus()};
  function routeNotice(){
    routeFoot.replaceChildren();rail.replaceChildren();references.replaceChildren();
    share.hidden=!routeLink();urlField.hidden=true;
    share.textContent=tr('複製路線','复制路线','Copy route');
    urlField.setAttribute('aria-label',share.textContent);
    const transfers=trip?.points.filter(isTransfer)||[];
    if(transfers.length){
      rail.append(section('strong',tr('分段試走','分段试走','Preview a transfer')));
      transfers.forEach((p,i)=>{
        const b=walkOwners.get(p.code);
        const name=b?buildingName(b):p.name||p.code||t('樓層轉換中');
        const jump=document.createElement('button');jump.type='button';
        jump.textContent=(i+1)+' · '+(p.code||name)+'  '+floorLabel(p);
        jump.title=name+' · '+floorLabel(p);
        jump.setAttribute('aria-label',(i+1)+' '+jump.title);
        jump.onclick=()=>window.rehearsal?.start({stopIndex:i});
        rail.append(jump);
      });
    }
    const codes=picks.map(p=>p?.b?.code||p?.path?.code||p?.crossing?.code);
    for(const code of new Set([...codes,...transfers.map(p=>p.code)])){
      if(!refs.buildings[code])continue;
      if(!references.childNodes.length)references.append(tr('校方入口資料','校方入口资料','CUHK entrance references'));
      references.append(accessRows(code));
    }
    const pair=codes.includes('XMTRN')&&codes.some(c=>c==='S7'||c==='H1A');
    // A separate OSM calculation is available for two outlying destinations.
    // Never join graphs by distance or equate a nearby point with a door.
    if((!trip&&pair&&netMode==='proposed')||netMode==='osm'){
      const osm=netMode==='osm',url=new URL(location.href);
      url.search='';url.hash='';url.searchParams.set('walk','points');
      url.searchParams.set('layer',flatMap?'2d':'3d');
      if(!osm)url.searchParams.set('net','osm');
      if(codes.every(Boolean)){url.searchParams.set('from',codes[0]);url.searchParams.set('to',codes[1])}
      if(osm)routeFoot.append('OpenStreetMap · ');
      const a=section('a',osm?tr('返回手繪路網','返回手绘路网','Back to drawn paths'):tr('查看 OSM 附近步道','查看 OSM 附近步道','Try nearby OSM paths'));
      a.href=url.href;routeFoot.append(a);
    }
    if(trip){
      const offsets=[0,1].filter(i=>endpointDistance(i)>8).map(i=>t(i?'終點':'起點')+' '+endpointDistance(i)+' m');
      if(offsets.length)routeFoot.append(section('span',tr('步道距定位點','步道距定位点','Path to pin')+' · '+offsets.join(' / ')+(trip.classDemo?tr(' · 入口待核',' · 入口待核',' · Entrances unconfirmed'):'')));
    }
    routeFoot.hidden=!routeFoot.childNodes.length;
  }
  window.atlasTools={access,sync,localize,phaseList,dimension,visit,tr,routeNotice,arrival};
  if(mode==='route')refreshPlanner();
  localize();updateBuilding();redraw();
  // Plan first. A 3D link, saved explicit opt-in or camera selection
  // still opens the model. Avoid downloading the world to browse a timeline.
  if(linkParams.has('atlas')&&!linkParams.has('layer')&&!linkParams.has('year')&&mode==='history'){
    let optIn=false;
    try{optIn=localStorage.getItem('cuhk-atlas-facade')==='on'}catch{}
    dimension(!optIn||matchMedia('(max-width:700px)').matches||!!navigator.connection?.saveData);
  }
  if(mode==='history'&&linkParams.has('year')){
    const y=snapshots.findIndex(s=>s.year===Number(linkParams.get('year')));
    if(y>=0)setYear(y);
  }
  if(mode==='history'&&linkParams.has('record')&&!linkParams.has('compare')){
    const b=byId.get(linkParams.get('record'));
    if(b&&state(b))showBuilding(b,!!b.point,true);
  }
  if(linkParams.has('camera'))visit(+linkParams.get('camera'));
  if(linkParams.has('archive'))$('archive-open').click();
})();
