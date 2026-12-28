'use strict';
function frameCamera(r,c,w,h,state,dimension){
 const flat=dimension==='map',yaw=flat?0:state.angle,tilt=flat?Math.PI/2:state.pitch;
 const cs=Math.cos(yaw),sn=Math.sin(yaw),t=Math.sin(tilt),u=flat?0:Math.cos(tilt);
 let center=c.p,scale=Math.min(w/175,h/132)*state.zoom;
 const plane=([x,y,z=0])=>[cs*x+sn*y,(-sn*x+cs*y)*t-z*u];
 if(state.fit){
  const pts=r.points.map(v=>plane(v.p)),xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1]);
  const l=Math.min(...xs),rr=Math.max(...xs),b=Math.max(...ys),a=Math.min(...ys);
  // Reserve space for the status card, endpoint flags and the right controls.
  const safeLeft=w<500?24:52, safeRight=w<500?70:88;
  const safeTop=w<=860?116:132,safeBottom=48;
  scale=Math.min(w*.68/Math.max(85,rr-l),h*.55/Math.max(55,b-a),
    (w-safeLeft-safeRight)/Math.max(85,rr-l),(h-safeTop-safeBottom)/Math.max(55,b-a))*state.zoom;
  const xAdjust=Math.max(0,safeRight-(w-(rr-l)*scale/state.zoom)/2);
  const yAdjust=Math.max(0,safeTop-(h-(b-a)*scale/state.zoom)/2);
  const z=(r.points[0].p[2]+r.points.at(-1).p[2])/2,dx=(l+rr)/2+xAdjust/scale,dy=((a+b)/2+z*u-yAdjust/scale)/t;
  center=[cs*dx-sn*dy,sn*dx+cs*dy,z];
 }
 const [ox,oy]=plane(center);
 function project(p){const [x,y]=plane(p);return [w/2+(x-ox)*scale,h/2+(y-oy)*scale]}
 return {center,c:cs,s:sn,t,u,scale,project};
}
class AtlasOverlay {
 constructor(canvas,g){
   this.el=canvas;this.ctx=canvas.getContext('2d');this.g=g;
   this.paths=g.edges.filter(e=>!e.block).map(e=>[e.kind,e.samples]);
 }
 setSize(w,h,ratio){
   const a=Math.round(w*ratio),b=Math.round(h*ratio);
   if(this.el.width!==a||this.el.height!==b){this.el.width=a;this.el.height=b}
   this.ctx.setTransform(a/w,0,0,b/h,0,0);this.ctx.clearRect(0,0,w,h);
 }
 draw(r,c,cam,w,h,flat,frame){
   const k=this.ctx,g=this.g,P=cam.project,sc=cam.scale;
   const line=(ps,color,width,fill='',dash=[])=>{
    if(!ps.length)return;
    k.beginPath();k.moveTo(...ps[0]);for(let i=1;i<ps.length;i++)k.lineTo(...ps[i]);
    if(fill){k.closePath();k.fillStyle=fill;k.fill()}
    if(color){k.strokeStyle=color;k.lineWidth=width;k.setLineDash(dash);k.stroke();k.setLineDash([])}
   };
   const dot=([x,y],size,color)=>{k.fillStyle=color;k.beginPath();k.arc(x,y,size,0,Math.PI*2);k.fill()};
   k.lineJoin=k.lineCap='round';
   if(flat){
    k.fillStyle='#e1eadc';k.fillRect(0,0,w,h);
    const near=(ps)=>ps.some(p=>{const [x,y]=P(p);return x>-100&&x<w+100&&y>-100&&y<h+100});
    const roads=g.roads.filter(near).map(r=>r.map(P));
    for(const ps of roads)line(ps,'#ccd5c7',Math.max(3,sc*7)+2);
    for(const ps of roads)line(ps,'#fffdf5',Math.max(3,sc*7));
    line(g.lake.map(P),'#82b6bc',1,'#b8dce2');line(g.field.map(P),'#c4d5b6',2,'#cde1bc');
    for(const rail of g.railway)line(rail.map(P),'#929891',2,'',[4,3]);
    for(const b of g.buildings)for(const [ring] of b.figures){
      if(!near(ring))continue;
      const ps=ring.map(P);
      line(ps.map(([x,y])=>[x+2,y+3]),null,0,'#b3c0b7');
      line(ps,'#b4b6ae',1,'#f4f0e6');
    }
    for(const [kind,points] of this.paths)if(near(points)){
      const ps=points.map(P);line(ps,kind==='bridge'?'#74a4b2':'#fffdf4',Math.min(5,Math.max(1,sc*1.55)));
      if(kind==='stairs')line(ps,'#ad9886',1.3,'',[1.5,3]);
      if(kind==='lift')dot(ps[0],3,'#a77642');
    }
   }
   const here=P(c.p),begin=P(r.points[0].p),end=P(r.points.at(-1).p);
   const busy=[begin,end,here].map(([x,y])=>[x-35,y-52,x+35,y+17]);
   if(sc>.27)for(const b of g.buildings){
     if(!b.point||!b.figures.length||evidencePolicy.restricted.includes(b.code))continue;
     const [,ht,base]=b.figures[0], [x,y]=P([...b.point,Number(base||0)+Number(ht||0)]);
     if(x<42||y<84||x>w-62||y>h-40)continue;
     const name=sc<1.1?b.code:b.name;
     k.font='600 12px -apple-system, sans-serif';const v=k.measureText(name).width/2+6;
     if(busy.some(([l,a,rr,bb])=>x+v>l&&x-v<rr&&y+14>a&&y-14<bb))continue;
     busy.push([x-v,y-14,x+v,y+14]);k.textAlign='center';k.textBaseline='middle';
     k.lineWidth=3.5;k.strokeStyle=flat?'#faf8ef':'#143733d9';k.fillStyle=flat?'#52645e':'#fff';
     k.strokeText(name,x,y);k.fillText(name,x,y);
   }
   if(frame?.gap){
    this.hits=[];this.drawnIds=[];
    const together=Math.hypot(begin[0]-end[0],begin[1]-end[1])<36;
    pin(begin,'起','#105b50',together?-20:0);pin(end,'终','#a44824',together?20:0);
    for(const [i,q] of frame.gap.entries()){
     const v=P(q);
     dot(v,11,'#fff');dot(v,9,'#925508');k.fillStyle='#fff';k.font='bold 12px sans-serif';
     k.textAlign='center';k.textBaseline='middle';k.fillText(String(i+1),...v);
    }
    return;
   }
   // On aerial imagery never extend an overlay beyond an eligible arc or loaded texture.
   const aerial=frame?.actual==='aerial',ready=aerial?atlasMeta.aerial.tiles.filter(t=>frame.tiles.includes(t.id)):[];
   const covered=s=>{
     if(!aerial)return true;
     if(!s.aerial.eligible)return false;
     for(let i=1;i<s.xyz.length;i++){
      const [x,y]=s.xyz[i-1],[u,v]=s.xyz[i],n=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)));
      for(let j=0;j<=n;j++){
       const a=x+(u-x)*j/n,b=y+(v-y)*j/n;
       if(!ready.some(({bounds:[l,t,r,d]})=>a>=l&&a<=r&&b>=t&&b<=d))return false;
      }
     }
     return true;
   };
   const drawSteps=r.steps.filter(covered);
   this.drawnIds=drawSteps.map(s=>s.id);
   k.shadowColor='#14352e70';k.shadowBlur=5;
   for(const s of drawSteps)line(s.xyz.map(P),'#fff',9);
   k.shadowBlur=0;
   for(const s of drawSteps){
     const ps=s.xyz.map(P);line(ps,s.end<=c.m?'#007c6d':'#ef5c37',5.5);
     if(s.i===c.s.i)line(ps.filter((v,i)=>s.breaks[i]<=c.m).concat([here]),'#007c6d',5.5);
   }
   this.hits=[];const liftMarkers=[];
   for(const s of drawSteps){
     const ps=s.xyz.map(P);
     if(s.synthetic)line(ps,'#fff2a8',3,'',[4,4]);
     if(s.kind==='lift'){
       line(ps,'#6944ae',5,'',[5,3]);liftMarkers.push(ps[0]);
     }
     if(sc>1.8&&s.i>0){dot(ps[0],4,'white');dot(ps[0],2.6,'#174d46')}
     for(let i=1;i<ps.length;i++)this.hits.push([ps[i-1],ps[i],s.breaks[i-1],s.breaks[i],s.i,s.kind]);
   }
   function pin([x,y],title,color,offset=0){
     k.save();k.translate(x+offset,y);
     line([[-offset,0],[0,-15]],'#fff',5);line([[-offset,0],[0,-15]],color,2);
     dot([0,-27],15,'#fff');dot([0,-27],13,color);
     k.fillStyle='white';k.font='bold 13px -apple-system,sans-serif';k.textAlign='center';k.textBaseline='middle';k.fillText(title,0,-26);k.restore();
   }
   for(const pos of liftMarkers)if([begin,end].every(q=>Math.hypot(pos[0]-q[0],pos[1]-q[1])>35))pin(pos,'梯','#6648a2');
   const same=Math.hypot(begin[0]-end[0],begin[1]-end[1])<36;
   if(drawSteps[0]?.i===0)pin(begin,'起','#105b50',same?-18:0);if(drawSteps.at(-1)?.i===r.steps.length-1)pin(end,'终','#bc4326',same?18:0);
   k.save();k.translate(...here);dot([0,0],18,'#00685932');dot([0,0],11,'#fff');dot([0,0],8,'#063e36');
   if(c.bearing!=null){
    const a=P(c.s.xyz[c.segment-1]),b=P(c.s.xyz[c.segment]);
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<1e-7){k.restore();return}
    k.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2);
    line([[0,-5],[4,4],[0,2],[-4,4]],null,0,'white');
   }k.restore();
 }
 pick(x,y){
   const choices=new Map();
   for(const [[a,b],[u,v],m,n,i,kind] of this.hits||[]){
     const dx=u-a,dy=v-b,sq=dx*dx+dy*dy,t=sq<1e-14?.5:Math.min(1,Math.max(0,((x-a)*dx+(y-b)*dy)/sq));
     const d=Math.hypot(x-a-dx*t,y-b-dy*t);
     if(d<18&&(!choices.has(i)||choices.get(i).d>d))choices.set(i,{m:m+(n-m)*t,i,d,kind});
   }
   // Only exact ties favour a lift. At low zoom the user can disambiguate adjacent steps.
   const hits=[...choices.values()].sort((a,b)=>Math.abs(a.d-b.d)<1e-7?Number(b.kind==='lift')-Number(a.kind==='lift')||a.i-b.i:a.d-b.d);
   const best=hits[0];return best&&{...best,near:hits.filter(v=>v.d<=best.d+1.25)};
 }
}
