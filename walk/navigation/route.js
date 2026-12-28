'use strict';
// One world path and one arc-length clock. No renderer may mutate either.
(function(host){
const lerp=(a,b,t)=>a+(b-a)*t, mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x));
function routeEngine(g,index,grid){
 const {left,north,mx,my}=g.transform, {width,height,x0,y0}=index.cover;
 const nodes=new Map(g.nodes.map(n=>[n.id,n]));
 const model=q=>[q[0],q[1],q[2]/g.verticalExaggeration];
 function top(x,y){
   const col=Math.round(x)-x0,row=Math.round(y)-y0;
   return col<0||row<0||col>=width||row>=height?NaN:grid?.[row*width+col]??NaN;
 }
 function geo(p){return {lon:left+p[0]/mx,lat:north-p[1]/my,hEllipsoid:finite(top(...p))}}
 function finite(x){return Number.isFinite(x)?x:null}
 function classify(s,xyz){
   let total=0,hits=0,gap=0;
   for(let k=1;k<xyz.length;k++){
     const a=xyz[k-1],b=xyz[k],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])));
     // Intersect every nearest-pixel boundary in both axes, including short corner crossings.
     const cuts=[0,1];
     for(let axis=0;axis<2;axis++){
       const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
       for(let v=Math.floor(lo+.5)+.5;v<hi;v++)cuts.push((v-a[axis])/(b[axis]-a[axis]));
     }
     for(let j=1;j<n;j++)cuts.push(j/n);
     cuts.sort((a,b)=>a-b);
     const samples=cuts.slice();
     for(let j=1;j<cuts.length;j++){
       const u=cuts[j-1],v=cuts[j];
       samples.push(lerp(u,v,1e-6),lerp(u,v,.5),lerp(u,v,1-1e-6));
     }
     for(const t of samples){
       const p=mix(a,b,t),h=top(...p);total++;
       if(Number.isFinite(h)){hits++;gap=Math.max(gap,Math.abs(h-p[2]));}
     }
   }
   const ports=[s.from,s.to].map(id=>nodes.get(id)?.ports||[]).flat();
   const reason=!grid?'缺少航拍索引':s.kind==='lift'?'升降机内无航拍视线':
     s.unresolvedLanding?'道路与门口高度待核':s.evidence?.possibleStairs||s.evidence?.heightAlert||s.evidence?.kindConflict.length?'坡度或路类待核':
     s.kind==='bridge'||s.deck.some(Boolean)?'桥面或平台层次待核':
     s.floor.some(Boolean)||ports.length?'门口或分层接驳':
     s.synthetic||s.proposed||s.uncertainLevel?'接驳或层级待核':
     !hits?'超出航拍覆盖':hits!==total?'网格有缺口':gap>5?'疑似遮挡或高差过大':'';
   return {eligible:!reason,reason,hits,total,maxDifference:hits?gap:null};
 }
 function prepare(route){
   if(!route||!route.travelM)return null;
   if(route.revision!==g.revision)throw Error('路线与地图快照不同，请刷新');
   let m=0,eligibleM=0;
   const points=[];
   route.steps.forEach((s,i)=>{
     s.i=i; s.start=m;s.xyz=s.samples.map(model);s.breaks=[m];
     s.xyz.forEach((p,k)=>{
       if(k){const a=s.xyz[k-1];m+=Math.hypot(...p.map((v,j)=>v-a[j]));s.breaks.push(m)}
       points.push({m,p});
     });
     s.end=m;s.span=m-s.start;s.aerial=classify(s,s.xyz);
     if(s.aerial.eligible)eligibleM+=s.span;
   });
   return Object.assign(route,{points,total:m,eligibleM});
 }
 function stepAt(r,m){
   let l=0,h=r.steps.length-1;
   while(l<h){const i=(l+h)>>1;if(r.steps[i].end<=m)l=i+1;else h=i}
   return r.steps[l];
 }
 function at(r,m,forcedIndex){
   m=clamp(m,0,r.total);
   const s=forcedIndex==null?stepAt(r,m):r.steps[forcedIndex];
   let j=1;
   while(j<s.breaks.length-1&&s.breaks[j]<m)j++;
   const t=clamp((m-s.breaks[j-1])/(s.breaks[j]-s.breaks[j-1]||1));
   return {s,m,segment:j,p:mix(s.xyz[j-1],s.xyz[j],t),fraction:clamp((m-s.start)/(s.span||1))};
 }
 function cursor(r,m,i){
   const c=at(r,m,i);
   // Bearings describe the directed local tangent, not an average through nearby turns.
   const a=c.s.xyz[c.segment-1],b=c.s.xyz[c.segment],dx=b[0]-a[0],dy=b[1]-a[1];
   c.bearing=c.s.kind!=='lift'&&Math.hypot(dx,dy)>1e-8?(Math.atan2(dx,-dy)*180/Math.PI+360)%360:null;
   c.geo=geo(c.p);return c;
 }
 function packet(r,c,requested,actual){
   const endpoint=id=>{const n=nodes.get(id);return n?{id:n.id,deck:n.deck,floor:n.floor,ports:n.ports,source:n.source,sourceMpd:n.sourceMpd,code:n.code,annotation:n.annotation||null}:{id,source:'endpoint-partial'}};
   const sample=(p)=>({atlasXY:p.slice(0,2),whiteXYZ:p,aerial:geo(p)});
   return {routeId:r.routeId,revision:r.revision,from:r.from,to:r.to,mode:r.mode,baseRevision:g.baseRevision,orderedEdgeIds:r.orderedEdgeIds,orderedStepIds:r.orderedStepIds,
     lengthXY:r.length,total3D:r.total,eligibleAerialM:r.eligibleM,fieldVerified:false,groundPanoramaM:0,
     frame:{requested,actual,metres:c.m,stepIndex:c.s.i,stepId:c.s.id,fraction:c.fraction,bearing:c.bearing,...sample(c.p)},
     units:'Atlas east/south metres. White model uses zDisplay / 1.15. Aerial hEllipsoid = highest unmasked mesh sample (1 m grid), not surveyed ground or mPD. All access unverified.',
     steps:r.steps.map(s=>({id:s.id,edgeId:s.parent||s.id,interval:s.range||[0,1],evidence:s.evidence,from:endpoint(s.from),to:endpoint(s.to),kind:s.kind,code:s.code,synthetic:s.synthetic,
       source:s.source,proposed:s.proposed,uncertainLevel:s.uncertainLevel,fieldVerified:false,floor:s.floor,deck:s.deck,
       start:s.start,end:s.end,deltaZ_m:s.deltaZ_m,aerial:s.aerial,
       samples:s.xyz.map((p,k)=>({m:s.breaks[k],...sample(p)}))}))};
 }
 return {prepare,cursor,at,packet,classify,model,top,geo};
}
host.routeEngine=routeEngine;
})(globalThis);
