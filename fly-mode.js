// 穿梭模式：在立體地圖的實景模型中自由飛行（透視鏡頭），或沿校園地標自動巡航。
// 只改變鏡頭，不改變任何建築、地形或路線資料。
(function(){
  const map=document.getElementById('map');
  if(!map||typeof facadeLayer==='undefined')return;
  const copy=[
    ['穿梭','穿梭','Fly'],['穿梭飛行','穿梭飞行','Fly through'],['自動巡航','自动巡航','Auto tour'],['停止巡航','停止巡航','Stop tour'],
    ['回到起點','回到起点','Reset view'],['飛行速度','飞行速度','Flight speed'],
    ['全螢幕','全屏','Full screen'],['退出穿梭','退出穿梭','Exit'],['上升','上升','Up'],['下降','下降','Down'],
    ['拖動看四周 · W/S 或 ↑/↓ 前後 · A/D 或 ←/→ 左右 · E/Q 升降 · Shift 加速 · Esc 退出',
     '拖动看四周 · W/S 或 ↑/↓ 前后 · A/D 或 ←/→ 左右 · E/Q 升降 · Shift 加速 · Esc 退出',
     'Drag to look · W/S or ↑/↓ move · A/D or ←/→ strafe · E/Q up/down · Shift faster · Esc exit'],
    ['拖動看四周 · 用下方按鈕前進、後退和升降','拖动看四周 · 用下方按钮前进、后退和升降','Drag to look · use the buttons to move'],
    ['未圓湖水位估算為 6.86 mPD，水紋及倒影為示意。','未圆湖水位估算为 6.86 mPD，水纹及倒影为示意。','Estimated lake level 6.86 mPD. Ripples and reflections are illustrative.'],
    ['正在載入附近地形與飛行高度…','正在载入附近地形与飞行高度…','Loading nearby terrain and flight clearance…'],
    ['選「現況」和「地形與樓宇」開始穿梭。','选“现况”和“地形与楼宇”开始穿梭。','To fly, choose the present day and Terrain and buildings.']
  ];
  for(const [zh,hans,en] of copy){atlasTranslations['zh-Hans'][zh]??=hans;atlasTranslations.en[zh]??=en;}
  const tr=v=>typeof t==='function'?t(v):v;
  const coarse=matchMedia('(pointer:coarse)').matches;

  const style=document.createElement('style');
  style.textContent=`.fly-enter{font:600 13px var(--sans);border:1px solid #5d7b62;background:#214839;color:#fff;border-radius:6px;padding:5px 10px;cursor:pointer;margin-top:4px;width:100%}
  .fly-enter:hover{background:#2d5c49}
  .map.flying #scene,.map.flying .tools,.map.flying .facade-panel,.map.flying .map-key,.map.flying #facade-key,.map.flying .map-top,.map.flying .map-credit{visibility:hidden}
  .fly-hud{position:absolute;inset:0;z-index:4;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
  .fly-hud:active{cursor:grabbing}
  .fly-hud .hint{position:absolute;left:12px;top:12px;max-width:min(560px,70%);font:12px var(--sans);color:#fff;background:#0f1d1799;padding:5px 9px;border-radius:6px;backdrop-filter:blur(4px)}
  .fly-hud .bar{position:absolute;right:12px;bottom:12px;display:flex;gap:6px}
  .fly-hud button{font:600 13px var(--sans);border:0;border-radius:6px;padding:7px 11px;background:#fcfaf3e6;color:#1d3a2e;cursor:pointer}
  .fly-hud .flight-tools{position:absolute;right:12px;top:12px;display:flex;gap:5px;align-items:center}
  .fly-hud .bearing{background:#16352ddd;color:white;min-width:64px;text-align:center;border-radius:6px;font:600 12px/32px var(--sans);font-variant-numeric:tabular-nums}
  .fly-hud .hint{max-width:min(550px,calc(100% - 280px))}
  .fly-hud .flight-tools button{min-height:32px}
  .fly-hud button:disabled,.fly-hud:not([data-ready]) .flight-tools{display:none}
  @media(max-width:650px){.fly-hud .hint{max-width:calc(100% - 24px);font-size:11px}.fly-hud .flight-tools{top:73px}}
  .fly-hud button.on{background:#214839;color:#fff}
  .fly-hud .pad{position:absolute;left:12px;bottom:12px;display:grid;grid-template-columns:repeat(3,44px);grid-template-rows:repeat(2,44px);gap:5px}
  .fly-hud .pad button{padding:0;font-size:18px}
  .fly-hud .alt{position:absolute;left:182px;bottom:12px;display:grid;gap:5px}
  .fly-hud .alt button{width:52px;height:44px;padding:0}
  .map.flying:fullscreen{width:100vw;height:100vh;max-height:none;border-radius:0}
  @media (max-width:560px){.fly-hud .bar{flex-direction:column;align-items:flex-end}.fly-hud .alt{left:auto;right:12px;bottom:140px}}`;
  document.head.append(style);

  const enter=document.createElement('button');enter.type='button';enter.className='fly-enter';enter.dataset.source='穿梭飛行';
  enter.textContent='✈ '+tr('穿梭飛行');
  (document.getElementById('facade-panel')||map).append(enter);
  const hud=document.createElement('div');hud.className='fly-hud';hud.tabIndex=-1;hud.hidden=true;
  hud.innerHTML=`<div class="hint"></div>
    <div class="flight-tools"><span class="bearing"></span><button data-act="pace"></button><button data-act="reset"></button></div>
    <div class="pad"><span></span><button data-move="mf" aria-label="↑">▲</button><span></span><button data-move="ml" aria-label="←">◀</button><button data-move="mb" aria-label="↓">▼</button><button data-move="mr" aria-label="→">▶</button></div>
    <div class="alt"><button data-move="mu"></button><button data-move="md"></button></div>
    <div class="bar"><button data-act="tour"></button><button data-act="full"></button><button data-act="exit"></button></div>`;
  map.append(hud);
  const hint=hud.querySelector('.hint'),bearing=hud.querySelector('.bearing'),pace=hud.querySelector('[data-act=pace]');
  const rates=[.5,1,2];let rate=1;
  function syncRate(){
    const text=rates[rate]+'×';
    pace.textContent=text;pace.title=tr('飛行速度');pace.setAttribute('aria-label',pace.title+' '+text);
  }
  function localize(){
    enter.textContent='✈ '+tr('穿梭飛行');
    hint.textContent=tr(coarse?'拖動看四周 · 用下方按鈕前進、後退和升降':'拖動看四周 · W/S 或 ↑/↓ 前後 · A/D 或 ←/→ 左右 · E/Q 升降 · Shift 加速 · Esc 退出');
    if(!tour&&(requested===1||requested===2)){
      const note=document.createElement('small');
      note.id='lake-note';note.textContent=tr('未圓湖水位估算為 6.86 mPD，水紋及倒影為示意。');
      hint.append(note);
    }
    syncRate();hud.querySelector('[data-act=reset]').textContent=tr('回到起點');
    hud.querySelector('[data-move=mu]').textContent=tr('上升');hud.querySelector('[data-move=md]').textContent=tr('下降');
    hud.querySelector('[data-act=tour]').textContent=tr(tour?'停止巡航':'自動巡航');
    hud.querySelector('[data-act=tour]').classList.toggle('on',!!tour);
    hud.querySelector('[data-act=full]').textContent=tr('全螢幕');hud.querySelector('[data-act=exit]').textContent='✕ '+tr('退出穿梭');
  }
  new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});

  // 模型坐標（mPD）下的地面高度。
  function groundAt(x,y){
    // Beyond the campus mesh, use regional relief instead of extrapolating
    // the last row of campus heights across the hillside or Tolo Harbour.
    const visible=facadeLayer.nature?.surfaceAt(x,y);
    if(atlasGround.loaded&&(visible==null||visible<=-49))return atlasGround.height(x,y);
    return ground(x,y)/verticalExaggeration+facadeLayer.groundDelta(x,y);
  }
  // 建築頂部（mPD），用於巡航避讓。
  const roofs=[];
  for(const b of buildings)for(const s of b.figureShapes||[])roofs.push([s.center[0],s.center[1],(s.z+s.h)/verticalExaggeration,Math.max(...s.ring.map(p=>Math.hypot(p[0]-s.center[0],p[1]-s.center[1])))]);
  // 模型頂面（地面或屋頂）高程；有樹木遮罩時用模型實際幾何，否則退回 DTM。
  const topAt=(x,y,r=0)=>{const v=facadeLayer.nature?.surfaceAt(x,y,r);return Math.max(groundAt(x,y),v??-1e9)};
  function clearance(x,y,r=30){
    if(facadeLayer.nature?.surfaceAt(x,y)!=null)return topAt(x,y,20);
    let top=groundAt(x,y);
    for(let a=0;a<6;a++){const xx=x+Math.cos(a)*r,yy=y+Math.sin(a)*r;top=Math.max(top,groundAt(xx,yy))}
    for(const [cx,cy,z,rad] of roofs)if(Math.hypot(cx-x,cy-y)<rad+r)top=Math.max(top,z);
    return top;
  }

  const cam={pos:[0,0,0],yaw:0,pitch:-.25,fov:1.1};
  let pinned=false,session=0,active=false,requested=6,started=false,tour=null,last=0,raf=0;
  const keys=new Set(),held=new Set(),vel=[0,0,0];

  // ---- 自動巡航路線：沿地標的平滑閉合曲線 ----------------------------------------------
  const stops=['XMTRN','C2','XLAKE','H25','H3','H23A','XUCWT','H9','XNAWT','H30','H15','C39A'];
  function buildTour(){
    const pts=stops.map(code=>buildings.find(b=>b.code===code&&b.point)?.point).filter(Boolean);
    if(pts.length<4)return null;
    const cr=(p0,p1,p2,p3,t)=>{const t2=t*t,t3=t2*t;return p1.map((_,i)=>.5*(2*p1[i]+(-p0[i]+p2[i])*t+(2*p0[i]-5*p1[i]+4*p2[i]-p3[i])*t2+(-p0[i]+3*p1[i]-3*p2[i]+p3[i])*t3))};
    const samples=[];
    for(let i=0;i<pts.length;i++){
      const p0=pts[(i-1+pts.length)%pts.length],p1=pts[i],p2=pts[(i+1)%pts.length],p3=pts[(i+2)%pts.length];
      const n=Math.max(4,Math.ceil(Math.hypot(p2[0]-p1[0],p2[1]-p1[1])/6));
      for(let k=0;k<n;k++)samples.push(cr(p0,p1,p2,p3,k/n));
    }
    // 每 6 m 一點；高度 = 周邊地面與屋頂之上 22–30 m，再平滑。
    let z=samples.map(([x,y])=>clearance(x,y,26)+24);
    for(let pass=0;pass<4;pass++)z=z.map((_,i)=>{let s=0,m=0;for(let k=-6;k<=6;k++){s+=z[(i+k+z.length)%z.length];m++}return Math.max(s/m,z[i]-2)});
    const path=samples.map(([x,y],i)=>[x,y,z[i]]);
    const len=[0];for(let i=1;i<=path.length;i++){const a=path[i-1],b=path[i%path.length];len.push(len[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]))}
    return {path,len,total:len.at(-1),s:0};
  }
  function tourPoint(tr,s){
    s=((s%tr.total)+tr.total)%tr.total;
    let lo=0,hi=tr.len.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(tr.len[m]<=s)lo=m;else hi=m}
    const a=tr.path[lo],b=tr.path[(lo+1)%tr.path.length],f=(s-tr.len[lo])/((tr.len[lo+1]-tr.len[lo])||1);
    return a.map((v,i)=>v+(b[i]-v)*f);
  }

  // ---- 進出 ------------------------------------------------------------------------------
  function startCamera(){
    const fx=-Math.sin(view.angle),fy=-Math.cos(view.angle);
    // 從目前畫面中心的後上方開始，望向畫面中心。
    const px=view.x,py=view.y,back=380;
    const x=px-fx*back,y=py-fy*back,z=Math.max(groundAt(x,y),groundAt(px,py))+150;
    cam.pos=[x,y,z];cam.yaw=Math.atan2(py-y,px-x);cam.pitch=-Math.atan2(z-groundAt(px,py),back)*.85;
  }
  function waitReady(id){
    return new Promise(resolve=>{
      if(facadeLayer.flightReady())return resolve(true);
      hint.textContent=tr('正在載入附近地形與飛行高度…');
      const timer=setInterval(()=>{
        if(!active||id!==session||facadeLayer.error){clearInterval(timer);resolve(false)}
        else if(facadeLayer.flightReady()){clearInterval(timer);resolve(true)}
      },60);
    });
  }
  function position(which){
    const pose=facadeLayer.blender?.region?.cameras?.[which];
    pinned=!!pose;vel.fill(0);tour=null;
    if(!pinned){cam.fov=1.1;startCamera();return}
    const [x,y,z]=pose.target.map((n,i)=>n-pose.eye[i]);
    cam.pos=pose.eye.slice();cam.fov=pose.fovRad;cam.yaw=Math.atan2(y,x);cam.pitch=Math.atan2(z,Math.hypot(x,y));
  }
  async function open(which){
    requested=Number.isInteger(which)?which:6;
    if(active){
      facadeLayer.requestFlight(requested);
      if(started){position(requested);localize()}
      hud.focus({preventScroll:true});return;
    }
    const id=++session;
    window.rehearsal?.stop();
    if(typeof resetRoutePlayback==='function')resetRoutePlayback();
    if(typeof setFacade==='function'&&!facadeWanted)setFacade(true);
    if(typeof facadeAllowed==='function'&&!facadeAllowed()){alert(tr('選「現況」和「地形與樓宇」開始穿梭。'));return}
    active=true;map.classList.add('flying');hud.hidden=false;localize();hud.focus({preventScroll:true});
    facadeLayer.requestFlight(requested);
    const ready=await waitReady(id);
    if(!active||id!==session)return;
    if(!ready||!facadeLayer.nature){close();return}
    localize();position(requested);facadeLayer.setFly(cam);
    started=true;hud.dataset.ready='true';
    hud.focus({preventScroll:true});last=performance.now();raf=requestAnimationFrame(step);
  }
  function close(){
    drag=null;session++;active=false;started=false;delete hud.dataset.ready;
    facadeLayer.requestFlight(null);tour=null;cancelAnimationFrame(raf);keys.clear();held.clear();vel.fill(0);
    map.classList.remove('flying');hud.hidden=true;facadeLayer.setFly(null);
    if(document.fullscreenElement===map)document.exitFullscreen?.();
    if(typeof redraw==='function')redraw();
  }
  // Both entry points use present-day flight cameras and their collision map.
  enter.addEventListener('click',()=>window.atlasTools?atlasTools.visit(6):open());

  // ---- 每幀 ------------------------------------------------------------------------------
  function step(now){
    if(!active)return;
    const dt=Math.min(.05,(now-last)/1000);last=now;
    if(tour){
      pinned=false;tour.s+=dt*rates[rate]*(keys.has('shift')?40:20);
      const p=tourPoint(tour,tour.s),ahead=tourPoint(tour,tour.s+55);
      p[2]=Math.max(p[2],topAt(p[0],p[1],2)+3);cam.pos=p;
      const yaw=Math.atan2(ahead[1]-p[1],ahead[0]-p[0]),pitch=Math.atan2(ahead[2]-p[2]-14,Math.hypot(ahead[0]-p[0],ahead[1]-p[1]));
      let d=yaw-cam.yaw;d=Math.atan2(Math.sin(d),Math.cos(d));
      cam.yaw+=d*Math.min(1,dt*2.2);cam.pitch+=(pitch-cam.pitch)*Math.min(1,dt*2);
    }else{
      const fast=(keys.has('shift')?3:1)*rates[rate],speed=(32+Math.max(0,cam.pos[2]-groundAt(cam.pos[0],cam.pos[1]))*.25)*fast;
      const on=k=>keys.has(k),h=k=>held.has(k)?1:0;
      const f=(on('w')||on('arrowup')?1:0)-(on('s')||on('arrowdown')?1:0)+h('mf')-h('mb');
      const r=(on('d')||on('arrowright')?1:0)-(on('a')||on('arrowleft')?1:0)+h('mr')-h('ml');
      const u=(on('e')||on(' ')?1:0)-(on('q')||on('c')?1:0)+h('mu')-h('md');
      const cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw),cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
      const want=[(cy*cp*f-sy*r)*speed,(sy*cp*f+cy*r)*speed,(sp*f+u)*speed];
      for(let i=0;i<3;i++)vel[i]+=(want[i]-vel[i])*Math.min(1,dt*5);
      // 不穿牆：新位置若低於該處屋頂／地面，緩坡就抬高鏡頭，遇牆則沿牆滑開或停下。
      const p=cam.pos,q=p.map((v,i)=>v+vel[i]*dt);
      q[0]=Math.min(2300,Math.max(-300,q[0]));q[1]=Math.min(2500,Math.max(-300,q[1]));q[2]=Math.min(1400,q[2]);
      const pad=2.5,fits=(x,y,z)=>topAt(x,y,1.5)+pad<=z+Math.max(1.2,32*dt);
      // Test the swept path in short steps, including accelerated flight on
      // slower devices. A single endpoint check can step through a thin wall.
      const n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/2);
      for(let i=1;i<n;i++){
        const t=i/n;
        if(!fits(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t)){
          for(let j=0;j<3;j++)q[j]=p[j]+(q[j]-p[j])*t;
          break;
        }
      }
      let [x,y]=[q[0],q[1]];
      if(!fits(x,y,q[2])){
        if(fits(q[0],p[1],q[2])){y=p[1];vel[1]=0}
        else if(fits(p[0],q[1],q[2])){x=p[0];vel[0]=0}
        else{x=p[0];y=p[1];vel[0]=vel[1]=0}
      }
      if(f||r||u||Math.hypot(...vel)>.05)pinned=false;
      if(!pinned)cam.pos=[x,y,Math.max(topAt(x,y,1.5)+pad,q[2])];
    }
    const deg=(Math.round(cam.yaw*180/Math.PI+90)%360+360)%360;
    const heading=['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]+' '+deg+'°';
    if(bearing.textContent!==heading)bearing.textContent=heading;
    facadeLayer.paintNow();
    raf=requestAnimationFrame(step);
  }

  // ---- 輸入 ------------------------------------------------------------------------------
  let drag=null;
  hud.addEventListener('pointerdown',e=>{
    if(!started||e.target.closest('button'))return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};hud.setPointerCapture(e.pointerId);
  });
  hud.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const k=coarse?.006:.0042;
    cam.yaw+=(e.clientX-drag.x)*k;cam.pitch=Math.max(-1.45,Math.min(1.2,cam.pitch-(e.clientY-drag.y)*k));
    drag.x=e.clientX;drag.y=e.clientY;
    if(tour){tour=null;localize()}
  });
  const endDrag=e=>{if(drag&&e.pointerId===drag.id)drag=null};
  hud.addEventListener('pointerup',endDrag);hud.addEventListener('pointercancel',endDrag);
  hud.addEventListener('wheel',e=>{
    e.preventDefault();if(!started||tour)return;
    const d=-Math.max(-200,Math.min(200,e.deltaY))*.6,cp=Math.cos(cam.pitch);
    vel[0]+=Math.cos(cam.yaw)*cp*d;vel[1]+=Math.sin(cam.yaw)*cp*d;vel[2]+=Math.sin(cam.pitch)*d;
  },{passive:false});
  for(const b of hud.querySelectorAll('[data-move]')){
    const k=b.dataset.move;
    b.addEventListener('pointerdown',e=>{e.preventDefault();if(!started)return;held.add(k);if(tour){tour=null;localize()}});
    for(const ev of ['pointerup','pointerleave','pointercancel'])b.addEventListener(ev,()=>held.delete(k));
  }
  pace.onclick=()=>{rate=(rate+1)%rates.length;syncRate()};
  hud.querySelector('[data-act=reset]').onclick=()=>{
    if(!started)return;
    keys.clear();held.clear();position(requested);localize();hud.focus({preventScroll:true});
  };
  hud.querySelector('[data-act=tour]').addEventListener('click',()=>{
    if(!started)return;
    if(tour)tour=null;
    else{
      tour=buildTour();
      if(tour){
        // 從曲線上離鏡頭最近的點開始。
        let best=0,bd=Infinity;tour.path.forEach((p,i)=>{const d=Math.hypot(p[0]-cam.pos[0],p[1]-cam.pos[1]);if(d<bd){bd=d;best=i}});tour.s=tour.len[best];
      }
    }
    localize();
  });
  hud.querySelector('[data-act=full]').addEventListener('click',()=>{
    if(document.fullscreenElement)document.exitFullscreen();else map.requestFullscreen?.().catch(()=>{});
  });
  hud.querySelector('[data-act=exit]').addEventListener('click',close);
  addEventListener('keydown',e=>{
    if(!active||e.target.closest?.('input,select,textarea'))return;
    const k=e.key.toLowerCase();
    if(k==='escape'){close();return}
    if(!started)return;
    if(['w','a','s','d','e','q','c',' ','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(k)){
      e.preventDefault();keys.add(k);if(tour&&k!=='shift'){tour=null;localize()}
    }
  });
  addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  addEventListener('blur',()=>keys.clear());
  // 進入／離開全螢幕時畫面尺寸改變，主地圖的 resize 會更新圖層大小。
  document.addEventListener('fullscreenchange',()=>dispatchEvent(new Event('resize')));
  window.campusFly={open,close,cam,get active(){return active},get ready(){return started},tour(){hud.querySelector('[data-act=tour]').click()}};
})();
