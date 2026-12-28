'use strict';
// 地政总署地形网格，按原站 index.html 的 bounds / (width-1, height-1) 映射。只画当代高程参考与目录点。
const terrain=(()=>{
 const {dtm:{width:w,height:h,data:z},bounds:[W,H],rows}=ATLAS;
 const all=rows.filter(b=>b.xy), cache=new Map();
 const dx=W/(w-1),dy=H/(h-1);
 function plate(dark){
  if(cache.has(dark))return cache.get(dark);
  const c=document.createElement('canvas'),scale=.95;
  c.width=Math.round(W*scale);c.height=Math.round(H*scale);
  const g=c.getContext('2d');g.scale(c.width/W,c.height/H);
  const raster=document.createElement('canvas');raster.width=w;raster.height=h;
  const q=raster.getContext('2d'),im=q.createImageData(w,h);
  for(let i=0;i<z.length;i++){
   const k=Math.min(1,z[i]/165), dd=Math.min(1,Math.max(-1,((z[i+1]??z[i])-(z[i-1]??z[i])+(z[i+w]??z[i])-(z[i-w]??z[i]))/32));
   const rgb=dark?[14+k*24+dd*13,59+k*36+dd*26,58+k*21+dd*20]:[252-k*52+dd*14,248-k*28+dd*11,231-k*25+dd*11];
   im.data.set([...rgb,255],i*4);
  }
  q.putImageData(im,0,0);g.imageSmoothingQuality='high';g.drawImage(raster,-dx/2,-dy/2,W+dx,H+dy);
  // Intersect each of the two triangles in a cell with the elevation plane.
  for(let level=5;level<225;level+=5){
   g.beginPath();g.strokeStyle=dark?(level%25?'#a7c9a863':'#cce0ba99'):(level%25?'#5883773e':'#35696178');
   g.lineWidth=level%25?1.05:1.75;
   function tri(a,b,c){
    if(Math.max(z[a],z[b],z[c])<level||Math.min(z[a],z[b],z[c])>=level)return;
    let started=false;
    function edge(i,j){
     if((z[i]<level)===(z[j]<level))return;
     const t=(level-z[i])/(z[j]-z[i]);
     const x=((1-t)*(i%w)+t*(j%w))*dx,y=((1-t)*Math.floor(i/w)+t*Math.floor(j/w))*dy;
     if(started)g.lineTo(x,y);else g.moveTo(x,y);
     started=true;
    }
    edge(a,b);edge(b,c);edge(c,a);
   }
   for(let j=0;j<h-1;j++)for(let i=0;i<w-1;i++){
    const n=j*w+i;tri(n,n+1,n+w);tri(n+w+1,n+1,n+w);
   }
   g.stroke();
  }
  cache.set(dark,c);return c;
 }
 let obs;
 function bind(){
  obs?.disconnect();obs=new ResizeObserver(entries=>entries.forEach(e=>paint(e.target)));
  document.querySelectorAll('.map').forEach(el=>{obs.observe(el);paint(el)});
 }
 function paint(el){
  const hero=el.classList.contains('heroMap'),mini=el.classList.contains('mini'),year=Number(el.dataset.year||0);
  const canvas=el.querySelector('canvas'),g=canvas.getContext('2d'),width=el.clientWidth,height=el.clientHeight;
  if(!width||!height)return;
  const d=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(d*width);canvas.height=Math.round(d*height);g.scale(d,d);
  const chosen=rows.find(b=>b.placeId===el.dataset.id),highlight=chosen?.xy;
  const zoom=el.dataset.zoom==='1'&&highlight;
  const [ox,oy]=zoom?highlight:hero?[605,897]:[899,1015];
  const s=zoom?Math.min(width/395,height/410):hero?Math.min(width/690,height/745):Math.min(width/1720,height/1960);
  const x=v=>width/2+(v-ox)*s,y=v=>height/2+(v-oy)*s;
  g.fillStyle=hero?'#153e3a':'#f1eddc';g.fillRect(0,0,width,height);
  g.drawImage(plate(hero),x(0),y(0),W*s,H*s);
  g.beginPath();g.strokeStyle=hero?'#fffbe528':'#3f654324';g.lineWidth=.75;g.setLineDash([3,5]);
  for(let v=0;v<2050;v+=zoom?100:250){g.moveTo(x(v),0);g.lineTo(x(v),height);g.moveTo(0,y(v));g.lineTo(width,y(v))}
  g.stroke();g.setLineDash([]);
  el.querySelectorAll('[data-pin]').forEach(label=>{
   const [a,b]=rows.find(r=>r.placeId===label.dataset.pin).xy;
   label.style.left=x(a)+'px';label.style.top=y(b)+'px';
  });
  const selected=[];
  for(const b of all){
   const px=x(b.xy[0]),py=y(b.xy[1]),active=!!(b.map&&b.map[0]<=year);
   const focus=chosen===b,featured=!!STUDIES[b.placeId];
   if(hero&&featured)continue;
   g.fillStyle=hero?'#f6e6ae65':year?(active?'#13564c':'#f6f1e5'):'#226158';
   g.strokeStyle=hero?'#dfedd98c':year&&!active?'#87988d':'#faf7e9';
   g.beginPath();g.arc(px,py,hero?2:zoom?5:mini?2.55:3.4,0,Math.PI*2);g.fill();g.stroke();
   if(focus)selected.push([px,py,active]);
  }
  for(const [px,py,active] of selected){
   g.lineWidth=2.6;g.strokeStyle='#bd4324';g.beginPath();g.arc(px,py,10,0,Math.PI*2);g.stroke();
   g.font='bold 13px system-ui';const label=chosen.name;
   const tw=g.measureText(label).width+16,xx=Math.max(4,Math.min(width-tw-4,px-tw/2)),yy=py<60?py+15:py-42;
   g.fillStyle='#943519';g.fillRect(xx,yy,tw,25);g.fillStyle='white';g.fillText(label,xx+8,yy+17);
  }
  if(!hero){
   const m=zoom?50:250;g.fillStyle='#123e33';g.fillRect(15,height-16,s*m,2);g.font='12px system-ui';g.fillText(m+' m',15,height-22);
   canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect(),a=e.clientX-r.x,b=e.clientY-r.y;
    const dist=p=>Math.hypot(x(p.xy[0])-a,y(p.xy[1])-b);
    const hit=[...all].sort((p,q)=>dist(p)-dist(q))[0];
    if(hit&&dist(hit)<15)location.hash=el.dataset.to.replace('ID',hit.placeId);
   }
  }
 }
 return {bind,paint};
})();
