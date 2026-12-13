// The five entrances share one map, route planner and timeline.
(()=>{
  'use strict';
  if(terrainFrame)return;
  const {tr}=atlasTools;
  const map=$('map'),aside=$('atlas-panel'),nav=$('atlas-nav'),tools=$('atlas-tools');
  const button=(id,fn)=>{
    const b=document.createElement('button');
    b.id=id;b.type='button';b.onclick=fn;return b;
  };
  let time=['year','chapter','era','compare','rephoto'].some(k=>linkParams.has(k));
  let photos,photo;
  const folded=()=>aside.hidden;
  function expand(open){
    aside.hidden=!open;
    map.parentElement.classList.toggle('map-only',!open);
    fold.setAttribute('aria-expanded',String(open));
    fold.textContent=open?tr('收起面板','收起面板','Hide panel'):tr('展開面板','展开面板','Show panel');
    if(!open&&$('settings-open').getAttribute('aria-expanded')==='true')$('settings-open').click();
  }
  const fold=button('panel-toggle',()=>expand(folded()));
  fold.setAttribute('aria-controls',aside.id);
  $('settings-open').addEventListener('click',()=>{if(folded())expand(true)});
  const aerial=$('photo-mode');
  tools.querySelector('.dimension').append(aerial);aerial.hidden=false;
  tools.append(fold);
  const entry=button('entry-book',()=>window.atlasBook.open(chosen));
  $('building-name').after(entry);
  const reset=()=>{photo=null;expand(true);aside.scrollTop=0};
  $('history-mode').addEventListener('click',()=>{
    reset();time=false;atlasGrowth.exit();setYear(latest);sync();
  });
  for(const id of ['route-mode','photo-mode'])$(id).addEventListener('click',()=>{reset();sync()});
  $('time-mode').onclick=()=>{
    reset();time=true;
    if(mode!=='history')setMode('history');
    if(window.campusFly?.active)campusFly.close();
    leaveExterior();
    if(!comparison){
      if(active===latest)atlasGrowth.pair(year(1972),latest,.5);
      else $('compare-mode').click();
    }
    sync();
  };
  $('book-mode').onclick=()=>window.atlasBook.open();
  $('tour-mode').onclick=()=>{
    if(window.campusFly?.active){campusFly.close();return}
    reset();atlasTools.visit(0);
  };
  function locate(id,snapshot){
    const b=byId.get(id);
    if(!b?.point)return;
    const year=snapshot??snapshots.findLastIndex((_,i)=>state(b,i));
    if(year<0)return;
    reset();time=snapshot!=null||year!==latest;
    if(mode!=='history')setMode('history');
    atlasGrowth.exit();setYear(year);showBuilding(b,true);
    map.scrollIntoView({block:'nearest'});
  }
  const pick=document.createElement('select');
  pick.id='rephoto-pick';$('era-sites').after(pick);
  const bar=document.createElement('div');
  bar.id='rephoto-card';bar.hidden=true;
  bar.innerHTML='<div><strong></strong><p></p><small></small></div><div><a target="_blank" rel="noopener noreferrer"></a></div>';
  $('growth-bar').after(bar);
  const again=button('rephoto-reset',()=>{
    const current=photo;
    if(!current)return;
    if(flatMap||!facadeWanted)atlasTools.dimension(false);
    framePhoto(current);
    bar.scrollIntoView({block:'start'});
  });
  const done=button('rephoto-close',()=>{photo=null;sync()});
  const later=bar.querySelector('a').cloneNode();
  const views=document.createElement('div');
  views.id='photo-sides';
  const sideA=button('rephoto-a',()=>atlasGrowth.setSplit(.98));
  const sideB=button('rephoto-b',()=>atlasGrowth.setSplit(.02));
  const both=button('rephoto-both',()=>atlasGrowth.setSplit(.5));
  views.append(sideA,both,sideB);
  bar.lastChild.append(later,views,again,done);
  const year=y=>snapshots.findIndex(s=>s.year===y);
  function matches(p){
    if(!p||!comparison||mode!=='history')return false;
    const years=[snapshots[comparison.left].year,snapshots[active].year];
    return years.includes(p.from)&&years.includes(p.to);
  }
  function framePhoto(site){
    const [x,y,zoom,angle,tilt]=site.view;
    view={...view,x,y,zoom,angle,tilt};
    redraw();
  }
  function openPhoto(code,restore=false){
    const site=photos.find(p=>p.code===code);
    if(!site||year(site.from)<0||year(site.to)<0)return;
    const owner=buildings.find(b=>b.code===code);
    if(!owner)return;
    const saved=restore&&matches(site)&&viewParam.length===5&&viewParam.every(Number.isFinite);
    reset();time=true;
    if(mode!=='history')setMode('history');
    if(!saved){
      atlasGrowth.pair(year(site.from),year(site.to));
      if(flatMap||!facadeWanted)atlasTools.dimension(false);
      framePhoto(site);
    }
    showBuilding(owner);
    photo=site;sync();redraw();
    if(!restore||matchMedia('(max-width:840px)').matches)bar.scrollIntoView({block:'start'});
  }
  pick.onchange=()=>openPhoto(pick.value);
  // A camera preset still belongs to the same photo after panning.
  function sync(){
    if(mode!=='history'||window.campusFly?.active||exteriorReturn)photo=null;
    if(!matches(photo))photo=null;
    if(comparison||active!==latest)time=true;
    const current=window.campusFly?.active?'tour':mode==='history'&&time?'time':mode;
    document.documentElement.dataset.desk=current;
    for(const id of ['history','route','time','tour'])$(id+'-mode').setAttribute('aria-pressed',String(id===current));
    if(mode==='photo'||mode==='route'&&folded()&&lastMode!=='route')expand(true);
    lastMode=mode;
    entry.hidden=!chosen;
    if(current==='history')$('map-type').textContent=tr('探索校園','探索校园','Explore campus');
    if(current==='time')$('map-type').textContent=tr('時光地圖','时光地图','Time map');
    bar.hidden=!photo;
    document.documentElement.classList.toggle('photo-comparison',!!photo);
    pick.value=photo?.code||'';
    if(!photo)return;
    sideA.textContent='A · '+snapshots[comparison.left].year;
    sideB.textContent='B · '+snapshots[active].year;
    both.textContent=tr('並排','并排','Split');
    bar.querySelector('strong').textContent=photo.title;
    bar.querySelector('p').textContent=photo.caption;
    bar.querySelector('small').textContent=photo.uncertainty;
    const source=bar.querySelector('a');
    source.href=photo.url;source.textContent=photo.source+' ↗';
    later.hidden=!photo.afterUrl;
    if(photo.afterUrl){later.href=photo.afterUrl;later.textContent=photo.afterSource+' ↗'}
  }
  let lastMode=mode;
  function localize(){
    nav.setAttribute('aria-label',tr('瀏覽圖誌','浏览图志','Atlas navigation'));
    const items=[
      ['history-mode',tr('探索校園','探索校园','Explore'),'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16'],
      ['route-mode',tr('校園尋路','校园寻路','Directions'),'M7 18h10a3 3 0 000-6H7a3 3 0 010-6h9M16 3l4 3-4 3M7 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0'],
      ['time-mode',tr('時光地圖','时光地图','Time map'),'M4 10a8.5 8.5 0 118 11 9 9 0 01-7-3M1 6l3 4 4-3M12 7v5l4 2'],
      ['book-mode',tr('建築圖誌','建筑图志','Buildings'),'M3 4q5-2 9 1 4-3 9-1v15q-4-2-9 1-5-3-9-1zM12 5v15'],
      ['tour-mode',tr('山城漫遊','山城漫游','Campus tour'),'M2 19l8-15 5 10 3-5 4 10zM7 10l3 2 2-2']
    ];
    for(const [id,label,path] of items){
      const b=$(id);
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
      b.append(label);
    }
    entry.textContent=tr('翻閱建築圖誌','翻阅建筑图志','Open building record')+' ↗';
    aerial.textContent=tr('航拍','航拍','Aerial');
    expand(!folded());
    photos=atlasRephotos(language);
    const title=tr('原位看舊照','原位看旧照','Photo viewpoints');
    pick.replaceChildren(new Option(title,''),...photos.map(p=>new Option(p.title,p.code)));
    pick.setAttribute('aria-label',title);pick.options[0].disabled=true;
    pick.hidden=!photos.length;
    if(photo)photo=photos.find(p=>p.code===photo.code);
    again.textContent=tr('回到取景方向','回到取景方向','Restore view');
    done.textContent='×';done.title=tr('收起照片說明','收起照片说明','Close photo notes');
    done.setAttribute('aria-label',done.title);
    sync();
  }
  window.atlasDesk={sync,localize,locate,openPhoto,photoCode:()=>photo?.code,hasPhoto:code=>photos.some(p=>p.code===code)};
  new MutationObserver(sync).observe(map,{attributes:true,attributeFilter:['class']});
  localize();
  if(mode==='history'&&linkParams.has('rephoto')&&!linkParams.has('camera'))openPhoto(linkParams.get('rephoto'),true);
})();
