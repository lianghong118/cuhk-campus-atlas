'use strict';
const $=id=>document.getElementById(id);
const canvas=$('map'),ctx=canvas.getContext('2d');
const {width:W,height:H,stride,tileSize}=ATLAS;
const tileSet=new Set(ATLAS.tiles.map(([x,y])=>x+'-'+y));
const places=new Map(ATLAS.places.map(p=>[p.key,p]));
const areas=new Map(ATLAS.districts.map(d=>[d.id,d]));
const cache=new Map(), thumbs=new Map();
const view={mode:'color',factor:1,cx:W/2,cy:H/2,district:'',place:'',q:''};
let detailCode='H3';
let width=1,height=1,ratio=1,raf=0,hitLabels=[],pins=new Map(),gesture=null;
const descriptions={landmark:'依 OSM 幾何及校方照片補繪。',model:'地政總署紋理模型，已對應館冊。',volume:'按占地、高度和基底標高建模。立面及屋頂待核。',point:'Atlas 地點標記。',complex:'由同一建築群的實景模型一併呈現。',colocated:'此占地已有地政模型，模型與設施名稱的對應待核。'};
const modes={color:'實景紋理',bare:'隱藏樹木',relief:'地形白模'};
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·・（）()’'-]/g,'');
function title(p){return p.name;}
function size(){return Math.min((width-14)/W,(height-16)/H)*view.factor;}
function xy(p){const s=size();return [(p[0]-view.cx)*s+width/2,(p[1]-view.cy)*s+height/2];}
function world(x,y){const s=size();return [(x-width/2)/s+view.cx,(y-height/2)/s+view.cy];}
function constrain(){const s=size();view.cx=Math.max(-width*.12/s,Math.min(W+width*.12/s,view.cx));view.cy=Math.max(-height*.12/s,Math.min(H+height*.12/s,view.cy));}
function schedule(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;draw();});}
function loadImage(store,key,url){
  if(store.has(key)){const item=store.get(key);item.touch=performance.now();return item;}
  const img=new Image(),item={img,loaded:false,error:false,touch:performance.now()};store.set(key,item);
  img.onload=()=>{item.loaded=true;schedule();};img.onerror=()=>{item.error=true;schedule();};img.src=url;
  return item;
}
function zoom(f,x=width/2,y=height/2){
  const pt=world(x,y);view.factor=Math.max(.82,Math.min(26,view.factor*f));
  const after=world(x,y);view.cx+=pt[0]-after[0];view.cy+=pt[1]-after[1];constrain();schedule();
}
function fit(b,pad=1.16){
  const [a,b0,c,d]=b;view.cx=(a+c)/2;view.cy=(b0+d)/2;
  view.factor=1;const base=size();view.factor=Math.min(18,Math.max(1,Math.min((width-28)/(Math.max(1,c-a)*pad),(height-25)/(Math.max(1,d-b0)*pad))/base));
  constrain();schedule();
}
function home(){view.cx=W/2;view.cy=H/2;view.factor=1;view.district='';view.place='';view.q='';$('search').value='';refreshIndex();schedule();}
function addLabel(point,label,key,selected=false,order=0){
  const [x,y]=xy(point);if(x<7||y<7||x>width-7||y>height-6)return;
  const fs=selected?13:width<550?10:12;ctx.font=(selected?'650 ':'550 ')+fs+'px system-ui,sans-serif';
  const w=ctx.measureText(label).width+12,h=fs+10;
  const candidates=[[12,-h-10],[-w-12,-h-8],[12,7],[-w-12,8]];
  let left,top,found=false;
  for(let j=0;j<candidates.length;j++){
    const [dx,dy]=candidates[(j+order)%4];left=Math.max(3,Math.min(width-w-3,x+dx));top=Math.max(3,Math.min(height-h-3,y+dy));
    if(!hitLabels.some(k=>left<k.x+k.w+4&&left+w+4>k.x&&top<k.y+k.h+2&&top+h+2>k.y)){found=true;break;}
  }
  if(!found&&!selected)return;
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(Math.max(left,Math.min(left+w,x)),Math.max(top,Math.min(top+h,y)));ctx.strokeStyle='#5a6d59';ctx.lineWidth=1;ctx.stroke();
  ctx.beginPath();ctx.arc(x,y,selected?3:2,0,2*Math.PI);ctx.fillStyle=selected?'#254e3d':'#4a6651';ctx.fill();
  ctx.beginPath();ctx.roundRect(left,top,w,h,4);ctx.fillStyle=selected?'#2c503f':'#fffff2ef';ctx.fill();ctx.strokeStyle=selected?'#2c503f':'#a9b6a3';ctx.stroke();
  ctx.fillStyle=selected?'white':'#314b39';ctx.textBaseline='middle';ctx.fillText(label,left+6,top+h/2);
  hitLabels.push({x:left,y:top,w,h,key});
}
function seams(){
  const s=size();ctx.save();ctx.strokeStyle='#945733bb';ctx.lineWidth=1;ctx.setLineDash([6,4]);
  const tl=xy([0,0]),br=xy([W,H]);ctx.beginPath();ctx.rect(tl[0],tl[1],W*s,H*s);ctx.clip();ctx.beginPath();
  for(let i=1;i<ATLAS.cols;i++){const p=xy([i*stride+256,0]);ctx.moveTo(p[0],tl[1]);ctx.lineTo(p[0],br[1]);}
  for(let i=1;i<ATLAS.rows;i++){const p=xy([0,i*stride+256]);ctx.moveTo(tl[0],p[1]);ctx.lineTo(br[0],p[1]);}
  ctx.stroke();
  if(s*stride>85){
    ctx.font='11px ui-monospace,monospace';ctx.fillStyle='#804e32';
    for(const [x,y] of ATLAS.tiles){const p=xy([x*stride+(x?263:12),y*stride+(y?275:16)]);ctx.fillText('C'+(x+1)+' · R'+(y+1),...p);}
  }ctx.restore();
}
const reliefBase=createAtlasFoundation('../blender/foundation.gz?v=9a5b7f1c',schedule);
let coverage=null;
fetch('framing.json?v=1213-ground').then(r=>r.json()).then(({spans,camera,resolution})=>{
  if(resolution[0]!==W||resolution[1]!==H||spans.length!==H)throw Error('Tile coverage');
  const path=new Path2D();
  spans.forEach((row,y)=>{
    for(let i=0;i<row.length;i+=2)path.rect(row[i],y,row[i+1]-row[i],1);
  });
  coverage={path,camera};schedule();
}).catch(e=>console.warn('Tile outline unavailable',e));
function drawSurroundings(s,dx,dy){
  if(!coverage||!reliefBase.loaded||view.mode==='relief')return false;
  // Invert the fixed export camera along its screen X axis. The Y offset
  // already includes the export frame's origin. Preserve all source pixels.
  const {rows,offset,pixelsPerMetre}=coverage.camera;
  const distance=(view.cx-offset[0])/pixelsPerMetre;
  reliefBase.relief(ctx,{width,height,pivot:rows[0].map(v=>v*distance),
    angle:Math.atan2(-rows[0][1],rows[0][0]),tilt:Math.asin(rows[2][2]),
    scale:s*pixelsPerMetre,centerY:dy+offset[1]*s},1);
  const mask=new Path2D();
  mask.addPath(coverage.path,new DOMMatrix([s,0,0,s,dx,dy]));
  ctx.clip(mask);
  return true;
}
function draw(){
  ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
  ctx.fillStyle=ATLAS.bg;ctx.fillRect(0,0,width,height);
  const s=size(),[dx,dy]=xy([0,0]),mode=view.mode;let failures=0,loading=0;
  ctx.save();
  if(drawSurroundings(s,dx,dy))canvas.dataset.foundation='blender';
  else delete canvas.dataset.foundation;
  const thumb=loadImage(thumbs,mode,'overview-'+mode+'.jpg');
  if(thumb.loaded)ctx.drawImage(thumb.img,dx,dy,W*s,H*s);
  if(thumb.error)failures++;
  const needTiles=s*ratio>.235||view.factor>1.5||thumb.error;
  const visible=new Set();
  if(needTiles){
    const [a,b]=world(0,0),[c,d]=world(width,height);
    for(let y=Math.max(0,Math.floor((b-tileSize)/stride)+1);y<=Math.min(ATLAS.rows-1,Math.floor(d/stride));y++){
      for(let x=Math.max(0,Math.floor((a-tileSize)/stride)+1);x<=Math.min(ATLAS.cols-1,Math.floor(c/stride));x++){
        const id=x+'-'+y;if(!tileSet.has(id))continue;
        const key=id+'-'+mode;visible.add(key);const image=loadImage(cache,key,'tiles/'+key+'.png');
        if(image.loaded){const p=xy([x*stride,y*stride]);ctx.drawImage(image.img,p[0],p[1],tileSize*s,tileSize*s);}
        else if(image.error)failures++;else loading++;
      }
    }
  }
  ctx.restore();
  if(cache.size>65){
    const spare=[...cache].filter(([k,v])=>!visible.has(k)&&v.loaded).sort((a,b)=>a[1].touch-b[1].touch);
    while(cache.size>50&&spare.length)cache.delete(spare.shift()[0]);
  }
  if($('seams').checked)seams();
  hitLabels=[];
  if($('labels').checked){
    if(view.place){const p=places.get(view.place);addLabel(p.pixel,p.code+' '+p.name,p.key,true);}
    if(view.factor<2.5){
      const codes=width<540?['1','2','5','3','13']:['1','2','3','4','5','7','13'];
      for(const [i,k] of codes.entries()){const d=areas.get(k);if(d)addLabel(d.pixel,d.name,'@'+k,false,i%4);}
    }else if(!view.place||view.factor>=5){
      const ps=ATLAS.places.filter(p=>p.key!==view.place&&p.status==='visible'&&(!view.district||p.area===view.district));
      for(const [i,p] of ps.entries()){
        if(hitLabels.length>=(width<540?4:9))break;
        addLabel(p.pixel,p.name,p.key,false,i%4);
      }
    }
  }
  const metres=[5,10,20,50,100,200,500].reduce((best,n)=>Math.abs(n*4*s-64)<Math.abs(best*4*s-64)?n:best,5);
  $('scale-line').style.width=Math.round(metres*4*s)+'px';$('scale-text').textContent=metres+' m';
  $('percent').value=Math.round(view.factor*100)+'%';
  $('map-status').textContent=failures?'部分圖檔未能載入':!thumb.loaded?'載入底圖…':loading?'載入精細圖幅…':'';
}
function row(name,sub,last,fn,active=false){
  const b=document.createElement('button');b.className='row'+(active?' current':'');
  if(sub){const c=document.createElement('span');c.className='subcode';c.textContent=sub;b.append(c);}
  const label=document.createElement('span');label.className='rname';label.textContent=name;b.append(label);
  const end=document.createElement('span');end.className=last?'num':'chev';end.textContent=last||'›';b.append(end);
  b.onclick=fn;return b;
}
function refreshIndex(){
  const p=places.get(view.place),d=areas.get(view.district);$('selection').hidden=!p;
  if(p){
    $('sel-code').textContent=p.code+'  /  '+(areas.get(p.area)?.name||'校園');
    $('sel-name').textContent=title(p);$('sel-en').textContent=p.en||'';
    $('sel-info').textContent=(p.status==='construction'?'館冊記為興建中。':p.status==='registry'?'館冊列有此設施。':'')+(p.note||descriptions[p.type]||'');
    if(Number.isFinite(p.baseMpd)){
      $('sel-info').textContent+=' 模型最低標高 '+p.baseMpd.toFixed(2)+' mPD。'+(p.contactSegments?'依原始牆腳銜接坡面。':'地面接點待核。');
      if(p.checkedPlatform)$('sel-info').textContent+=' 模型基底另經 CSDI 占地與標高核對，附近坡面為重建。';
      if(p.contactReview||p.multiLevel)$('sel-info').textContent+=' 局部多層或高差接點待核。';
    }
    if(p.note)$('sel-info').textContent=p.note;
    if(p.key==='H3A')$('sel-info').textContent+=' 已按校方照片補繪拆網後白牆及橫窗，逐面窗位為示意。';
    if(p.key==='N12')$('sel-info').textContent='依 CSDI 占地、123.3 mPD 基底及 24.6 米高度建立體量。立面依校方落成照及 OSM 七層記錄示意。';
    $('ref-link').href='review.html?place='+encodeURIComponent(p.key);
    $('compare').hidden=!['model','complex','landmark','volume','connection'].includes(p.type)&&p.key!=='N12';
    $('compare').textContent=p.code==='H3'?'查看 H3 獨立模型 ↗':'單看建築模型 ↗';
  }
  $('orbit-link').href='orbit.html'+(p?'?place='+encodeURIComponent(p.key):'');
  const list=$('results');list.replaceChildren();$('back').hidden=!d&&!view.q&&!p;
  if(!d&&!view.q&&!p){
    $('index-count').textContent=ATLAS.places.length+' 個地點';$('section-name').textContent='書院與分區';
    for(const a of ATLAS.districts)list.append(row(a.name,'',String(a.count),()=>district(a.id)));
  }else{
    let found=ATLAS.places.filter(v=>view.q||!d||v.area===d.id);
    if(view.q){const q=norm(view.q);found=found.filter(r=>[r.code,r.name,r.en,...r.search].some(t=>norm(t).includes(q)));
      found.sort((a,b)=>Number(norm(b.code)===q)-Number(norm(a.code)===q));}
    $('index-count').textContent=found.length+' 個地點';$('section-name').textContent=view.q?'搜尋結果':d?.name||'校園地點';
    for(const item of found)list.append(row(title(item),item.code,'',()=>focusPlace(item.key),item.key===view.place));
    if(!found.length){const e=document.createElement('p');e.className='empty';e.textContent='找不到相符地點，可改用樓宇編號或英文名稱。';list.append(e);}
  }
  if(view.place)list.querySelector('.current')?.scrollIntoView({block:'nearest'});
  else list.scrollTop=0;
}
function district(id){
  view.district=id;view.place='';view.q='';$('search').value='';
  const ps=ATLAS.places.filter(p=>p.area===id).map(p=>p.pixel),xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
  fit([Math.min(...xs)-170,Math.min(...ys)-120,Math.max(...xs)+170,Math.max(...ys)+120]);refreshIndex();
}
function focusPlace(code){
  const p=places.get(code);if(!p)return;
  view.place=code;if(!view.q)view.district=p.area;
  const [x,y]=p.pixel,halfWidth=width<540?265:430;fit([x-halfWidth,y-205,x+halfWidth,y+205],1.05);
  refreshIndex();
}
$('search').oninput=e=>{view.q=e.target.value.trim();view.place='';view.district='';refreshIndex();schedule();};
$('search').onkeydown=e=>{if(e.key==='Enter'&&view.q)$('results').querySelector('button')?.click();if(e.key==='Escape')home();};
$('back').onclick=home;$('home').onclick=home;$('in').onclick=()=>zoom(1.45);$('out').onclick=()=>zoom(1/1.45);
$('labels').onchange=$('seams').onchange=schedule;
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
  view.mode=b.dataset.mode;
  for(const v of document.querySelectorAll('[data-mode]'))v.setAttribute('aria-pressed',String(v===b));
  $('caption').textContent=view.mode==='relief'?'白模保留建築幾何。地面等高線相隔 5 米。':view.mode==='bare'?'樹木已隱藏，建築紋理、位置與地形保留。':'點選地名可定位，拖動地圖可平移。';schedule();
};
$('expand').onclick=()=>{const wide=document.body.classList.toggle('wide');$('expand').setAttribute('aria-pressed',String(wide));$('expand').setAttribute('aria-label',wide?'還原地圖工作區':'放大地圖工作區');};
$('source-open').onclick=()=>$('sources').showModal();$('compare').onclick=()=>{
  const p=places.get(view.place);detailCode=p.type==='complex'?'H3':p.key;
  $('dialog-code').textContent=places.get(detailCode).code;$('dialog-building').textContent=places.get(detailCode).name;
  $('h3img').alt=places.get(detailCode).name+'等距模型';$('h3img').src='detail/'+detailCode+'-color.png';$('h3mode').textContent='切換幾何白模';$('h3dialog').showModal();
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
for(const dlg of document.querySelectorAll('dialog'))dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close();});
$('h3mode').onclick=()=>{const toBare=$('h3img').getAttribute('src').includes('color');$('h3img').src='detail/'+detailCode+'-'+(toBare?'relief':'color')+'.png';$('h3mode').textContent=toBare?'切換實景紋理':'切換幾何白模';};
$('model-count').textContent=ATLAS.models;
$('coverage').textContent='圖中共 '+ATLAS.models+' 個實景紋理模型。索引有 '+ATLAS.places.length+' 個可定位設施，分布於 '+ATLAS.districts.length+' 個書院及分區。同一建築群可容納多個設施。';
$('ground-note').textContent='逐段核對 '+ATLAS.groundQA.samples+' 個牆腳與渲染坡面的接點，'+ATLAS.groundQA.over50cm+' 處相差超過 0.5 米。局部坡面相對原網格最多下調 '+ATLAS.maxCut+' 米、上調 '+ATLAS.maxFill+' 米，這是地形重建差值。H32、H34、C38、C39B 的低層基座另外比對了 CSDI 占地與基底標高。';
$('tree-note').textContent='依 OSM 林地、單樹和未圓湖原型，按固定種子配置 '+ATLAS.trees.shown+' 株樹木。樹高及冠幅為示意，樓前部分樹木縮小或隱藏。';
$('tile-note').textContent='整圖 '+W+' × '+H+' px。每張圖幅 1024 × 1024 px，重疊 512 px。三種底圖均逐像素核對重疊區及校園全圖，原尺寸已檢查樹木與建築的遮擋。';
function localEvent(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
function touchSummary(){
  const pts=[...pins.values()];if(pts.length===1)return {x:pts[0][0],y:pts[0][1],dist:0};
  const [[a,b],[c,d]]=pts;return {x:(a+c)/2,y:(b+d)/2,dist:Math.hypot(a-c,b-d)};
}
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.max(-.42,Math.min(.42,e.deltaY*.003))),...localEvent(e));},{passive:false});
canvas.onpointerdown=e=>{canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);pins.set(e.pointerId,localEvent(e));const t=touchSummary();gesture={...t,moved:pins.size>1,travel:0};};
canvas.onpointermove=e=>{
  if(!pins.has(e.pointerId))return;pins.set(e.pointerId,localEvent(e));const t=touchSummary();
  if(t.dist&&gesture.dist)zoom(t.dist/gesture.dist,gesture.x,gesture.y);
  const dx=t.x-gesture.x,dy=t.y-gesture.y;view.cx-=dx/size();view.cy-=dy/size();constrain();
  const travel=gesture.travel+Math.hypot(dx,dy);gesture={...t,travel,moved:gesture.moved||travel>4};schedule();
};
function clickMap(x,y){
  const h=[...hitLabels].reverse().find(v=>x>=v.x&&x<=v.x+v.w&&y>=v.y&&y<=v.y+v.h);
  if(h){if(h.key[0]==='@')district(h.key.slice(1));else focusPlace(h.key);return;}
  if(view.factor<2.4)return;
  let nearest,dist=19;for(const p of ATLAS.places){const [a,b]=xy(p.pixel),d=Math.hypot(x-a,y-b);if(d<dist){nearest=p;dist=d;}}
  if(nearest)focusPlace(nearest.key);
}
canvas.onpointerup=e=>{
  if(!pins.has(e.pointerId))return;const click=pins.size===1&&!gesture.moved;
  pins.delete(e.pointerId);if(pins.size)gesture={...touchSummary(),moved:true,travel:0};else gesture=null;
  if(click)clickMap(...localEvent(e));
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(!pins.delete(e.pointerId))return;gesture=pins.size?{...touchSummary(),moved:true,travel:0}:null;};
canvas.onkeydown=e=>{
  const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(e.key==='Home')home();else if(['+','='].includes(e.key))zoom(1.4);else if(e.key==='-')zoom(1/1.4);
  else if(moves[e.key]){const [x,y]=moves[e.key];view.cx+=x*55/size();view.cy+=y*55/size();constrain();schedule();}
  else return;e.preventDefault();
};
let rawCode=new URLSearchParams(location.search).get('place');
let initialCode=rawCode&&[...places.keys()].find(k=>norm(k)===norm(rawCode));
new ResizeObserver(()=>{
  const r=canvas.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);ratio=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  if(initialCode){const code=initialCode;initialCode=null;if(places.has(code))focusPlace(code);}
  schedule();
}).observe(canvas);
refreshIndex();schedule();
