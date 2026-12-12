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
    [1981,1989,'S3','逸夫書院啟用文瀾堂','逸夫书院启用文澜堂','Shaw opens Wen Lan Tang'],
    [1989,1998,'XLAKE','未圓湖整修重開','未圆湖整修重开','Lake Ad Excellentiam reopens'],
    [2009,2012,'C39A','康本國際學術園啟用','康本国际学术园启用','Yasumoto opens'],
    [2019,2021,'E10','中大醫院接管至啟用','中大医院接管至启用','From handover to hospital opening'],
    [2021,2023,'N12','梅雲堂落成與啟用','梅云堂落成与启用','Mei Yun Tang opens'],
    [2023,2025,'U9','蔡繼有宿舍從施工到啟用','蔡继有宿舍从施工到启用','A new United College hostel']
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
    const out=$('compare-url');
    try{
      await navigator.clipboard.writeText(url.href);
      $('compare-link').textContent=tr('已複製','已复制','Copied');
      setTimeout(()=>{$('compare-link').textContent=tr('複製對照','复制对照','Copy link')},1450);
    }catch{out.hidden=false;out.value=url.href;out.select()}
  };
  function chapter(i){
    const c=chapters[i];if(!c)return;
    stop();leaveExterior();
    if(comparison)pair(idx(c.from),idx(c.to),.34);
    else setYear(idx(c.to));
    showBuilding(c.b,true);$('history-panel').parentElement.scrollTop=0;
  }
  pick.onchange=()=>chapter(+pick.value);
  $('chapter-prev').onclick=()=>chapter(chapters.findLastIndex(c=>c.to<snapshots[active].year));
  $('chapter-next').onclick=()=>chapter(chapters.findIndex(c=>c.to>snapshots[active].year));
  function trace(owner){
    traceBox.replaceChildren();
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
    const filters=[
      [/動工|動土|開工|施工/,tr('動工與施工','动工与施工','Construction')],
      [/落成|竣工|建成|完成/,tr('竣工與落成','竣工与落成','Completion')],
      [/啟用|遷入|投入使用|開放/,tr('啟用與遷入','启用与迁入','Opening')],
      [/翻新|重建|擴建|改善|改建/,tr('擴建與翻新','扩建与翻新','Alterations')]
    ];
    filters.forEach(([re,name],k)=>{const count=rows.filter(r=>re.test(r.e[1])).length;if(count)select.add(new Option(name+' · '+count,k))});
    const display=()=>{
      list.replaceChildren();
      for(const {owner,e:[year,kind,note,url]} of rows){
        if(select.value!==''&&!filters[+select.value][0].test(kind))continue;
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
      $('compare-hint').textContent=tr('拖動比較 · 共用現況地形與外觀','拖动比较 · 共用现况地形与外观','Drag to compare · Present-day relief and exteriors');
      $('compare-link').textContent=tr('複製對照','复制对照','Copy link');
      $('compare-url').setAttribute('aria-label',$('compare-link').textContent);
      setSplit(comparison.split);
    }
    detail();
  }
  window.atlasGrowth={sync,exit,trace};
  if(mode==='history'&&!linkParams.has('camera')){
    const values=linkParams.get('compare')?.split(',').map(idx);
    if(values?.length===2&&values.every(i=>i>=0)){
      const colour=linkParams.get('colour');
      if(['history','college','terrain'].includes(colour)){$('map-colour').value=colour;updateMapColour()}
      const cut=Number(linkParams.get('cut'));
      pair(...values,cut>0&&cut<1?cut:.5);
      const owner=byId.get(linkParams.get('record'));
      if(owner&&(state(owner)||state(owner,comparison.left)))showBuilding(owner);
    }else if(linkParams.has('chapter'))chapter(chapters.findIndex(c=>c.b.code===linkParams.get('chapter')));
  }
  trace(byId.get(chosen));sync();
})();
