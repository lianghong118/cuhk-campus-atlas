'use strict';
(function(host){
 const $=id=>document.getElementById(id),p=evidencePolicy;
 host.edgeLocation=s=>{
  const [u,v]=[s.fromIndex,s.toIndex].map(i=>atlasMeta.graph.nodes[i]);
  if(s.kind==='lift'&&s.code==='H40A')return 'H40A · 仅高度参考';
  if(u?.code&&v?.code&&u.code!==v.code){
   return [u,v].map(p=>[p.code,p.floor].filter(Boolean).join(' ')).join(' → ')+(s.kind==='bridge'&&Math.abs(s.deltaZ_m)<.01?'（图上同高）':'');
  }
  return [s.code,[...new Set(s.floor.filter(Boolean))].join(' → ')].filter(Boolean).join(' · ');
 };
 const examples=[
 ['大学站 → 康本 YIA','XMTRN','C39A'],['大学站 → 崇基取书附近','XMTRN','C11'],['大学站 → 大学图书馆','XMTRN','H3'],
 ['大学站 → 新亚钱穆图书馆','XMTRN','N3'],['大学站 → 联合胡忠图书馆','XMTRN','U2'],
 ['大学站 → 工程 H25','XMTRN','H25'],['大学站 → 工程 H32 地下','XMTRN','H32'],
 ['范克廉楼 → 大学图书馆 · 对照 C','H1','H3'],['大学图书馆 → 联合水塔 · 对照 D','H3','XUCWT'],
 ['李兆基楼 G/F → 3/F','door-2456','door-2458'],['工程楼 G/F → 9/F','door-2444','door-2448'],
 ['蒙民伟楼 7/F → G/F','door-2467','door-2465'],['霍英东升降机两端','fok-low','bridge-fok-1']
 ];
 for(const [text,a,b] of examples)$('example').append(new Option(text,a+'~'+b));
 $('exitChecks').onclick=()=>$('checks').close();
 function add(el,tag,t){const n=document.createElement(tag);n.textContent=t;el.append(n);return n}
 function link(el,t,url){const n=add(el,'a',t);n.href=url;n.target='_blank';n.rel='noopener noreferrer';return n}
 const reasons={unknown:'未识别、重名或受限的地点。请在列表中重新选择。',estimated:'3/F 门为估算点，相关接驳已排除。',unsnapped:'缺少可信的接驳位置。',same:'两点共用一个图上锚点，无法生成独立路径。',direction:'该门在图上只允许进楼，禁止反向绕行。',disconnected:'排除待核接驳后，此方向在图上断开。',filter:'按当前筛选无完整有向路径。'};
 host.checkEvidence=(a,b,r,why,jump,stop)=>{
  const from=a?.id,to=b?.id,el=$('review'),body=$('checkBody');
  el.replaceChildren();body.replaceChildren();
  $('example').value=from+'~'+to;
  if(!r)$('notice').textContent=reasons[why]||'缺少完整路线。';
  const focus=new Set([a?.code,b?.code,...(r?.steps||[]).map(s=>s.code)]);
  const C=focus.has('H1')&&focus.has('H3'),D=focus.has('H23A')||focus.has('XUCWT')&&focus.has('H3');
  const c11=focus.has('C11'),h3=focus.has('H3'),station=focus.has('XMTRN');
  const j=from==='XMTRN'&&p.comparison[to], warnings=(r?.steps||[]).filter(s=>s.evidence.possibleStairs||s.evidence.heightAlert||s.kind!=='walk'||s.evidence.kindConflict.length||s.crossing);
  const title=add(el,'div','');title.className='reviewHead';
  add(title,'b',r?'图上可算 · 全程通行待核':'未生成路线');
  const btn=add(title,'button','证据与风险 ↗');btn.id='audit';btn.onclick=()=>{stop();$('checks').showModal();$('checks').scrollTop=0};
  if(c11){add(el,'span','C11 仅到附近。G/F 取书须持 CU Link，本馆闭馆且阅览室开放时用独立入口。门位待核。 ');link(el,'校方楼层图',p.service.fallback)}
  else if(C)add(el,'span','校方 C 线含行政楼阶梯。图线与两段参考楼梯尚未逐段对齐。')
  else if(D)add(el,'span','D 线快梯起层待核。李兆基楼 3/F 门为估算点，图线不代表 D 线。')
  else if(h3){add(el,'span','图线止于大学图书馆附近。入口和门禁待核。 ');link(el,'查当日馆历',p.service.sources[1])}
  else if(station&&focus.has('H32')&&!r)add(el,'span','校方有工程楼捷径指引，站至地下的接驳仍待核。')
  else if(r)add(el,'span','含 '+r.steps.filter(s=>s.kind==='stairs').length+' 段标示楼梯，'+r.steps.filter(s=>s.evidence.heightAlert).length+' 段模型高差异常。无障碍未核。');
  const dual=r?.steps.filter(e=>e.evidence.dualStairs)||[];
  if(dual.length){
   const jumpBtn=add(el,'button','查看疑似楼梯 · 第 '+dual.map(e=>e.i+1).join('、')+' 段');
   jumpBtn.id='stairRisk';jumpBtn.onclick=()=>jump(dual[0].start+dual[0].span/2,dual[0].i);
  }
  const h=t=>add(body,'h3',t),line=t=>add(body,'p',t);
  h('图线的起止范围');line('核对日为 2026-12-27。仅展示有向图上的候选路径。开放时段、访客权限、设备运行和无障碍通行均须另核。');
  for(const v of [a,b])if(v){
   const delta=v.knownPin&&v.xy?' · 距图标 '+Math.hypot(v.x-v.pin[0],v.y-v.pin[1]).toFixed(1)+' m':'';
   line(v.name+' · '+(v.estimated?'估算门位，已暂停':!v.connected?'无接驳':v.door?'模型门口 '+v.floor:v.kind==='bridge'?'桥端':v.nodeId?'图上路点':'路段投影')+delta);
  }
  if(!r)line(reasons[why]);
  const old=p.removed[from+'~'+to];
  if(old){
    const labels={proposal:'推定接驳',level:'层级待核','platform-jump':'平台高差异常','transfer-unknown':'跨楼接驳待核','fixed-jump':'固定高差异常','door-z-conflict':'门口标高冲突','estimated-door':'估算门位'};
    h('旧路线中已排除的边');line(old.map(([id,why])=>id+' '+labels[why]).join('、')+'。仅表示旧线需要复核，现场是否封闭未知。');
  }
  if(c11){h('崇基图书馆自助取书');line('仅限合资格中大师生，须用 CU Link。G/F Reading Room 开放时才可取书。主馆关闭时使用独立入口。坐标和门节点留空。');link(body,'G/F 平面图',p.service.fallback);link(body,'核对开放日历',p.service.sources[1])}
  if(j){
   h('Jengmap · Leo Cheung');line('大学站 A 出口到同名地标的估算约 '+j.metres+' m、'+j.minutes+' 分钟。'+(j.steps!=null?'标注 '+j.steps+' 级。':'未列级数。')+'北面出口是否同点、目标门和逐段路径均未对齐。两边或共用底图，不能据此认定可走。');
   link(body,'地标来源',j.url);link(body,'来源与署名','https://jengmap.com/credits.html');
  }
  const ids=new Set();
  if(station)ids.add('a').add('exitaparking');
  if(c11)ids.add('oal3').add('c11pickup').add('c11door');
  if(h3)ids.add('oal5');
  if(C)ids.add('c').add('bfc');
  if(D||focus.has('U2'))ids.add('d').add('oal6').add('lskentry');
  if(focus.has('H32')||focus.has('H25')||h3)ids.add('oal8').add('h25').add('erbtraffic');
  if(focus.has('C39A'))ids.add('yia');
  if(focus.has('H30')||focus.has('N3'))ids.add('oal4').add('newasia');
  if(station||focus.has('C38')||focus.has('C41B'))ids.add('ccbridge');
  if(ids.size)h('校方资料能说明什么');
  const notice=id=>{const s=p.notices.find(x=>x.id==='cuhk.'+id);if(s){link(body,s.scope+(s.date?' · '+s.date:''),s.url);line(s.fact+s.limit)}};
  ids.forEach(notice);
  if(r){
   h('逐段检查 · '+warnings.length+' 段');line('点选可跳到同一条图边。坡度由模型估算，显示的梯段数不等于台阶级数。');
   for(const s of warnings){
    const msg=[s.evidence.dualStairs?'地政总署及 OSM 指向楼梯':s.evidence.possibleStairs?'邻近楼梯待核':'',s.evidence.heightAlert?'模型高差异常':'',s.crossing?'过路点':'',s.evidence.kindConflict.length?'OSM 附近路类不同':'',({lift:'升降机',stairs:'楼梯',bridge:'天桥'})[s.kind],edgeLocation(s)].filter(Boolean).join(' · ');
    const item=add(body,'button','第 '+(s.i+1)+' 段　'+msg+'　'+(s.parent||s.id).split('/').at(-1));
    item.onclick=()=>{$('checks').close();jump(s.start+s.span*.5,s.i)};
   }
  }
  h('校园施工 · 未定位到本线');['lingnan1','lingnan2','area39'].forEach(notice);
  h('筛选边界');line('默认排除受限、推定、层级未知、门位估算及若干平台冲突。仅比对有依据的边会再要求地政总署编号或唯一近距候选、同向同类 OSM 精确线或校方同向楼层记录。避开楼梯同时排除地政总署或 OSM 附近疑似梯段，仍不能保证无障碍。');
 };
})(window);
