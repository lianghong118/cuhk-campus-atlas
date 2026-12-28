'use strict';
(async function(){
 const $=id=>document.getElementById(id), V=$('viewport'), q=new URLSearchParams(location.search);
 const g=atlasMeta.graph, tiles=atlasMeta.aerial?.cover&&Array.isArray(atlasMeta.aerial.tiles)?atlasMeta.aerial:{tiles:[],cover:{width:0,height:0,x0:0,y0:0}}, places=new Map(g.places.map(p=>[p.id,p]));
 const types={walk:'步行',stairs:'楼梯',lift:'升降机',bridge:'天桥'};
 const layers={map:'二维地图',white:'Blender 白模',aerial:'航拍实景'};
 const direction={in:'只进',out:'只出',both:'双向'};
 const name=s=>(s.evidence.dualStairs?'疑似楼梯 · 双源提示':s.evidence.possibleStairs?'邻近楼梯待核':types[s.kind]||s.kind)+(s.synthetic?' · 局部':'');
 const brief=s=>[name(s),edgeLocation(s)].filter(Boolean).join(' · ');
 const compact=s=>(s.parent||s.id).split('/').at(-1);
 const fmt=(n,d=1)=>Number(n).toFixed(d), text=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=String(v)};
 const pct=(a,b)=>Math.round(100*a/b)+'%';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const presets={mall:['MALL-S','MALL-N'],eng:['H32','H25'],library:['XMTRN','H3']};
 const controls=['prev','next','play','reset','progress','save','info','speed'];
 const cssActive=(el,active)=>el.setAttribute('aria-pressed',String(active));
 // Read the shared map assets.
 async function read(key){
   await new Promise((resolve,reject)=>{
     const el=document.createElement('script');
     el.onload=()=>{el.remove();resolve()};el.onerror=()=>{el.remove();reject(Error('缺少 '+key))};
     el.src='data/'+key+'.js';document.head.append(el);
   });
   const {gzip,images}=atlasBuffers[key];delete atlasBuffers[key];
   const data=Uint8Array.fromBase64?Uint8Array.fromBase64(gzip):Uint8Array.from(atob(gzip),v=>v.charCodeAt(0));
   const bin=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   return {bin,images};
 }
 let grid=null;try{const d=await read('cover');if(d.bin.byteLength===tiles.cover.width*tiles.cover.height*4)grid=new Float32Array(d.bin)}catch{}
 const engine=routeEngine(g,tiles,grid);
 const overlay=new AtlasOverlay($('overlay'),g);
 let gap=null,gapMap;
 function drawGap(){
   if(!gap)return;
   const w=V.clientWidth,h=V.clientHeight;if(w<160||h<160)return;
   const ps=gap.coords,points=ps.map(p=>({p}));
   const cam=frameCamera({points},points[0],w,h,{fit:true,zoom:1},'map');
   if(!gapMap)gapMap=new AtlasOverlay($('gapMap'),g);
   gapMap.setSize(w,h,Math.min(devicePixelRatio||1,1.6));
   gapMap.draw({points},points[0],cam,w,h,true,{gap:ps.slice(1,-1)});
 }
 const scene=typeof CampusScene==='function'?new CampusScene($('mesh'),tiles.tiles,queue,read):{warm(){},draw(){return {actual:'map',warning:'三维渲染不可用，已切换二维'}}};
 let requested=q.get('view') in layers?q.get('view'):q.get('layer')==='3d'?'white':'map';
 if(!Object.keys(layers).includes(requested))requested='aerial';
 $('lite').checked=q.has('lite')||!!navigator.connection?.saveData||navigator.deviceMemory<=2;
 let r=null,c=null,m=0,forced=null,frame=null,raf=0,playing=false,lastTime=0,lastPaint=0,index=-1;
 let awaitingSince=0;
 const state={angle:-.22,pitch:.88,fit:true,zoom:1,auto:false,manual:false};
 function initialCamera(){
   if(!r||state.manual)return;
   // Long routes start in a bounded 3D neighborhood. The entire line remains
   // available in every view with the explicit fit button.
   state.fit=requested==='map'||r.total<360;
   state.auto=false;
 }
 
 for(const target of ['from','to']){
   for(const [kind,label] of [['waypoint','示范路点'],['building','校园地点'],['door','分层门口'],['bridge','天桥两端'],['link','连接点'],['reader','活动参照点'],['path','步道路点']]){
    const group=document.createElement('optgroup');group.label=label;
    for(const p of g.places.filter(p=>p.kind===kind)){
      const code=p.kind==='waypoint'?'':p.code+' · ';
      const note=p.estimated?'（门位待核）':!p.connected?'（缺接驳）':p.direction==='in'?'（只进）':p.direction==='out'?'（只出）':'';
      group.append(new Option(code+p.name+note,p.id));
    }
    $(target).append(group);
   }
   $(target).onchange=()=>solve($('from').value,$('to').value);
 }
 function stop(){playing=false;text('play',r&&m>=r.total?'▶ 重播':'▶ 漫游');lastTime=0}
 function setMode(key){$('nearby').hidden=true;requested=key;if(r){const u=new URL(location.href);u.searchParams.set('view',key);if(location.protocol!=='file:')history.replaceState(null,'',u)}initialCamera();for(const id of Object.keys(layers))cssActive($(id),id===key);queue()}
 function queue(){if(!raf)raf=requestAnimationFrame(draw)}
 function setM(v,i=null){
   if(!r)return;
   $('nearby').hidden=true;m=clamp(v,0,r.total);stop();forced=i;queue();
 }
 const reader=window.mountReader?.({seek:setM,stop,params:q})||{change(){},pulse(){},snapshot(){return null}};
 function solve(from,to){
   stop();$('nearby').hidden=true;$('from').value=from;$('to').value=to;
   m=0;forced=null;index=-1;c=null;frame=null;awaitingSince=0;
   Object.assign(state,{angle:-.22,pitch:.88,fit:true,zoom:1,auto:false,manual:false});
   for(const [key,[a,b]] of Object.entries(presets))cssActive($(key),a===from&&b===to);
   $('steps').replaceChildren();$('strip').replaceChildren();
   const a=places.get(from),b=places.get(to);
   const result=window.solveEvidence(from,to,$('mode').value);
   const shared=DAPOShared.resolve({from,to,mode:$('mode').value});
   const local=result.route;
   const agrees=(!local&&!shared.route)||(local&&shared.route&&local.routeId===shared.route.routeId&&
    local.steps.length===shared.route.steps.length&&local.steps.every((s,i)=>{const t=shared.route.steps[i];return s.id===t.stepId&&(s.parent||s.id)===t.edgeId&&s.from===t.from.nodeId&&s.to===t.to.nodeId&&s.floor[0]===t.from.floor&&s.floor[1]===t.to.floor&&s.deck[0]===t.from.deck&&s.deck[1]===t.to.deck&&s.samples.length===t.points.length&&s.samples.every(([x,y,z],j)=>{const p=t.points[j].whiteXYZ;return p[0]===x&&p[1]===y&&Math.abs(p[2]-z/g.verticalExaggeration)<1e-7})}));
   if(!agrees){result.route=null;result.reason='unknown'}
   r=engine.prepare(result.route);reader.change(r);initialCamera();
   checkEvidence(a,b,r,result.reason,setM,stop);
   for(const id of ['step','route','m','actual'])delete V.dataset[id];
   $('status').classList.remove('fallback');
   document.querySelector('.metrics').hidden=!r;
   document.querySelector('.stepsTitle').hidden=!r;
   if(a&&b){
    const params=new URLSearchParams({from,to,mode:$('mode').value,view:requested});
    if(to==='C11'&&q.get('service')==='ccl-pickup')params.set('service','ccl-pickup');
    const canonical=DAPOShared.query({from,to,mode:$('mode').value},requested);
    const qs=new URLSearchParams(canonical||params);if(!canonical&&a&&b){const v=DAPOShared.version;for(const key of ['revision','schemaVersion','graphRevision'])qs.set(key,v[key]);qs.set('gap','1')}qs.set('back',window.storyBack);
    if(to==='C11'&&q.get('service')==='ccl-pickup')qs.set('service','ccl-pickup');
    if(location.protocol!=='file:')history.replaceState(null,'','?'+qs);
   }
   for(const id of controls)$(id).disabled=!r;
   gap=null;$('gapMap').hidden=true;
   const gapReasons=$('gapReasons');gapReasons.hidden=true;gapReasons.replaceChildren();
   document.querySelector('.maptools').hidden=!r;
   for(const key of Object.keys(layers))$(key).disabled=!r;
   $('notice').hidden=!!r;
   if(!r){
     for(const id of ['routeId','instruction','location','metres','telemetry','listTitle','rate','length','lifts','scale'])text(id,'');
     $('progress').value=0;$('mesh').hidden=true;$('overlay').hidden=true;text('badge','暂无路线');text('statusLine','请更改选点');text('rule','不会用直线补齐断路。');
     text('caution','请按现场标识通行。');V.removeAttribute('data-actual');
     $('progress').style.setProperty('--value','0%');$('progress').removeAttribute('aria-valuetext');
     text('credit','© 香港政府地政总署 · Open3Dhk · CSDI Portal · © OpenStreetMap contributors');
     if(a?.connected&&b?.connected&&result.reason!=='unknown'){
      const cuts=evidencePolicy.removed[from+'~'+to]||[],markers=[];
      const labels={proposal:'推定接驳',level:'层级待核','platform-jump':'平台高差异常','transfer-unknown':'庞万伦与龚约翰之间的跨楼接驳待核','fixed-jump':'参考高差异常','estimated-door':'估算门位','door-z-conflict':'门口标高冲突'};
      for(const [id,reason] of cuts){
       if(reason==='estimated-door')continue;
       const edge=g.edges.find(e=>e.id.endsWith('/'+id));if(!edge||!edge.block||!edge.samples?.length)continue;
       const [x,y]=edge.samples[0];markers.push([x,y,0]);
       const item=document.createElement('p');item.textContent=markers.length+'　'+id+'　'+labels[reason];gapReasons.append(item);
      }
      if(markers.length){gapReasons.hidden=false;const t=document.createElement('b');t.textContent='旧线需复核的位置 · 不等同现场封闭';gapReasons.prepend(t)}
      gap={coords:[[a.x,a.y,0],...markers,[b.x,b.y,0]]};
      $('gapMap').hidden=false;drawGap();
      text('statusLine',markers.length?'仅示意两端和待核点 · 无路线':'仅示意两个图上位置 · 无路线');
     }
     return;
   }
   $('overlay').hidden=false;
   text('length',fmt(r.length)+' m');text('lifts',r.steps.filter(s=>s.kind==='lift').length);
   text('rate',pct(r.eligibleM,r.total));text('routeId',r.routeId);text('listTitle','逐段路线 · '+r.steps.length);
   text('rule','航拍候选 '+fmt(r.eligibleM)+' / '+fmt(r.total)+' m（含高差） · 暂无地面全景');
   const risk=riskInfo();
   text('caution',risk.length?'通行待核。可能有门禁或访客限制，详见路线资料。':'接驳点仅供预演，门禁、升降机运行及通行待核。');
   for(const s of r.steps){
     const el=document.createElement('button');el.className='step'+(s.aerial.eligible?' available':'');
     el.dataset.id=s.id;el.title=s.id+' · '+(s.aerial.reason||'航拍候选');
     el.innerHTML='<span class="seq"></span><div><b></b><small></small></div><span class="dist"></span>';
     el.children[0].textContent=String(s.i+1).padStart(2,'0');
     el.querySelector('b').textContent=brief(s);
     el.dataset.access='unknown';el.querySelector('small').textContent='通行待核 · '+compact(s)+' · '+(s.evidence.heightAlert?'高差异常':s.evidence.kindConflict.length?'路类待核':s.evidence.label)+' · '+(s.aerial.eligible?'航拍候选':'白模');
     el.children[2].textContent=fmt(s.span)+' m';
     el.onclick=()=>{setM(s.start+s.span*.5,s.i)};
     $('steps').append(el);
     const segment=document.createElement('i');segment.style.left=100*s.start/r.total+'%';segment.style.width=100*s.span/r.total+'%';
     if(s.aerial.eligible)segment.className='available';$('strip').append(segment);
   }
   queue();
 }
 function refs(){
   const codes=new Set([places.get(r.from).code,places.get(r.to).code,...r.steps.map(s=>s.code).filter(Boolean)]);
   return [...codes].flatMap(k=>(g.accessReferences.buildings[k]||[]).map(t=>({...t,code:k})));
 }
 function riskInfo(){return refs().filter(t=>/访客|通行权|宿舍|只限|许可|门禁|登记|持证|住客|证件|授权|限制|宿生|学生证|刷卡|借书证|校友证/.test(t.sc))}
 function heartbeat(){return Number($('speed').value)>=50?1.2:.45}
 function draw(now){
   raf=0;if(!r){drawGap();return}
   const lite=$('lite').checked;
   if(playing){
     if(now-lastPaint<(lite?75:40)){queue();return}
     const dt=lastTime?Math.min(heartbeat(),(now-lastTime)/1000):0;
     lastTime=now;forced=null;
     let next=Math.min(r.total,m+dt*Number($('speed').value));
     if(requested==='aerial'&&!lite){
       // Even at high demo speeds, give each change of material an actual frame.
       const i=engine.at(r,m).s.i;
       for(let j=i+1;j<r.steps.length&&r.steps[j].start<=next;j++){
        if(r.steps[j].aerial.eligible!==r.steps[i].aerial.eligible){
          next=Math.min(next,r.steps[j].start+Math.min(.1,r.steps[j].span/2));break;
        }
       }
       if(awaitingSince&&now-awaitingSince<5000)next=m;
     }
     m=next;
     if(m>=r.total)stop();else queue();
   }
   const dt=clamp((now-lastPaint)/1000,.001,.2);lastPaint=now;
   c=engine.cursor(r,m,forced);
   const s=c.s,flat=lite||requested==='map',photo=requested==='aerial';
   if(state.auto&&!state.fit&&c.bearing!=null&&!flat){
     const diff=c.bearing*Math.PI/180-state.angle;
     const delta=Math.atan2(Math.sin(diff),Math.cos(diff));
     state.angle+=delta*(1-Math.exp(-dt*4.2));if(Math.abs(delta)>.015)queue();else state.angle+=Math.atan2(Math.sin(c.bearing*Math.PI/180-state.angle),Math.cos(c.bearing*Math.PI/180-state.angle));
   }
   const w=V.clientWidth,h=V.clientHeight,ratio=Math.min(devicePixelRatio||1,lite?1:1.75);
   if(!w||!h)return;
   const cam=frameCamera(r,c,w,h,state,flat?'map':'scene');
   const ok=s.aerial.eligible&&c.geo.hEllipsoid!=null&&Math.abs(c.geo.hEllipsoid-c.p[2])<=5;
   frame=flat?{actual:'map'}:scene.draw(cam,c.p,w,h,Math.min(ratio,(r.total>=360 && playing) ? .9 : 1.35),photo&&ok,r.total>=360);
   if(photo&&!lite&&grid&&r.total>=360&&r.eligibleM>0)scene.warm(r,c);
   if(photo&&ok&&frame.warning?.includes('载入中'))awaitingSince=awaitingSince||now;else awaitingSince=0;
   const isMap=frame.actual==='map';
   $('mesh').hidden=isMap;
   let proj=isMap&&!flat?frameCamera(r,c,w,h,state,'map'):cam;
   overlay.setSize(w,h,ratio);overlay.draw(r,c,proj,w,h,isMap,frame);
   if(frame.actual==='aerial'&&!overlay.drawnIds.includes(s.id)){
    frame=scene.draw(cam,c.p,w,h,Math.min(ratio,1.35),false,r.total>=360);
    frame.warning='当前路段航拍覆盖不完整';$('mesh').hidden=frame.actual==='map';
    proj=frame.actual==='map'?frameCamera(r,c,w,h,state,'map'):cam;
    overlay.setSize(w,h,ratio);overlay.draw(r,c,proj,w,h,frame.actual==='map',frame);
   }
   V.dataset.actual=frame.actual;V.dataset.step=s.id;V.dataset.route=r.routeId;V.dataset.m=m;
   const fallback=frame.actual!==requested;
   $('status').classList.toggle('fallback',fallback);
   text('badge',photo&&frame.actual!=='aerial'?'暂无实景 · '+layers[frame.actual]:layers[frame.actual]);
   const why=lite?'省资源模式，仅绘制二维':photo&&!ok?s.aerial.reason||'当前位置遮挡':'';
   const caption={map:'橙色为后续图线 · 点击路线定位',white:'无纹理模型 · 路线透视叠加',aerial:'仅画已载入的航拍候选段 · 无街景'};
   text('statusLine',[why,frame.warning,frame.partial].filter(Boolean).join(' · ')||caption[frame.actual]);
   text('credit','© 香港政府地政总署 · Open3Dhk · CSDI Portal · © OpenStreetMap contributors');
   $('arrow').style.transform='rotate('+(-Math.atan2(proj.s,proj.c*proj.t))+'rad)';
   const size=[1,2,5,10,20,50,100,200,500,1000].filter(v=>v*proj.scale<=90).at(-1)||1;
   text('scale',size+' m');$('scale').style.width=size*proj.scale+'px';
   $('progress').value=10000*m/r.total;
   $('progress').style.setProperty('--value',pct(m,r.total));$('progress').setAttribute('aria-valuetext',fmt(m)+' 米');
   cssActive($('fit'),state.fit);cssActive($('follow'),!state.fit);
   $('prev').disabled=s.i===0;$('next').disabled=s.i===r.steps.length-1;
   text('instruction',(m>=r.total?'图线终点 · ':'')+brief(s));
   text('location','通行待核 · 第 '+(s.i+1)+' / '+r.steps.length+' 段 · '+pct(c.fraction,1));
   text('metres',fmt(m)+' / '+fmt(r.total)+' m');
   text('telemetry','模型高 '+fmt(c.p[2])+' m · '+(s.kind==='lift'?(s.deltaZ_m>=0?'上升':'下降'):c.bearing==null?'原地':Math.round(c.bearing)%360+'°'));
   reader.pulse(r.routeId,m,s.i,frame.actual,requested);
   if(s.i!==index){
    const list=$('steps');list.children[index]?.classList.remove('active');index=s.i;
    const active=list.children[index];active.classList.add('active');
    const box=list.getBoundingClientRect(),b=active.getBoundingClientRect();
    if(b.bottom>box.bottom||b.top<box.top)list.scrollTop+=b.top-box.top-list.clientHeight*.32;
   }
 }
 for(const id of Object.keys(layers))$(id).onclick=()=>{if(id!=='map')$('lite').checked=false;setMode(id)};
 for(const [key,pair] of Object.entries(presets))$(key).onclick=()=>solve(...pair);
 $('swap').onclick=()=>solve($('to').value,$('from').value);
 $('play').onclick=()=>{
  if(playing){stop();queue();return}
  if(m>=r.total)m=0;
  playing=true;lastTime=0;text('play','Ⅱ 暂停');queue();
 };
 $('progress').oninput=e=>setM(Number(e.target.value)*r.total/10000);
 $('reset').onclick=()=>setM(0);
 function changeStep(delta){const s=r?.steps[c?.s.i+delta];if(s)setM(s.start,s.i)}
 $('prev').onclick=()=>changeStep(-1);$('next').onclick=()=>changeStep(1);
 $('lite').onchange=()=>{if($('lite').checked)setMode('map');queue()};
 $('north').onclick=()=>{state.angle=0;state.auto=false;queue()};
 $('fit').onclick=()=>{state.manual=true;state.fit=true;state.zoom=1;state.auto=false;state.angle=-.22;queue()};
 $('follow').onclick=()=>{state.manual=true;state.fit=false;state.zoom=1;state.auto=true;queue()};
 const zoom=val=>{state.zoom=clamp(state.zoom*val,.55,3.2);queue()};
 $('zoomIn').onclick=()=>zoom(1.3);$('zoomOut').onclick=()=>zoom(1/1.3);
 const canvas=$('overlay');let ptr;
 canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?.92:1.09)};
 canvas.onpointerdown=e=>{$('nearby').hidden=true;canvas.setPointerCapture(e.pointerId);ptr={x:e.clientX,y:e.clientY,angle:state.angle,pitch:state.pitch}};
 canvas.onpointermove=e=>{
   if(!ptr||frame?.actual==='map')return;
   const x=e.clientX-ptr.x,y=e.clientY-ptr.y;
   if(Math.hypot(x,y)>4){state.auto=false;state.angle=ptr.angle-x/175;state.pitch=clamp(ptr.pitch+y/250,.5,1.45);queue()}
 };
 canvas.onpointercancel=()=>ptr=null;
 canvas.onpointerup=e=>{
  if(ptr&&Math.hypot(e.clientX-ptr.x,e.clientY-ptr.y)<5){
    const box=canvas.getBoundingClientRect(),hit=overlay.pick(e.clientX-box.left,e.clientY-box.top);
    if(hit){
     setM(hit.m,hit.i);
     if(hit.near.length>1){
      const menu=$('nearby');menu.replaceChildren();menu.hidden=false;
      const close=document.createElement('button');close.textContent='邻近图段 ×';close.onclick=()=>menu.hidden=true;menu.append(close);
      for(const choice of hit.near){
       const b=document.createElement('button');b.textContent=(choice.i+1)+' · '+brief(r.steps[choice.i]);b.dataset.index=choice.i;
       b.setAttribute('aria-pressed',String(choice.i===hit.i));b.onclick=()=>setM(choice.m,choice.i);menu.append(b);
      }
     }
    }
  }ptr=null;
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 new ResizeObserver(queue).observe(V);
 window.routeSnapshot=()=>r&&c&&({...engine.packet(r,c,requested,frame.actual),service:r.to==='C11'?evidencePolicy.service:null,drawnStepIds:overlay.drawnIds,focusTiles:frame.focus||[],visibleTiles:frame.tiles||[],warning:$('statusLine').textContent,accessReferences:refs()});
 $('info').onclick=()=>{
   if(!c)return;stop();
   const d=$('detailBody'),s=c.s;
   d.replaceChildren();function add(t,v){const n=document.createElement(t);n.textContent=v;d.append(n)}
   add('code',r.routeId);add('p',r.orderedEdgeIds.length+' 条有向边，含 '+r.steps.filter(e=>e.synthetic).length+' 段沿原边裁切的局部线。橙线为后续图线，绿色只表示浏览进度，紫色虚线为升降机。');
   add('h3','当前路段 · 通行待核 · '+brief(s));add('code',s.id);add('p',s.from+' → '+s.to);
   add('p',s.evidence.label+' · '+(s.evidence.official||'门、楼层与通行待核')+(s.evidence.landsID?' · 地政总署 '+s.evidence.landsID:''));
   if(s.evidence.stairRefs.length)add('p','附近地政总署楼梯线 '+s.evidence.stairRefs.map(v=>v.join(' ')).join('、')+'。需核有无平行通道。');
   if(s.evidence.osmNearby.length||s.evidence.kindConflict.length)add('p','OSM 平面候选 '+s.evidence.osmNearby.join('、')+' · 附近不同路类 '+s.evidence.kindConflict.map(x=>x[0]+' '+types[x[1]]).join('、')+'。不据此认定同路。');
   if(s.evidence.heightAlert)add('p','模型高差异常，需实测坡度及台阶。');
   if(s.unresolvedLanding)add('p','道路与李兆基楼门口参考高程不符，不能视作已到该层。');
   if(s.synthetic)add('p','原边 '+s.parent+' · 裁切比例 '+s.range.map(t=>t.toFixed(5)).join(' → '));
   const a=g.nodes[s.fromIndex],b=g.nodes[s.toIndex];
   for(const [tag,n] of [['起',a],['终',b]])if(n)add('p',[tag,n.code||'路点',n.floor||'楼层未知',n.deck||'',n.ports.map(p=>direction[p.direction]||'方向待核').join('、'),n.sourceMpd==null?'无参考 mPD':n.sourceMpd+' mPD（资料参考）'].filter(Boolean).join(' · '));
   add('p','Atlas 东 '+fmt(c.p[0],2)+' / 南 '+fmt(c.p[1],2)+' m，白模路线高 '+fmt(c.p[2],2)+' m。经纬度约 '+fmt(c.geo.lon,6)+' / '+fmt(c.geo.lat,6)+'，航拍最高面椭球高 '+(c.geo.hEllipsoid==null?'缺失':fmt(c.geo.hEllipsoid,2)+' m')+'。高程基准未统一。');
   add('p',s.aerial.reason||'通过航拍候选筛查。'+(frame.focus?' 当前瓦片 '+frame.focus.join('、'):''));
   add('h3','现场权限待核');
   for(const id of [r.from,r.to]){
     const p=places.get(id);add('p',p.name+' · '+({ 'network-snap':'路网投影','graph-node':'路网节点','bridge-end':'桥头','model-door':'模型门口','mapped-approach':'接驳点'}[p.anchor]||p.anchor)+(p.direction?' · '+direction[p.direction]:'')+(p.knownPin?' · 与原图标相距 '+fmt(Math.hypot(p.x-p.pin[0],p.y-p.pin[1]))+' m':''));
   }
   add('p','门禁、访客许可、开放时间、升降机运行及无障碍通行尚未核实。下列为既有资料摘记。');
   for(const t of refs())add('p',[t.code,t.floor,t.sc,g.accessReferences.sources[t.source]?.title].filter(Boolean).join(' · '));
   add('h3','路线顺序');add('code',r.orderedStepIds.map(id=>id.replace('21B/proposed/','')).join(' → '));
   add('p','数据来自 CUHK Campus Atlas 21B、香港特别行政区政府地政总署 3D Visualisation Map 及 OpenStreetMap 贡献者（ODbL）。来自 Open3Dhk 及 Common Spatial Data Infrastructure (CSDI) Portal，按各平台条款提供。原数据及副本知识产权归香港特区政府及有关机构所有。');const attribution=document.createElement('p');attribution.innerHTML='<a href="https://3d.map.gov.hk/mapviewer/app/download-api/" target="_blank" rel="noopener noreferrer">Open3Dhk</a> · <a href="https://portal.csdi.gov.hk/csdi-webpage/doc/TNC" target="_blank" rel="noopener noreferrer">CSDI Portal 条款</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap 版权</a>';d.append(attribution);
   $('details').showModal();$('details').scrollTop=0;
 };
 $('close').onclick=()=>$('details').close();
 $('save').onclick=()=>{
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...window.routeSnapshot(),reading:reader.snapshot()},null,2)],{type:'application/json'}));
    a.download=r.routeId+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 };
 setMode($('lite').checked?'map':requested);
 $('example').onchange=()=>{if($('example').value)solve(...$('example').value.split('~'))};
 $('mode').onchange=()=>solve($('from').value,$('to').value);
 if(q.has('mode'))$('mode').value=q.get('mode');
 const service=q.get('service');
 const valid=!service||service==='ccl-pickup'&&q.get('to')==='C11';
 const supplied=q.has('from')||q.has('to')||q.has('service');
 solve(...(supplied?[valid?q.get('from'):'',valid?q.get('to'):'']:presets.library));
})().catch(e=>{document.getElementById('badge').textContent='地图加载失败';document.getElementById('statusLine').textContent=e.message;console.error(e)});
