// The same camera and sourced records drive both sides. A snapshot year
// is a viewing date, separate from the dates printed on evidence links.
(()=>{
  'use strict';
  if(terrainFrame)return;
  const {tr}=atlasTools,map=$('map'),records=window.buildingEvidence.records;
  const chapters=[
    [1963,1969,'H1','范克廉樓與校園初建','范克廉楼与校园初建','The first campus buildings'],
    [1969,1972,'H3','大學圖書館落成','大学图书馆落成','The University Library opens'],
    [1972,1973,'N3','新亞遷入馬料水','新亚迁入马料水','New Asia moves to Ma Liu Shui'],
    [1973,1977,'H7','碧秋樓立於百萬大道旁','碧秋楼立于百万大道旁','The Mall gains Pi Ch’iu Building'],
    [1977,1981,'H9','邵逸夫堂開幕','邵逸夫堂开幕','Sir Run Run Shaw Hall opens'],
    [1981,1989,'S3','逸夫書院啟用文瀾堂','逸夫书院启用文澜堂','Shaw opens Wen Lan Tang'],
    [1989,1994,'N3','錢穆圖書館向上擴建','钱穆图书馆向上扩建','A new storey at Ch’ien Mu Library'],
    [1989,1998,'XLAKE','未圓湖整修重開','未圆湖整修重开','Lake Ad Excellentiam reopens'],
    [1998,2001,'H1','停車場變成文化廣場','停车场变成文化广场','A car park becomes Cultural Square'],
    [2001,2005,'N7A','合一亭落戶新亞','合一亭落户新亚','The Pavilion of Harmony opens'],
    [2009,2012,'C39A','康本國際學術園啟用','康本国际学术园启用','Yasumoto opens'],
    [2015,2018,'U2','胡忠圖書館換上玻璃入口','胡忠图书馆换上玻璃入口','A glass entrance at Wu Chung Library'],
    [2019,2021,'E10','中大醫院接管至啟用','中大医院接管至启用','From handover to hospital opening'],
    [2021,2023,'N12','梅雲堂落成與啟用','梅云堂落成与启用','Mei Yun Tang opens'],
    [2023,2025,'U9','蔡繼有宿舍從施工到啟用','蔡继有宿舍从施工到启用','A new United College hostel'],
    [2025,2026,'S7','逸華樓在北校園落成','逸华楼在北校园落成','Mona Shaw Hall in the north']
  ].map(([from,to,code,...titles])=>({from,to,b:buildings.find(b=>b.code===code),title:()=>tr(...titles)}));
  const idx=y=>snapshots.findIndex(s=>s.year===Number(y));
  const make=(type,id,after)=>{const node=document.createElement(type);node.id=id;after.after(node);return node};
  const bar=make('div','growth-bar',$('atlas-tools'));
  bar.innerHTML='<div class="chapters"><button id="chapter-prev">‹</button><select id="growth-chapter"></select><button id="chapter-next">›</button></div>'+
    '<button id="compare-mode"></button><div id="compare-pickers" hidden><label>A <select id="compare-a"></select></label><button id="compare-swap">⇄</button><label>B <select id="compare-b"></select></label><button id="compare-link"></button><input id="compare-url" readonly hidden></div>';
  const panel=make('div','growth-detail',$('history-text')),traceBox=make('div','phase-links',$('building-note'));
  const overlay=document.createElement('div');overlay.id='compare-overlay';overlay.hidden=true;
  overlay.innerHTML='<span id="compare-early"></span><span id="compare-late"></span><div id="compare-divider" role="slider" tabindex="0" aria-valuemin="2" aria-valuemax="98"><b aria-hidden="true">‹ ›</b></div><small id="compare-hint"></small>';
  map.append(overlay);
  const slider=$('compare-divider'),pick=$('growth-chapter'),a=$('compare-a'),b=$('compare-b');
  const btn=(name,action)=>{const el=section('button',name);el.type='button';el.onclick=action;return el};
  const title=(el,label)=>{el.title=label;el.setAttribute('aria-label',label)};
  // Map snapshots and the dates of the linked photographs are independent.
  // Open the original galleries with their captions and full source context.
  const lib='https://www.lib.cuhk.edu.hk/',ul=lib+'en/libraries/ul/ul50/gallery-';
  const newsletter='https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/';
  const views=[
    ['N3','N3',1989,1994,[970,791,18,2.45,.72],['錢穆圖書館','钱穆图书馆','Ch’ien Mu Library'],
      ['1993–94 年在天台加建一層。早期屋頂按現有牆頂推算，下層沿用現況材質。','1993–94 年在天台加建一层。早期屋顶按现有墙顶推算，下层沿用现况材质。','A storey was added in 1993–94. The early roof follows the model’s wall joint. Lower walls use modern textures.'],
      [['1973',lib+'en/libraries/nal/nal50/gallery-1970s/'],['1994',lib+'tc/libraries/nal/nal50/gallery-1990s/']],
      'https://alumni.com.cuhk.edu.hk/e-news/wu/'],
    ['Gate','H3',1981,1989,[645,1009,45,1.13,.53],['仲門與大學廣場','仲门与大学广场','Gate of Wisdom'],
      ['1987 年 12 月《門》在圖書館前揭幕。台基及鋪地按現況示意。','1987 年 12 月《门》在图书馆前揭幕。台基及铺地按现况示意。','The sculpture was unveiled in December 1987. The base and paving are shown using modern geometry.'],
      [['1983 / 2012',newsletter+'404/pdf/NSL404.pdf#page=6'],['1987',ul+'1980s/']]],
    ['H3','H3',1972,2012,[587,993,9,2.48,.72],['大學圖書館兩次擴建','大学图书馆两次扩建','University Library wings'],
      ['1993 年館舍擴至田家炳樓，2012 年新翼啟用。早期視圖沿現況屋面接縫推算北牆，未復原舊窗及停車場。','1993 年馆舍扩至田家炳楼，2012 年新翼启用。早期视图沿现况屋面接缝推算北墙，未复原旧窗及停车场。','The library expanded into Tin Ka Ping Building in 1993 and opened a new wing in 2012. The early north wall follows modern roof joints. Old windows and parking are not reconstructed.'],
      [['1972',ul+'opening/'],['1993',ul+'1990s/'],['2012',ul+'2010-2022/']]],
    ['H7','H7',1973,1977,[725,1004,5.7,-.22,.65],['百萬大道','百万大道','University Mall'],
      ['1977 年碧秋樓、兆龍樓落成。比較大道北側的深窗和遮陽構件，立面細節取自現況模型。','1977 年碧秋楼、兆龙楼落成。比较大道北侧的深窗和遮阳构件，立面细节取自现况模型。','Pi Ch’iu and Sui-Loong buildings were completed in 1977. Look for the recessed windows and sunshades along the Mall. Details use the modern models.'],
      [['1975 / 2012','https://www.iso.cuhk.edu.hk/chinese/publications/newsletter/article.aspx?articleid=54179']]],
    ['H1','H1',1998,2001,null,['范克廉樓前地','范克廉楼前地','Benjamin Franklin Centre'],
      ['2000 年，停車場改為文化廣場。校刊照片記錄前地的變化，模型顯示現況樓身。','2000 年，停车场改为文化广场。校刊照片记录前地的变化，模型显示现况楼身。','The car park became Cultural Square in 2000. Compare the forecourt in the photographs. The model shows the modern building.'],
      [['1983 / 2013',newsletter+'414/pdf/NSL414.pdf#page=9']]],
    ['N7A','N7A',2001,2005,[1110,777,35,1.04,.73],['合一亭與水池','合一亭与水池','Pavilion of Harmony'],
      ['2003 年 12 月舉行開幕禮。下一個地圖節點可見亭蓋、池沿和階梯。','2003 年 12 月举行开幕礼。下一个地图节点可见亭盖、池沿和阶梯。','The pavilion was inaugurated in December 2003. Look for the canopy, pool edge and steps in the next snapshot.'],
      [['2003',records.cN7A.events[0][3]]]],
    ['U2','U2',1972,2018,null,['胡忠圖書館正門','胡忠图书馆正门','Wu Chung Library'],
      ['2018 年翻新後，地下正門採用透明玻璃。兩期模型共用現況立面，可從照片比對入口。','2018 年翻新后，地下正门采用透明玻璃。两期模型共用现况立面，可从照片比对入口。','The ground-floor entrance gained a clear glass wall in 2018. Both views use the modern façade. Compare the doors in the galleries.'],
      [['1972',lib+'tc/libraries/ucl/ucl50/gallery-1970s/'],['2018',lib+'tc/libraries/ucl/ucl50/gallery-2018/']],
      lib+'sites/cuhk/files/page/about/newsletter/newsletter012019tc.pdf#page=3']
  ].map(([id,code,from,to,cam,name,note,photos,source])=>({id,code,from,to,cam,name,note,photos,source}));
  const era=make('select','era-sites',$('compare-mode'));
  const story=make('div','era-story',$('history-text'));
  let preferred='';
  function currentSite(owner){
    const ok=v=>v.code===owner?.code;
    return views.find(v=>ok(v)&&v.id===preferred)||views.find(v=>ok(v)&&v.id===owner?.code)||views.find(ok);
  }
  function describe(owner){
    const site=currentSite(owner);story.replaceChildren();
    story.hidden=mode!=='history'||!site;
    era.value=site&&comparison&&[site.from,site.to].every(y=>[snapshots[comparison.left].year,snapshots[active].year].includes(y))?site.id:'';
    if(story.hidden)return;
    const action=btn(tr(...site.name)+'  ·  '+site.from+' ↔ '+site.to,()=>visitEra(site));
    const links=section('div','');
    for(const [date,url] of site.photos)links.append(external(date+tr(' 影像 ↗',' 影像 ↗',' photos ↗'),url));
    if(site.source)links.append(external(tr('文獻 ↗','文献 ↗','Source ↗'),site.source));
    story.append(action,section('p',tr(...site.note)),links);
  }
  function visitEra(site){
    if(!site)return;
    preferred=site.id;
    if(flatMap||!facadeWanted)atlasTools.dimension(false);
    pair(idx(site.from),idx(site.to),['Gate','N7A'].includes(site.id) ? .32 : .5);
    const owner=buildings.find(b=>b.code===site.code);
    showBuilding(owner,true);
    if(site.cam){
      const [x,y,zoom,angle,tilt]=site.cam;view={...view,x,y,zoom,angle,tilt};redraw();
    }
    $('history-panel').parentElement.scrollTop=0;
    map.scrollIntoView({block:'nearest'});
  }
  era.onchange=()=>visitEra(views.find(v=>v.id===era.value));
  const selected=()=>chapters.findIndex(c=>c.to===snapshots[active].year);
  function setSplit(value){
    if(!comparison)return;
    comparison.split=clamp(value,.02,.98);
    const pct=Math.round(comparison.split*100);
    overlay.style.setProperty('--cut',comparison.split*100+'%');
    slider.setAttribute('aria-valuenow',pct);
    slider.setAttribute('aria-valuetext','A '+a.value+' · '+pct+'% / B '+b.value+' · '+(100-pct)+'%');
    $('compare-url').hidden=true;
    redraw();
  }
  function move(e){const r=overlay.getBoundingClientRect();if(r.width)setSplit((e.clientX-r.left)/r.width)}
  slider.onpointerdown=e=>{if(e.isPrimary){slider.setPointerCapture(e.pointerId);move(e)}};
  slider.onpointermove=e=>{if(slider.hasPointerCapture(e.pointerId))move(e)};
  slider.ondblclick=()=>setSplit(.5);
  slider.onkeydown=e=>{
    const cut=comparison?.split;
    const v={ArrowRight:cut+.025,ArrowLeft:cut-.025,Home:.02,End:.98,Enter:.5}[e.key];
    if(v!=null){e.preventDefault();e.stopPropagation();setSplit(v)}
  };
  function pair(left,right,cut=comparison?.split??.5){
    if(!snapshots[left]||!snapshots[right])return;
    stop();leaveExterior();comparison={left,split:cut};setYear(right);
  }
  function exit(){
    if(!comparison)return;
    comparison=null;stop();updateHistory();redraw();
  }
  $('compare-mode').onclick=()=>{
    if(comparison)return exit();
    const c=chapters[selected()];
    pair(c?idx(c.from):active===latest?idx(1972):active?active-1:latest,active);
  };
  a.onchange=b.onchange=()=>pair(idx(a.value),idx(b.value));
  $('compare-swap').onclick=()=>pair(active,comparison.left);
  $('compare-link').onclick=async()=>{
    const url=new URL(location.pathname,location.origin);
    const v=[view.x,view.y,view.zoom,view.angle,view.tilt].map(x=>+x.toFixed(5));
    url.search=new URLSearchParams({atlas:1,compare:a.value+','+b.value,cut:comparison.split.toFixed(4),
      layer:flatMap?'2d':'3d',view:v.join(','),record:chosen||'',colour:$('map-colour').value});
    const entry=currentSite(byId.get(chosen));
    if(entry)url.searchParams.set('era',entry.id);
    const photo=window.atlasDesk?.photoCode();
    if(photo)url.searchParams.set('rephoto',photo);
    const out=$('compare-url');
    try{
      await navigator.clipboard.writeText(url.href);
      $('compare-link').textContent=tr('已複製','已复制','Copied');
      setTimeout(()=>{$('compare-link').textContent=tr('複製對照','复制对照','Copy link')},1450);
    }catch{out.hidden=false;out.value=url.href;out.select()}
  };
  function chapter(i){
    const c=chapters[i];if(!c)return;
    preferred='';stop();leaveExterior();
    if(comparison)pair(idx(c.from),idx(c.to),.34);
    else setYear(idx(c.to));
    showBuilding(c.b,true);$('history-panel').parentElement.scrollTop=0;
  }
  pick.onchange=()=>chapter(+pick.value);
  $('chapter-prev').onclick=()=>chapter(chapters.findLastIndex(c=>c.to<snapshots[active].year));
  $('chapter-next').onclick=()=>chapter(chapters.findIndex(c=>c.to>snapshots[active].year));
  function trace(owner){
    describe(owner);traceBox.replaceChildren();
    const r=records[owner?.id];if(!r||r.aliasOf)return;
    const rows=[...(r.events||[])];
    if(r.map?.[0])rows.push([r.map[0],tr('校圖首見','校图首见','First map'),'',r.map[1]]);
    if(!rows.length)return;
    traceBox.append(section('strong',tr('追溯此處','追溯此处','Explore this site')));
    for(const [year,kind,note,url] of rows.sort((x,y)=>x[0]-y[0])){
      const i=snapshots.findIndex((s,i)=>s.year>=year&&state(owner,i));
      const row=section('span','');
      const el=btn(year+' · '+t(kind),()=>{
        stop();setYear(i);showBuilding(owner,true);map.scrollIntoView({block:'nearest'});
      });
      el.disabled=i<0;
      if(i>=0){el.dataset.snapshot=snapshots[i].year;el.title=t(note)+' → '+snapshots[i].year;
        if(year!==snapshots[i].year)el.append(' → '+snapshots[i].year)}
      row.append(el);
      if(url){const link=external('↗',url);title(link,year+' · '+t(kind)+' · '+t('來源 ↗'));row.append(link)}
      traceBox.append(row);
    }
  }
  function detail(){
    panel.replaceChildren();
    if([snapshots[active].year,comparison&&snapshots[comparison.left].year].includes(1963)){
      panel.append(external(tr('1963 · 崇基牌樓與至善亭（書院七十周年特刊） ↗',
        '1963 · 崇基牌楼与至善亭（书院七十周年特刊） ↗',
        '1963 · Chung Chi gate and pavilion in the 70th anniversary volume ↗'),
        'https://www.ccc.cuhk.edu.hk/ebook/ChungChi_70Book/'));
    }
    const i=selected(),c=chapters[i];
    if(c){
      const story=section('div','','chapter-story');
      story.append(btn(c.title()+' ↗',()=>chapter(i)));
      for(const [year,kind,,url,date] of records[c.b.id].events.filter(e=>e[0]>c.from&&e[0]<=c.to)){
        story.append(external((date||year)+' · '+t(kind)+' ↗',url));
      }
      panel.append(story);
    }
    const lo=snapshots[comparison?Math.min(active,comparison.left):active-1]?.year??-Infinity;
    const hi=snapshots[comparison?Math.max(active,comparison.left):active].year;
    const rows=buildings.flatMap(owner=>{
      const r=records[owner.id];if(!r||r.aliasOf)return [];
      return (r.events||[]).filter(([y])=>y>lo&&y<=hi).map(e=>({owner,e}));
    }).sort((x,y)=>x.e[0]-y.e[0]);
    const group=section('details','');
    const label=(isFinite(lo)?lo+' – ':'')+hi+' · '+rows.length+tr(' 項有年期的紀錄',' 项有年份的记录',' dated events');
    const summary=section('summary',label);group.append(summary);
    if(!rows.length){panel.append(section('small',label));return}
    const select=document.createElement('select'),list=section('div','','growth-events');
    title(select,tr('事件類型','事件类型','Event type'));
    select.add(new Option(tr('所有事件','所有事件','All events'),''));
    const matches=(e,re,k)=>e[5]?e[5]===['start','done','open','works'][k]:re.test(e[1]);
    const filters=[
      [/動工|動土|開工|施工/,tr('動工與施工','动工与施工','Construction')],
      [/落成|竣工|建成|完成/,tr('竣工與落成','竣工与落成','Completion')],
      [/啟用|遷入|投入使用|開放/,tr('啟用與遷入','启用与迁入','Opening')],
      [/翻新|重建|擴建|改善|改建/,tr('擴建與翻新','扩建与翻新','Alterations')]
    ];
    filters.forEach(([re,name],k)=>{const count=rows.filter(r=>matches(r.e,re,k)).length;if(count)select.add(new Option(name+' · '+count,k))});
    const display=()=>{
      list.replaceChildren();
      for(const {owner,e} of rows){
        const [year,kind,note,url]=e;
        if(select.value!==''&&!matches(e,filters[+select.value][0],+select.value))continue;
        const item=section('div',''),name=btn(labelFor(owner),()=>{
          if(!state(owner)&&!(comparison&&state(owner,comparison.left))){
            const j=snapshots.findIndex((s,j)=>s.year>=year&&state(owner,j));
            if(j<0)return;
            stop();setYear(j);
          }
          showBuilding(owner,true);map.scrollIntoView({block:'nearest'});
        });
        name.title=t(note);item.append(name,external(year+' · '+t(kind)+' ↗',url));list.append(item);
      }
    };
    select.onchange=display;group.ontoggle=()=>{if(group.open&&!list.childElementCount)display()};
    group.append(select,list);panel.append(group);
  }
  function sync(){
    bar.hidden=mode!=='history'||!!exteriorReturn;
    const enabled=!!comparison&&!bar.hidden;
    overlay.hidden=$('compare-pickers').hidden=!enabled;
    map.classList.toggle('comparing',enabled);
    if(bar.hidden)return;
    const heading=tr('歷年外觀','历年外观','Then and now');
    era.replaceChildren(new Option(heading,''),...views.map(v=>new Option(tr(...v.name),v.id)));
    title(era,heading);era.options[0].disabled=true;describe(byId.get(chosen));
    pick.replaceChildren(new Option(tr('校園成長史 · 選讀篇章','校园成长史 · 选读篇章','Campus stories'),'-1'),...chapters.map((c,i)=>new Option(c.to+'  '+c.title(),i)));
    pick.options[0].disabled=true;pick.value=selected();
    title(pick,tr('校園成長史','校园成长史','Campus stories'));
    for(const [key,str] of [['chapter-prev',tr('上一篇','上一篇','Previous chapter')],['chapter-next',tr('下一篇','下一篇','Next chapter')],['compare-swap',tr('對調年份','对调年份','Swap years')]])title($(key),str);
    $('chapter-prev').disabled=chapters[0].to>=snapshots[active].year;
    $('chapter-next').disabled=chapters.at(-1).to<=snapshots[active].year;
    $('compare-mode').textContent=enabled?tr('退出對照','退出对照','Exit comparison'):tr('時空對照','时空对照','Compare years');
    $('compare-mode').setAttribute('aria-pressed',enabled);
    if(enabled){
      for(const el of [a,b])el.replaceChildren(...snapshots.map(s=>new Option(s.year,s.year)));
      a.value=snapshots[comparison.left].year;b.value=snapshots[active].year;
      title(a,tr('左圖年份','左图年份','Left year'));title(b,tr('右圖年份','右图年份','Right year'));
      $('compare-early').textContent='A  ·  '+a.value;$('compare-late').textContent='B  ·  '+b.value;
      title(slider,tr('拖動分界線，雙擊置中','拖动分界线，双击居中','Drag divider, double click to centre'));
      $('compare-hint').textContent=tr('拖動分界線 · 查看兩期變化','拖动分界线 · 查看两期变化','Drag the divider to compare dates');
      $('compare-link').textContent=tr('複製對照','复制对照','Copy link');
      $('compare-url').setAttribute('aria-label',$('compare-link').textContent);
      setSplit(comparison.split);
    }
    detail();
  }
  window.atlasGrowth={sync,exit,trace,pair,setSplit};
  if(mode==='history'&&!linkParams.has('camera')){
    preferred=linkParams.get('era')||'';
    const values=linkParams.get('compare')?.split(',').map(idx);
    if(values?.length===2&&values.every(i=>i>=0)){
      const colour=linkParams.get('colour');
      if(['history','college','terrain'].includes(colour)){$('map-colour').value=colour;updateMapColour()}
      const cut=Number(linkParams.get('cut'));
      pair(...values,cut>0&&cut<1?cut:.5);
      const owner=byId.get(linkParams.get('record'));
      if(owner&&(state(owner)||state(owner,comparison.left)))showBuilding(owner);
    }else if(preferred)visitEra(views.find(v=>v.id===preferred));
    else if(linkParams.has('chapter'))chapter(chapters.findIndex(c=>c.b.code===linkParams.get('chapter')));
  }
  trace(byId.get(chosen));sync();
})();
