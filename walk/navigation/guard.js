'use strict';
(()=>{
 const q=new URLSearchParams(location.search),s=window.DAPOShared,v=s?.version,back=q.get('back')||'home';
 window.storyBack=/^(home|method|(?:book|time|walk|explore)\/[a-zA-Z0-9_-]+)$/.test(back)?back:'home';
 const ret=document.getElementById('backStory');ret.href='../index.html#'+window.storyBack;
 const resumeOK=q.has('resume')?q.get('read')==='1'&&q.get('resume')===q.get('routeId')&&q.has('sid')&&q.has('m')&&q.get('m').trim()!==''&&Number.isFinite(Number(q.get('m'))):!q.has('sid')&&!q.has('m');
 const valid=!!v&&resumeOK&&(!q.has('read')||q.get('read')==='1')&&q.get('schemaVersion')===v.schemaVersion&&q.get('revision')===v.revision&&q.get('graphRevision')===v.graphRevision&&
   ['map','white','aerial'].includes(q.get('view'))&&
   [...q.keys()].every(k=>['schemaVersion','revision','graphRevision','from','to','mode','routeId','back','view','service','gap','read','resume','sid','m'].includes(k)&&q.getAll(k).length===1)&&
   (!q.has('service')||(q.get('to')==='C11'&&q.get('service')==='ccl-pickup'));
 const request={from:q.get('from'),to:q.get('to'),mode:q.get('mode'),routeId:q.get('routeId')};
 const r=valid&&!q.has('gap')&&q.has('routeId')?s.resolve(request).route:null;
 const isGap=valid&&q.get('gap')==='1'&&!q.has('routeId')&&s.place(request.from)&&s.place(request.to)&&['base','noLift','noStairs','corroborated'].includes(request.mode)&&!s.resolve({from:request.from,to:request.to,mode:request.mode}).route;

 const noGraph=!window.atlasMeta?.graph||!window.evidencePolicy||!window.solveEvidence||!window.routeEngine||typeof AtlasOverlay!=='function'||typeof frameCamera!=='function'||!window.edgeLocation||!window.checkEvidence;
 if((!r&&!isGap)||noGraph||atlasMeta.graph.revision!==v.revision||atlasMeta.graph.baseRevision!==v.graphRevision){
  document.querySelector('nav').hidden=true;document.querySelector('.tools').hidden=true;
  const el=document.querySelector('main');el.style.display='block';el.style.padding='24px';
  const title=document.createElement('h2');title.textContent=r&&noGraph?'地图素材缺失 · 仅文字摘要':'版本、身份或路线无法确认';
  const text=document.createElement('p');text.textContent=r&&noGraph?s.place(r.from).name+' 至 '+s.place(r.to).name+'附近，约 '+Math.round(r.xyM)+' 米图线。实际通行待核。':'已停止显示路线。请从图志重新选择公开地点。';
  const anchor=document.createElement('a');anchor.href=ret.href;anchor.textContent='返回读山城';
  el.replaceChildren(title,text,anchor);
  if(r?.service&&noGraph){
   const line=document.createElement('p'),a=document.createElement('a');a.href=r.service.fallback;a.textContent='查看崇基图书馆校方楼层图';
   line.append('取书点在 G/F 阅览室，须携 CU Link。主馆关闭时请另查阅览室开放时间及独立入口，门位待核。',a);el.insertBefore(line,anchor);
  }
  el.dataset.contractState=r&&noGraph?'text':'blocked';return;
 }
 if(q.get('service')==='ccl-pickup'){ret.href='../pickup/';ret.setAttribute('aria-label','返回崇基取书');ret.querySelector('span').textContent='← 返回崇基取书'}
 const js=document.createElement('script');js.src='app.js';document.body.append(js);
 window.sharedNavigation=()=>s.bind(window.routeSnapshot?.());
})();
