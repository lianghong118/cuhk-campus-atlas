// A local reading room. Records are immutable. Notes stay separate, even
// when an editor saves or exports an incomplete suggestion for review.
(()=>{
  'use strict';
  if(terrainFrame)return;
  const {tr}=atlasTools;
  const el=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  function action(label,fn,cls){
    const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;
  }
  function link(title,href){
    const a=el('a',title+' ↗');
    a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  const dialog=el('dialog',null,'atlas-dialog');
  dialog.id='catalogue';dialog.setAttribute('aria-labelledby','catalogue-title');
  dialog.innerHTML='<div class="dialog-top"><h2 id="catalogue-title"></h2><button id="catalogue-close">×</button></div>'+
    '<div class="catalogue-body"><div id="catalogue-index"><input id="catalogue-query" type="search" autocomplete="off">'+
    '<p id="catalogue-count" role="status"></p><div id="catalogue-items"></div></div>'+
    '<article id="catalogue-record" tabindex="-1"></article></div>';
  document.body.append(dialog);
  const query=$('catalogue-query'),items=$('catalogue-items'),page=$('catalogue-record');
  const mobile=matchMedia('(max-width:700px)');
  let data,lang,selected;
  const notes=new Map();
  function edit(record){
    const key='cuhk-atlas-note-v1-'+record.id;
    const fields=el('details');fields.id='catalogue-draft';
    const heading=el('summary',tr('補充一條資料','补充一条资料','Suggest a correction'));
    const msg=el('p');msg.setAttribute('role','status');
    const saved=()=>{
      try{
        const parsed=JSON.parse(localStorage.getItem(key));
        if(parsed?.record?.id===record.id)return parsed.proposal;
      }catch{}
    };
    const draft=notes.get(record.id)||saved()||{};
    const inputs={};
    function field(name,title,control){
      const label=el('label',title);
      control.id='draft-'+name;control.value=typeof draft[name]==='string'?draft[name]:'';
      if(control.tagName==='SELECT'&&!control.value)control.selectedIndex=0;
      if(control.tagName!=='SELECT')control.maxLength=name==='description'?2000:500;
      control.autocomplete='off';inputs[name]=control;
      label.append(control);fields.append(label);
    }
    const kinds=el('select');
    for(const [id,...labels] of [
      ['history','年代與沿革','年代与沿革','Building history'],['access','入口與交通','入口与交通','Access'],
      ['image','照片及外觀','照片及外观','Photographs'],['name','名稱及別名','名称及别名','Names'],
      ['other','其他','其他','Other']
    ])kinds.append(new Option(tr(...labels),id));
    fields.append(heading,el('p',tr('只存於這部裝置。請勿填入姓名、學號或聯絡資料。','只存在这台设备上。请勿填入姓名、学号或联系方式。','Stored on this device only. Omit names, student IDs and contact details.')));
    field('topic',tr('類別','类别','Category'),kinds);
    field('date',tr('相關日期或年代（可留空）','相关日期或年代（可留空）','Date or period (optional)'),el('input'));
    field('description',tr('建議與待核實之處','建议与待核实之处','Change and uncertainties'),el('textarea'));
    field('citation',tr('公開來源、館藏編號或實察記錄','公开来源、馆藏编号或观察记录','Public source, reference or field notes'),el('input'));
    const proposal=()=>Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));
    const review=()=>({
      schema:'cuhk-atlas.review.v1',record:{id:record.id,code:record.code,name:record.name},
      language,proposal:proposal(),updatedAt:new Date().toISOString(),
      review:{status:'pending',sourceVerified:null,locationVerified:null,rightsCleared:null,decision:null,comments:''}
    });
    fields.oninput=()=>{notes.set(record.id,proposal());msg.textContent=tr('尚未儲存','尚未保存','Unsaved changes')};
    const actions=el('div',null,'record-actions');
    actions.append(action(tr('儲存本機草稿','保存本地草稿','Save locally'),()=>{
      try{
        localStorage.setItem(key,JSON.stringify(review()));
        msg.textContent=tr('已存於此瀏覽器。','已保存在此浏览器。','Saved in this browser.');
      }catch{msg.textContent=tr('無法寫入本機，仍可匯出。','无法写入本地，仍可导出。','Storage unavailable. You can still export.')}
    }),action(tr('匯出待審 JSON','导出待审 JSON','Export for review'),()=>{
      const packet=review();
      for(const k of ['description','citation']){
        if(!packet.proposal[k]){
          msg.textContent=tr('請填寫建議和來源，再匯出。','请填写建议和来源，再导出。','Add your suggestion and a source before exporting.');
          inputs[k].focus();return;
        }
      }
      const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
      a.href=url;a.download='atlas-review-'+record.id+'.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),15000);
      msg.textContent=tr('檔案供人工核對，未送出。','文件供人工核对，未发送。','For manual review. Nothing was submitted.');
    },'record-primary'),action(tr('清除草稿','清除草稿','Clear draft'),()=>{
      try{localStorage.removeItem(key)}catch{msg.textContent=tr('無法存取本機草稿。','无法访问本地草稿。','Local storage unavailable.');return}
      notes.delete(record.id);
      for(const v of Object.values(inputs))v===kinds?kinds.selectedIndex=0:v.value='';
      msg.textContent=tr('草稿已清除。','草稿已清除。','Draft cleared.');
    }));
    fields.append(actions,msg);
    return fields;
  }
  function render(r){
    page.replaceChildren();page.scrollTop=0;
    if(!r){page.append(el('p',tr('試試其他名稱或編號。','试试其他名称或编号。','Try another name or code.')));return}
    const back=action('‹ '+tr('名錄','名录','Directory'),()=>{dialog.classList.remove('reading');query.focus()},'record-back');
    const unknown=tr('待核實','待核实','Unverified');
    page.dataset.id=r.id;
    page.append(back,el('span',[r.code,...r.aliases].filter(Boolean).join('  ·  '),'record-code'),el('h3',r.name));
    const names=[...new Set(r.names)].filter(n=>n&&n!==r.name);
    if(names.length)page.append(el('p',names.join('  /  '),'record-alias'));
    const actions=el('div',null,'record-actions');
    const b=byId.get(r.id);
    const pin=action(tr('地圖定位','地图定位','Locate'),()=>{dialog.close();atlasDesk.locate(r.id)},'record-primary');
    pin.disabled=!r.located||!b?.point||!snapshots.some((_,i)=>state(b,i));
    if(b?.referenceSite)pin.textContent=tr('查看估算位置','查看估算位置','View approximate site');
    if(pin.disabled)pin.textContent=tr('位置待核','位置待核','Location pending');
    actions.append(pin);
    const photo=atlasDesk.hasPhoto(r.code);
    if(photo)actions.append(action(tr('原位看舊照','原位看旧照','Photo viewpoint'),()=>{dialog.close();atlasDesk.openPhoto(r.code)}));
    actions.append(action(tr('補充資料','补充资料','Add a note'),()=>{
      const draft=$('catalogue-draft');draft.open=true;draft.scrollIntoView({block:'start'});$('draft-description').focus({preventScroll:true});
    }));
    const permalink=el('a',tr('檔案連結','档案链接','Record link')+' ↗');
    permalink.href='?atlas=1&layer=2d&catalogue='+encodeURIComponent(r.id);actions.append(permalink);
    page.append(actions);
    const views=atlasExteriorSources(r.code,language);
    if(views.length){
      const photos=el('details',null,'record-photos');
      photos.append(el('summary',tr('歷年外觀資料','历年外观资料','Exterior archives')+' · '+views.length));
      const sources=el('div',null,'record-sources');
      for(const [title,url] of views)sources.append(link(title,url));
      photos.append(sources);page.append(photos);
    }
    const timeline=el('div',null,'record-timeline');
    for(const e of r.events){
      const row=el('div'),description=el('div');
      row.append(el('time',e.date||String(e.year)));
      description.append(e.url?link(e.label,e.url):el('strong',e.label));
      if(e.detail)description.append(el('p',e.detail));
      // Name the actual map snapshot. An event can precede the first
      // documented map state, or refer to a structure with no point.
      if(r.located&&b?.point){
        const i=snapshots.findIndex((s,i)=>s.year>=e.year&&state(b,i));
        if(i>=0){
          const label=tr('查看 '+snapshots[i].year+' 年地圖','查看 '+snapshots[i].year+' 年地图','View '+snapshots[i].year+' map');
          const jump=action(label+' →',()=>{dialog.close();atlasDesk.locate(r.id,i)},'record-year');
          jump.dataset.snapshot=snapshots[i].year;
          description.append(jump);
        }
      }
      row.append(description);timeline.append(row);
    }
    page.append(el('h4',tr('建築沿革','建筑沿革','History')),
      el('p',tr('校圖首見','校图首见','First recorded map')+'  ·  '+(r.mapYear||unknown),'record-first'),
      r.events.length?timeline:el('p',unknown));
    for(const note of r.notes)page.append(el('p',note,'record-note'));
    page.append(el('h4',tr('入口與通行','入口与通行','Access and entrances')));
    if(!r.access.length)page.append(el('p',unknown));
    else{
      const list=el('ul');
      r.access.forEach((text,i)=>{
        const item=el('li',text+' ');
        if(r.accessUrls[i])item.append(link(tr('來源','来源','Source'),r.accessUrls[i]));
        list.append(item);
      });
      page.append(list);
    }
    const sources=el('div',null,'record-sources');
    for(const src of r.sources)sources.append(link(src.label,src.url));
    page.append(el('h4',tr('查閱來源','查阅来源','Sources')),r.sources.length?sources:el('p',unknown),edit(r));
  }
  function choose(record,focus){
    selected=record?.id;
    for(const b of items.children)b.setAttribute('aria-pressed',String(b.dataset.id===selected));
    render(record);
    if(focus){dialog.classList.add('reading');page.focus({preventScroll:true})}
  }
  function list(id){
    const rows=data.search(query.value);
    $('catalogue-count').textContent=rows.length+' / '+data.all.length+' '+tr('項','项','records');
    const frag=document.createDocumentFragment();
    for(const r of rows){
      const item=action('',()=>choose(r,true));
      item.dataset.id=r.id;
      item.append(el('b',r.code),el('span',r.name));frag.append(item);
    }
    items.replaceChildren(frag);items.scrollTop=0;
    const record=rows.find(r=>r.id===id)||rows[0];
    choose(record,!!id&&!!record);
    if(id&&record&&dialog.open)items.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  }
  query.oninput=()=>list();
  query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)items.firstElementChild?.click()};
  $('catalogue-close').onclick=()=>dialog.close();
  function open(id){
    if(!data||lang!==language){lang=language;data=atlasCatalogue(lang)}
    stop();resetRoutePlayback();if(window.campusFly?.active)campusFly.close();
    $('catalogue-title').textContent=tr('建築圖誌','建筑图志','Building directory');
    $('catalogue-close').setAttribute('aria-label',tr('關閉','关闭','Close'));
    query.placeholder=tr('樓名、編號或簡稱','楼名、编号或简称','Search by name or code');
    query.setAttribute('aria-label',query.placeholder);
    dialog.classList.remove('reading');query.value='';
    const found=data.all.find(r=>r.id===id);
    dialog.showModal();list(found?.id);
    if(!found||!mobile.matches)query.focus({preventScroll:true});
  }
  window.atlasBook={open};
  if(linkParams.has('catalogue')&&!linkParams.has('camera')&&mode==='history'&&!document.querySelector('dialog[open]'))open(linkParams.get('catalogue'));
})();
