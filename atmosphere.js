// Seasons and time of day for the 3D campus map (history and walk modes).
// Visual only: recolours vegetation and slopes, tints the sky and light, and adds soft lamp glows at night.
// Building positions, heights, terrain levels and route data are never changed.
// Colours are illustrative, loosely based on Hong Kong's subtropical seasons (e.g. bauhinia in late winter to
// spring, flame trees in early summer, cooler dry-season slopes in winter). They are not observations of
// individual trees, whose positions on this map are also illustrative.
(function(){
  const scene=document.getElementById('scene'),map=document.getElementById('map');
  if(!scene||!map||typeof trees==='undefined'||typeof mesh==='undefined')return;
  const storeKey='cuhk-atlas-atmosphere';
  const copy=[
    ['季節','季节','Season'],['時間','时间','Time'],['跟隨現在','跟随现在','Now'],
    ['春','春','Spring'],['夏','夏','Summer'],['秋','秋','Autumn'],['冬','冬','Winter'],
    ['清晨','清晨','Dawn'],['白天','白天','Day'],['黃昏','黄昏','Dusk'],['夜晚','夜晚','Night'],
    ['季節與時間只改變光線與植物顏色，作示意之用；樹木位置亦屬示意。','季节与时间只改变光线与植物颜色，作示意之用；树木位置亦属示意。',
      'Season and time change only light and plant colours, for illustration. Tree positions are illustrative too.']
  ];
  for(const [zh,hans,en] of copy){atlasTranslations['zh-Hans'][zh]??=hans;atlasTranslations.en[zh]??=en;}
  const tr=value=>typeof t==='function'?t(value):value;

  // Hong Kong time, so "Now" means the same thing for every visitor.
  function hongKongNow(){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',month:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'})
      .formatToParts(new Date()).map(p=>[p.type,+p.value]));
    const month=parts.month,hour=parts.hour+parts.minute/60;
    const season=month>=3&&month<=5?'spring':month>=6&&month<=8?'summer':month>=9&&month<=11?'autumn':'winter';
    // Approximate Hong Kong sunrise/sunset: about 06:40/17:45 in December, 05:40/19:10 in June.
    const summerness=(1-Math.cos((month-0.5)/12*2*Math.PI))/2;
    const sunrise=6.7-summerness, sunset=17.75+summerness*1.4;
    const time=hour<sunrise-.6||hour>=sunset+.7?'night':hour<sunrise+1?'dawn':hour>=sunset-.8?'dusk':'day';
    const start=Date.UTC(new Date().getUTCFullYear(),0,0),day=Math.floor((Date.now()+8*3600e3-start)/864e5);
    return {season,time,hour,day};
  }

  let saved={};
  try{saved=JSON.parse(localStorage.getItem(storeKey))||{};}catch{}
  // Summer by day is the map's original look, so it stays the default.
  const choice={season:['now','spring','summer','autumn','winter'].includes(saved.season)?saved.season:'summer',
    time:['now','dawn','day','dusk','night'].includes(saved.time)?saved.time:'day'};
  const resolved=()=>{const now=hongKongNow();return {season:choice.season==='now'?now.season:choice.season,time:choice.time==='now'?now.time:choice.time,
    hour:choice.time==='now'?now.hour:null,day:choice.season==='now'?now.day:null};};

  // --- Vegetation and slopes -------------------------------------------------------------
  const hslPattern=/^hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)$/;
  const slopeShift={spring:[10,16,4],summer:[0,0,0],autumn:[-32,12,2],winter:[-42,-6,3]};
  function shiftColour(colour,[dh,ds,dl]){
    const m=hslPattern.exec(colour);
    if(!m||!(dh||ds||dl))return colour;
    const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
    return `hsl(${+m[1]+dh} ${clamp(+m[2]+ds,0,100)}% ${clamp(+m[3]+dl,0,100)}%)`;
  }
  const treePalettes={
    spring:[[.44,'#7da462'],[.86,'#93b672'],[.94,'#d99aaf'],[1,'#e8c3cf']],
    summer:null,
    autumn:[[.4,'#7a8c52'],[.65,'#b0a24f'],[.85,'#cf9142'],[1,'#b9603c']],
    winter:[[.45,'#66745a'],[.75,'#8c8a68'],[1,'#a08b70']]
  };
  for(const tile of [...mesh,...overviewMesh]){tile.fill0??=tile.fill;tile.bright0??=tile.bright;}
  trees.forEach((tree,i)=>{tree.shade0??=tree.shade;tree.pick??=((Math.imul(i+1,2654435761)>>>0)%10000)/10000;});
  let appliedSeason=null;
  function applySeason(season){
    if(season===appliedSeason)return;
    appliedSeason=season;
    const shift=slopeShift[season];
    for(const tile of [...mesh,...overviewMesh]){tile.fill=shiftColour(tile.fill0,shift);tile.bright=shiftColour(tile.bright0,shift);}
    const palette=treePalettes[season];
    for(const tree of trees)tree.shade=palette?palette.find(([upTo])=>tree.pick<=upTo)[1]:tree.shade0;
  }

  // --- Light -----------------------------------------------------------------------------
  const light={
    dawn:{tint:'#f1c9b4',alpha:.34,sky:'radial-gradient(ellipse at 50% 0%,#fbe3cf,#e3d9e6 55%,#d9e2e4 95%)',glow:.15},
    day:{tint:null,alpha:0,sky:'',glow:0},
    dusk:{tint:'#e9a77e',alpha:.42,sky:'radial-gradient(ellipse at 50% 0%,#f6c690,#dfa6a0 45%,#8f8aa8 95%)',glow:.35},
    night:{tint:'#3d4c7c',alpha:.8,sky:'radial-gradient(ellipse at 50% 20%,#2f3d63,#18213a 85%)',glow:1}
  };
  const glow=document.createElement('canvas');
  glow.width=glow.height=64;
  {const g=glow.getContext('2d'),grad=g.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'rgba(255,214,150,.95)');grad.addColorStop(.35,'rgba(255,190,110,.35)');grad.addColorStop(1,'rgba(255,170,90,0)');
    g.fillStyle=grad;g.fillRect(0,0,64,64);}
  let lamps=null;
  function lampPoints(){
    if(lamps)return lamps;
    lamps=[];
    if(typeof roads!=='undefined')for(const road of roads)for(let i=0;i<road.length;i+=11)lamps.push(road[i]);
    return lamps;
  }
  // Called by draw() after buildings and before lift markers, route lines and labels, which stay readable.
  function shade(ctx,w,h,project,scale){
    const {time}=resolved(),l=light[time];
    // 實景立面打開時，2D 畫布在模型處是透明的；改用 #facade-tint 以 multiply 混合覆蓋 WebGL 模型。
    const facadeOn=map.dataset.facade==='on',tintEl=document.getElementById('facade-tint');
    // 立體模型已有真實日照（WebGL 天空與陽光）時，不再疊加整片色調。
    const glLit=typeof facadeLayer!=='undefined'&&facadeLayer.nature;
    if(tintEl){tintEl.style.background=l.tint||'transparent';tintEl.style.opacity=facadeOn&&l.tint&&!glLit?l.alpha:0;}
    if(!l.tint)return;
    ctx.save();
    if(!facadeOn){ctx.globalCompositeOperation='multiply';ctx.globalAlpha=l.alpha;ctx.fillStyle=l.tint;ctx.fillRect(0,0,w,h);}
    if(l.glow){
      ctx.globalCompositeOperation='lighter';
      const r=Math.max(3,Math.min(14,scale*7));
      ctx.globalAlpha=.4*l.glow;
      for(const p of lampPoints()){
        const [x,y]=project(p);
        if(x<-r||y<-r||x>w+r||y>h+r)continue;
        ctx.drawImage(glow,x-r,y-r,r*2,r*2);
      }
      // A warm glow at occupied buildings suggests lit rooms without drawing windows.
      if(typeof buildings!=='undefined'&&typeof visible==='function'){
        ctx.globalAlpha=.3*l.glow;
        for(const b of buildings){
          if(!b.point||!b.figureShapes?.length||!visible(b)||typeof state==='function'&&!['visible','registry'].includes(state(b,typeof mode!=='undefined'&&mode==='route'?latest:active)))continue;
          const s=b.figureShapes[0],[x,y]=project([...s.center,s.z+s.h*.55]);
          const rr=Math.max(5,Math.min(34,scale*Math.sqrt(s.h)*6));
          if(x<-rr||y<-rr||x>w+rr||y>h+rr)continue;
          ctx.drawImage(glow,x-rr,y-rr,rr*2,rr*2);
        }
      }
    }
    ctx.restore();
  }

  // --- Controls --------------------------------------------------------------------------
  const style=document.createElement('style');
  style.textContent=`.atmosphere{position:absolute;right:12px;top:120px;display:grid;gap:2px;justify-items:end;z-index:3;
    background:#fcfaf3e6;border:1px solid #bac2b3;border-radius:6px;padding:4px 6px;font:13px var(--sans)}
    .atmosphere label{display:flex;gap:4px;align-items:center;color:var(--mute)}
    .atmosphere select{font:inherit;color:var(--ink);background:transparent;border:0;padding:2px 0}
    .map:has(#photo-scene:not([hidden])) .atmosphere{display:none}
    .map.atmosphere-dark .map-top,.map.atmosphere-dark .map-top *{color:#eef1f6}
    .map.atmosphere-dark .map-key{background:#fcfaf3d9;border-radius:6px}
    @media (max-width:560px){.atmosphere{right:8px;padding:3px 4px;font-size:12px}}`;
  document.head.append(style);
  const panel=document.createElement('div');panel.className='atmosphere';
  const selects={};
  for(const [key,label,options] of [['season','季節',[['now','跟隨現在'],['spring','春'],['summer','夏'],['autumn','秋'],['winter','冬']]],
    ['time','時間',[['now','跟隨現在'],['dawn','清晨'],['day','白天'],['dusk','黃昏'],['night','夜晚']]]]){
    const wrap=document.createElement('label'),caption=document.createElement('span'),select=document.createElement('select');
    caption.dataset.source=label;
    for(const [value,text] of options){const o=new Option(text,value);o.dataset.source=text;select.add(o);}
    select.value=choice[key];
    select.addEventListener('change',()=>{choice[key]=select.value;try{localStorage.setItem(storeKey,JSON.stringify(choice));}catch{}update();});
    wrap.append(caption,select);panel.append(wrap);selects[key]=select;
  }
  map.append(panel);
  // Sit just under the view buttons so the legend and source credits at the bottom stay visible.
  const tools=map.querySelector('.tools');
  const place=()=>{if(tools)panel.style.top=(tools.offsetTop+tools.offsetHeight+6)+'px';};
  addEventListener('resize',place);place();
  function localize(){
    for(const node of panel.querySelectorAll('[data-source]'))node.textContent=tr(node.dataset.source);
    panel.title=tr('季節與時間只改變光線與植物顏色，作示意之用；樹木位置亦屬示意。');
  }
  function update(){
    const {season,time}=resolved();
    applySeason(season);
    if(typeof facadeLayer!=='undefined')facadeLayer.setEnvironment(resolved());
    map.style.background=light[time].sky;
    map.classList.toggle('atmosphere-dark',time==='night');
    if(typeof redraw==='function')redraw();
  }
  new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  // In "Now" mode, follow the clock (checked every five minutes).
  setInterval(()=>{if(choice.season==='now'||choice.time==='now')update();},300000);
  localize();update();
  window.campusAtmosphere={shade,choice,resolved,set(next){Object.assign(choice,next);for(const k in selects)selects[k].value=choice[k];update();}};
})();
