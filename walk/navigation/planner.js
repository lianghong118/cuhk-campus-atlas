if(window.atlasMeta?.graph&&window.evidencePolicy&&atlasMeta.graph.revision===evidencePolicy.base){
'use strict';
(function(host){
 const g=host.atlasMeta.graph, policy=host.evidencePolicy, nodes=g.nodes;
 if(policy.base!==g.revision||policy.blocked.length!==g.edges.length)throw Error('底图版本已改变');
 g.baseRevision=g.revision;g.revision=policy.revision;g.places=policy.places;
 for(const [i,annotation] of Object.entries(policy.annotations)){
  nodes[i]={...nodes[i],code:null,name:null,ports:[],sourceMpd:null,source:'road-with-unresolved-landing',floor:null,annotation};
 }
 const places=new Map(g.places.map(p=>[p.id,p])), adj=nodes.map(()=>[]), cache=new Map();
 const modes=['base','noLift','noStairs','corroborated'];
 const usable=(e,mode)=>!e.block&&!(mode==='noLift'&&e.kind==='lift'||mode==='noStairs'&&(e.kind==='stairs'||e.evidence.possibleStairs)||mode==='corroborated'&&!e.evidence.corrob);
 const span=ps=>ps.slice(1).reduce((m,q,i)=>m+Math.hypot(q[0]-ps[i][0],q[1]-ps[i][1],(q[2]-ps[i][2])/g.verticalExaggeration),0);
 const labels={floor:'校方列明此换层方向',shaft:'地政总署两端高程',id:'地政总署编号吻合',XY:'地政总署平面候选',XYZ:'地政总署三维候选',multi:'地政总署多条候选',osm:'OSM 同向同类线',map:'仅图线'};
 for(const [i,e] of g.edges.entries()){
  const [support,official,landsID,osm,corrob,osmNearby,kindConflict,stairRefs,dualStairs]=policy.refs[i];
  if(policy.annotations[e.fromIndex]||policy.annotations[e.toIndex]){
   const p=nodes[e.fromIndex],q=nodes[e.toIndex];
   e.floor=[p.floor,q.floor];e.code=p.code||q.code||null;e.unresolvedLanding=true;
  }
  Object.assign(e,{synthetic:false,block:policy.blocked[i],score:policy.score[i][0],centre:policy.score[i][1],arc:span(e.samples),
   evidence:{support,official,landsID,osm,corrob,osmNearby,kindConflict,stairRefs,dualStairs,possibleStairs:!!stairRefs.length||kindConflict.some(x=>x[1]==='stairs'),label:support==='map'&&osmNearby.length?'OSM 平面候选':labels[support],heightAlert:policy.warn[i],access:'unknown',stepFree:'unknown',hours:'unknown',lift:'unknown',fieldVerified:false}});
  if(!e.block)adj[e.fromIndex].push(e);
 }
 // A projection is on an existing directed arc. Never draw a line to a building pin.
 const incoming=new Map(),outgoing=new Map(),parents=new Map();
 function cut(e,start,end,a,b){
  if(b-a<1e-10)return null;
  const points=e.samples,u=points[0],v=points.at(-1),dx=v[0]-u[0],dy=v[1]-u[1];
  const along=points.map(p=>((p[0]-u[0])*dx+(p[1]-u[1])*dy)/(dx*dx+dy*dy));
  if(!along.every((f,i)=>Number.isFinite(f)&&(!i||f>along[i-1])))throw Error('无法沿原边裁切 '+e.id);
  function at(t){
   if(t===0)return u;if(t===1)return v;
   const j=along.findIndex(x=>x>=t),f=(t-along[j-1])/(along[j]-along[j-1]);
   return points[j-1].slice(0,3).map((x,k)=>x+(points[j][k]-x)*f);
  }
  const samples=[at(a),...points.filter((_,i)=>along[i]>a+1e-9&&along[i]<b-1e-9),at(b)];
  const from=start?'snap/'+start.id:e.from,to=end?'snap/'+end.id:e.to;
  const node_u=start?null:nodes[e.fromIndex],node_v=end?null:nodes[e.toIndex];
  return {...e,from,to,code:node_u?.code||node_v?.code||null,floor:[node_u?.floor||null,node_v?.floor||null],
    deck:[node_u?.deck||null,node_v?.deck||null],unresolvedLanding:!!(node_u?.annotation||node_v?.annotation),fromIndex:start?null:e.fromIndex,toIndex:end?null:e.toIndex,
    id:'clip/'+e.id+'/'+(start?.id||'0')+'~'+(end?.id||'1'),parent:e.id,range:[a,b],synthetic:true,
    samples,arc:span(samples),xyDistance_m:e.xyDistance_m*(b-a),deltaZ_m:(samples.at(-1)[2]-samples[0][2])/g.verticalExaggeration,score:e.score*(b-a)};
 }
 for(const p of g.places){
  const enter=[],exit=[],arcs=new Map();incoming.set(p,enter);outgoing.set(p,exit);parents.set(p,arcs);
  if(!p.connected)continue;
  if(p.node!=null){exit.push([p.node,null]);enter.push([p.node,null]);continue}
  const [a,b,f,d]=p.snap;
  for(const [i,j,t,ok] of [[a,b,f,d>=0],[b,a,1-f,d<=0]]){
    if(!ok)continue;
    const es=adj[i].filter(e=>e.toIndex===j&&e.kind===p.snapKind);
    if(es.length!==1)continue;
    const e=es[0];arcs.set(e,t);
    const x=cut(e,p,null,t,1),y=cut(e,null,p,0,t);
    if(x&&y){exit.push([j,x]);enter.push([i,y])}
  }
  if(!arcs.size)p.connected=false;
 }
 const allowed=(e,mode)=>!e||usable(e,mode);
 const same=(a,b)=>a===b||a.node!=null&&a.node===b.node||[...parents.get(a)].some(([e,f])=>Math.abs(parents.get(b).get(e)-f)<1e-10);
 function tree(p,mode,up,inside){
  const key=[p.id,mode,up].join('|');if(!inside&&cache.has(key))return cache.get(key);
  const dist=new Float64Array(nodes.length).fill(Infinity),pred=[],q=[],pending=new Set();
  function relax(v,w,e){
   if(w>=dist[v])return;
   dist[v]=w;pred[v]=e;
   if(!pending.has(v)){q.push(v);pending.add(v)}
  }
  for(const [i,e] of outgoing.get(p))if(allowed(e,mode))relax(i,e?.score||0,e);
  while(q.length){
   let k=0;for(let i=1;i<q.length;i++)if(dist[q[i]]<dist[q[k]])k=i;
   const u=q[k];q[k]=q.at(-1);q.pop();pending.delete(u);
   for(const e of adj[u])if(usable(e,mode)&&(!inside||inside.has(e.toIndex)))relax(e.toIndex,dist[u]+e.score-(up&&e.centre?45:0),e);
  }
  const data={dist,pred};
  if(!inside){if(cache.size>12)cache.delete(cache.keys().next().value);cache.set(key,data)}
  return data;
 }
 const stop=reason=>({reason,route:null});
 function solve(from,to,mode='base'){
  const a=places.get(from),b=places.get(to);
  if(!a||!b||!modes.includes(mode))return stop('unknown');
  if(a.estimated||b.estimated)return stop('estimated');
  if(!a.connected||!b.connected)return stop('unsnapped');
  if(same(a,b))return stop('same');
  const shaft=a.door!=null&&b.door!=null&&a.code===b.code&&a.floor!==b.floor;
  if(shaft&&(a.direction==='out'||b.direction==='in'))return stop('direction');
  const inside=shaft?new Set([a.door,a.shaft,b.door,b.shaft]):null;
  const {dist,pred}=tree(a,mode,b.displayZ>a.displayZ,inside);
  let best=Infinity,last=null,at=null;
  for(const [i,e] of incoming.get(b)){
   const score=dist[i]+(e?.score||0);
   if(score<best&&allowed(e,mode)){best=score;last=e;at=i}
  }
  for(const [e,f] of parents.get(a)){
   const t=parents.get(b).get(e);
   if(t>f&&usable(e,mode)&&e.score*(t-f)<best){last=cut(e,a,b,f,t);best=last.score;at=null}
  }
  if(!isFinite(best))return stop(mode==='base'?'disconnected':'filter');
  const seq=last?[last]:[];
  while(at!=null&&pred[at]){seq.push(pred[at]);at=pred[at].fromIndex}
  if(!seq.length)return stop('same');
  const steps=seq.reverse().map(e=>({...e}));
  const length=steps.reduce((m,e)=>m+e.xyDistance_m,0),travelM=steps.reduce((m,e)=>m+e.arc,0);
  const routeId='21B-'+g.revision+'-'+mode+'-'+from+'~'+to;
  return {reason:null,route:{revision:g.revision,mode,routeId,from,to,steps,travelM,length,
    orderedEdgeIds:steps.map(e=>e.parent||e.id),orderedStepIds:steps.map(e=>e.id)}};
 }
 host.solveEvidence=solve;host.plan=(...args)=>solve(...args).route;
})(window);

}
