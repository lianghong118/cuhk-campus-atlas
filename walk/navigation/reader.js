'use strict';
// Opt-in consumer. The route remains authoritative even while scripts load, after a gap or if history is unavailable.
window.mountReader=function({seek,stop,params}){
 const $=id=>document.getElementById(id),panel=$('reader'),btn=$('readTrigger');
 let checked='',queued=-1,enabled=false,loading=null,packet=null,marks=[],current=-1,last=null,wantResume=params.get('resume')||'',generation=0;
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const link=(url,label)=>/^https?:\/\//i.test(url)?'<a href="'+safe(url)+'" target="_blank" rel="noopener noreferrer">'+safe(label)+' ↗</a>':'';
 const cite=k=>link(SOURCES[k][2],SOURCES[k][0]+' · '+SOURCES[k][1]);
 const fmt=n=>n.toFixed(1);
 function load(src){return new Promise((ok,fail)=>{let el=document.createElement('script');el.src=src;el.onload=ok;el.onerror=fail;document.head.append(el)})}
 function reset(){
  checked='';queued=-1;packet=null;current=-1;marks=[];last=null;generation++;
  $('readList').replaceChildren();$('readCard').replaceChildren();$('readCount').textContent='';
  $('readPosition').textContent='';$('moreRead').hidden=true;
  if($('record').open)$('record').close();
 }
 function change(r){
  reset();btn.disabled=!r;
  $('readHint').textContent=r?'按路线进度读取建筑资料。':'没有连续路线，暂不关联沿途地点。';
  if(!r){wantResume='';return}
 }
 async function toggle(value){
  enabled=value;panel.hidden=!value;document.body.classList.toggle('reading',value);
  btn.setAttribute('aria-pressed',String(value));
  if(!value){wantResume='';reset();return}
  if(!loading)loading=(async()=>{await load('../catalogue.js');await load('../research.js');await load('../reading.js');if(!window.AtlasReading)throw Error('unavailable')})();
  try{await loading}catch{loading=null;$('readHint').textContent='图志暂不可用，仍可继续寻路。';return}
  if(enabled&&!packet){const p=window.routeSnapshot?.();if(p)init(p)}
 }
 function init(p){
  if(!enabled||!window.AtlasReading||packet||!p)return;
  marks=AtlasReading.collect(p);
  if(!marks.length){$('readHint').textContent='路线契约无法核对，本次不展示沿途历史。';return}
  packet=p;
  $('readCount').textContent=marks.length+' 处';
  $('readHint').textContent='按行程排序。沿线取平面 30 米内的目录点，楼层、视线与入口待核。';
  const token=generation;
  marks.forEach((s,i)=>{
   const el=document.createElement('button');el.type='button';el.dataset.place=s.placeId;
   el.innerHTML='<i>'+String(i+1).padStart(2,'0')+'</i><span>'+safe(s.name)+'<small>'+safe(s.placeId)+' · '+safe(s.level)+'</small></span><b>'+fmt(s.metres)+' m</b>';
   el.onclick=()=>{if(token===generation&&window.routeSnapshot?.()?.routeId===s.routeId){queued=i;seek(s.metres,s.stepIndex)}};
   $('readList').append(el);
  });
  const resume=wantResume;wantResume='';
  if(resume){
   const m=Number(params.get('m')),i=p.orderedStepIds.indexOf(params.get('sid')),s=p.steps[i];
   if(p.routeId===resume&&s&&Number.isFinite(m)&&s.start<=m&&m<=s.end){
    seek(m,i);return;
   }
   $('readHint').textContent='原路线或图段已变化，未恢复旧进度。邻近位置仍待核。';
  }
  follow(p.frame.metres,p.frame.stepIndex);
 }
 function select(i){
  if(i<0||i>=marks.length||current===i)return;
  current=i;const s=marks[i],entry=AtlasReading.story(s.placeId),b=AtlasReading.byId(s.placeId);
  const list=$('readList');
  [...list.children].forEach((el,k)=>el.setAttribute('aria-pressed',String(k===i)));
  const a=list.children[i],box=list.getBoundingClientRect(),rect=a.getBoundingClientRect();
  if(rect.top<box.top||rect.bottom>box.bottom)list.scrollTop+=rect.top-box.top-list.clientHeight/3;
  if(rect.left<box.left||rect.right>box.right)list.scrollLeft+=rect.left-box.left-4;
  const source=entry.refs.length?cite(entry.refs[0]):entry.indexed?.length?link(entry.indexed[0].url,entry.indexed[0].date+' · '+entry.indexed[0].type+'（线索）'):b?.map?link(b.map[1],b.map[0]+' 图页线索'):'';
  $('readCard').innerHTML='<small>'+safe(s.relation)+' · '+safe(s.placeId)+'　'+safe(s.level)+'</small><h3>'+safe(s.name)+'</h3><strong>'+safe(entry.title)+'</strong><p>'+safe(entry.body)+'</p>'+source+
    '<div class="locator">读点在第 '+(s.stepIndex+1)+' 段 · '+safe(s.edgeId.split('/').at(-1))+(s.offset==null?'':' · 离目录点约 '+fmt(s.offset)+' 米')+'</div>';
  $('moreRead').hidden=!b;
  $('moreRead').textContent=entry.reading?'读楼史、文学与出处 →':'查看资料和待核项 →';
 }
 function follow(m,stepIndex){
  if(!marks.length)return;
  let i=0;
  for(let k=1;k<marks.length;k++)if(marks[k].metres<=m+1e-6)i=k;
  // When stops coincide, an explicit jump can select either one.
  if(marks[current]&&Math.abs(marks[current].metres-m)<1e-6)i=current;
  if(queued>=0&&Math.abs(marks[queued].metres-m)<1e-6)i=queued;
  queued=-1;
  select(i);const next=marks[i+1],ahead=next?Math.ceil(Math.max(0,next.metres-m)):null;
  const label=next?'下一处　'+next.name+' · 约 '+ahead+' 米':'已到最后一处读点';
  if(last!==label){$('readPosition').textContent=label;last=label}
 }
 function pulse(id,m,idx,actual,requested){
  if(!enabled||!window.AtlasReading)return;
  const key=[id,actual,requested,idx].join('|');
  if(!packet||key!==checked){
    const live=window.routeSnapshot?.();
    if(!live)return;
    if(!packet){init(live);if(packet)checked=key;return}
    if(DAPOShared.bind(live).status!=='compute_only'){
      reset();$('readHint').textContent='当前图层或图段暂未通过契约检查。';return;
    }
    checked=key;
  }
  if(packet?.routeId===id)follow(m,idx);
 }
 function snapshot(){
   const live=window.routeSnapshot?.();
   if(!enabled||!packet||!live||live.routeId!==packet.routeId||!marks[current])return null;
   return {routeId:packet.routeId,...DAPOShared.version,mode:packet.mode,metres:live.frame.metres,stepId:live.frame.stepId,
     currentPlaceId:marks[current].placeId,radiusXY:AtlasReading.radius,stops:marks.map(s=>({...s})),
     fieldVerified:false,notes:'目录点平面邻近只作阅读提示。不能推定可见、进入、同层或实地通行。'};
 }
 function details(){
  const s=marks[current],p=window.routeSnapshot?.();
  if(!s||p?.routeId!==s.routeId)return;
  stop();const b=AtlasReading.byId(s.placeId),t=AtlasReading.story(s.placeId);
  if(!b)return;
  const params=new URLSearchParams(DAPOShared.query({from:p.from,to:p.to,mode:p.mode,routeId:p.routeId},p.frame.requested));
  for(const [k,v] of Object.entries({read:'1',resume:p.routeId,sid:p.frame.stepId,m:String(p.frame.metres)}))params.set(k,v);
  if(window.storyBack)params.set('back',window.storyBack);
  if(p.service&&new URLSearchParams(location.search).get('service')==='ccl-pickup')params.set('service','ccl-pickup');
  const reading=t.reading?'<h3>文学地景 · '+safe(t.reading[1])+'</h3><p>'+safe(t.reading[2])+'</p>'+cite(t.reading[0]):'';
  const events=t.events?.map(([d,k,txt,source,strength])=>'<p><b>'+d+'　'+k+'</b> · '+strength+'<br>'+txt+'<br>'+cite(source)+'</p>').join('')||'';
  $('recordTitle').textContent=s.name;
  $('recordBody').innerHTML='<small>'+safe(s.placeId)+' / '+safe(s.atlasId)+' · '+safe(s.level)+' · 历史与实地通行须分别核实</small><h3>'+safe(t.title)+'</h3><p>'+safe(t.body)+'</p>'+
   t.refs.map(cite).join('<br>')+reading+events+(t.indexed||[]).map(e=>'<p>'+link(e.url,e.date+'　'+e.type+' · 待核')+'</p>').join('')+
   (b.map?'<p>'+link(b.map[1],b.map[0]+' 年 · 本项目校图线索')+'　图上可辨不能推定竣工。</p>':'')+
   '<p>'+safe(t.note||'实际使用与建筑年代请分别查证。')+'</p><a class="fullRecord" href="../index.html?'+safe(params.toString())+'#book/'+safe(s.storyId||s.placeId)+'">完整图志 · 可返回此进度 →</a>';
  $('record').showModal();$('record').scrollTop=0;
 }
 $('moreRead').onclick=details;
 $('hideRecord').onclick=()=>$('record').close();
 $('hideRead').onclick=()=>{toggle(false);btn.focus({preventScroll:true})};
 btn.onclick=async()=>{
  await toggle(!enabled);
  if(enabled&&matchMedia('(max-width:860px)').matches)document.getElementById('playback').scrollIntoView({block:'start'});
 };
 window.readingSnapshot=snapshot;
 if(params.get('read')==='1')toggle(true);
 return {pulse,change,snapshot};
};
