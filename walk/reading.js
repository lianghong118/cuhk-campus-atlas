'use strict';
// This adapter only consumes routeEngine.packet. No path planning, geometry edits or independent clock.
(function(host){
 const rows=host.ATLAS.rows,sdk=host.DAPOShared,version=sdk?.version;
 const places=new Map((sdk?.placeIds||[]).map(id=>[id,sdk.place(id)]));
 const ids=new Map(), accepted=new Map();
 if(sdk?.place('V1')||sdk?.story('V1','b113').status!=='content_only')throw Error('汉园公开导航权限不匹配');
 // The router owns identity. A story-only record keeps its catalogue key for reading, never for navigation.
 for(const b of rows){
   b.storyId=b.placeId;
   const binding=sdk?.story(b.storyId,b.atlasId);
   b.boundId=binding?.status==='bound'?binding.placeId:null;
   b.reason=binding?.reason||null;
   const p=places.get(b.boundId);
   if(b.boundId)b.placeId=b.boundId;
   if(ids.has(b.placeId))throw Error('目录编号重复');
   ids.set(b.placeId,b);
   const same=!!(p&&p.kind==='building'&&p.name===b.zh&&p.code===b.code);
   if(same)accepted.set(b.placeId,b);
   b.nav=!!(same&&p.scope!=='held'&&b.xy&&b.source==='CSDI 建築物資料');
 }
 host.ATLAS.stats.nav=rows.filter(b=>b.nav).length;
 delete host.ATLAS.legs; // v1 theme legs must never be used as the v2 route source.
 host.SOURCES.hall71=['祖堯堂（1971與2012）','《中大通讯》第 410 期 · 2012','https://www.iso.cuhk.edu.hk/chinese/publications/newsletter/article.aspx?articleid=55424'];
 host.SOURCES.hall92=['行政大楼会议厅的名字','《中大通讯》1992-09 · 第 5 页','https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/034/pdf/NSL034_tc.pdf#page=5'];
 host.SOURCES.han1970=['汉园史料','中大通讯 · 2013','https://www.iso.cuhk.edu.hk/chinese/publications/cuhk-newsletter/article.aspx?articleid=55912'];
 host.SOURCES.publicAccess=['校园公众访问守则','中大 · 2026-12-28 核对','https://www.cuhk.edu.hk/en/university/visitors.html'];
 host.SOURCES.alumni03=['校友园揭幕','中大通讯 · 2003，第2页','https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/232/pdf/NSL232_full.pdf#page=2'];
 host.SOURCES.gardens17=['校友园、金禧校友园和金禧承泽园','中大校友 · 2017','https://www.alumni.cuhk.edu.hk/magazine/201703/txt/feature2.html'];
 host.SOURCES.cdoCodes=['楼宇目录','校园发展处 · 2026-12-28 核对','https://www.cuhk.edu.hk/cdo/bldgdir.htm'];
 const short={
  V1:{title:'汉园：大学住宅的历史',body:'中大校刊记载汉园于1970年落成，作为大学校长住宅。此记录服务于大学发展史的阅读。',note:'仅供历史阅读。不公开定位、不提供普通步行导航。非公开住宅不能作为公众通行目的地。',refs:['han1970','publicAccess']},
  XALUM:{title:'普通校友园：四十周年与校友支持',body:'2003年开辟的校友园，位于中央校区大学泳池西侧。',note:'与2013年东校区金禧校友园不同。现有路网未接驳，实际公共入口及步行连接尚待实测。',refs:['alumni03','gardens17']},
  E12:{title:'金禧校友园：金禧纪念',body:'2013年金禧校庆设园，校友导览确认其在东校区，CDO编号E12。',note:'与普通校友园及金禧承泽园不是同一地点。当前只提供档案阅读，入口通行待核。',refs:['gardens17','cdoCodes']},
  H8B:{title:'金禧承泽园：校友关爱自然径',body:'金禧校庆时设立的承泽园是校友关爱自然径的起点，CDO编号H8b。',note:'不与普通校友园或金禧校友园合并。当前只提供档案阅读。',refs:['gardens17','cdoCodes']},
  H2A:{title:'名字比会堂晚来一步',body:'大学行政楼的会议厅于 1971 年开幕。捐建人关祖尧爵士去世后，校方把会议厅改名纪念他。沿途读到的今天这个名字，未必会出现在最初的图纸上。',note:'会堂开幕有据，改名确日、独立竣工和翻修时间待核。会议厅与行政楼分别建档。',refs:['hall71','hall92']},
  H2:{title:'办公室从哪里迁来？',body:'行政楼在 1970 年 4 月开工，1971 年 9 月落成。此前，校本部曾借用范克廉楼办公。两处校舍的历史，在办公室的迁移中接了起来。',note:'工程表可查，首次办公和分批迁入的准确日期仍待核。',refs:['cal72','cal71']}
 };
 const R=30;
 function story(id){
   const b=accepted.get(id),study=host.STUDIES[id];
   if(!b)return {level:'待核',title:'尚无对应的建筑档案',body:'保留路网地点号。没有明确对应到楼体的记录，暂不推断建筑年代。',refs:[]};
   if(study)return {level:'专题导读',title:study.question,body:study.context,note:study.gap,refs:study.contextRefs,reading:study.reading,events:study.events};
   if(short[id])return {level:'有源短读',...short[id]};
   const indexed=b.events.filter(e=>/^https?:\/\//.test(e.url));
   if(indexed.length)return {level:'原索引 · 待核',title:'哪些年份可以回到原文？',body:'原索引列有'+indexed.length+'条事件线索。对象、日期和工程范围仍待核对。',refs:[],indexed};
   return {level:'待核',title:'建筑历史待核',body:b.map?'只有校图线索，尚无可逐条引用的工程事件。图上可见不能确定落成或启用时间。':'没有可逐条引用的建筑史料。暂不补写年代或用途。',refs:[]};
 }
 // Only policy-compatible IDs participate. Epoch, directed IDs and per-step samples are mandatory.
 function valid(p){
   if(!p||!version||p.revision!==version.revision||p.baseRevision!==version.graphRevision||!places.has(p.from)||!places.has(p.to)||!['base','noLift','noStairs','corroborated'].includes(p.mode))return false;
   if(p.routeId!=='21B-'+version.revision+'-'+p.mode+'-'+p.from+'~'+p.to||!p.steps?.length||p.steps.length!==p.orderedStepIds?.length||p.steps.length!==p.orderedEdgeIds?.length||!Number.isFinite(p.total3D)||p.total3D<=0)return false;
   let prev=0,last=null;
   const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-5;
   for(const [i,s] of p.steps.entries()){
    if(!s?.id||!s.edgeId||s.id!==p.orderedStepIds[i]||s.edgeId!==p.orderedEdgeIds[i]||!near(s.start,prev)||!(s.end>=s.start)||!(s.samples?.length>=2))return false;
    if(!near(s.samples[0].m,s.start)||!near(s.samples.at(-1).m,s.end))return false;
    for(const pt of s.samples){
     if(!Number.isFinite(pt.m)||pt.m<prev-1e-6||pt.atlasXY?.length!==2||!pt.atlasXY.every(Number.isFinite))return false;
     if(last&&near(pt.m,prev)&&Math.hypot(pt.atlasXY[0]-last[0],pt.atlasXY[1]-last[1])>.02)return false;
     prev=pt.m;last=pt.atlasXY;
    }
   }
   if(!near(prev,p.total3D))return false;
   try{return sdk.bind(p).status==='compute_only'}catch{return false}
 }
 function collect(p){
   if(!valid(p))return [];
   const pins=[];
   function add(id,i,m,d,relation){
    const b=accepted.get(id),step=p.steps[i];pins.push({placeId:id,storyId:b?.storyId??null,atlasId:b?.atlasId??null,name:b?.name||places.get(id).name,relation,routeId:p.routeId,stepIndex:i,stepId:step.id,edgeId:step.edgeId,metres:m,offset:d,level:story(id).level,fieldVerified:false,manualVerified:false});
   }
   for(const [id,i,m,relation] of [[p.from,0,0,'起点'],[p.to,p.steps.length-1,p.total3D,'终点']]){
    const xy=accepted.get(id)?.xy,q=p.steps[i].samples[relation==='起点'?0:p.steps[i].samples.length-1].atlasXY;
    add(id,i,m,xy?Math.hypot(xy[0]-q[0],xy[1]-q[1]):null,relation);
   }
   for(const b of accepted.values()){
    if(!b.nav||b.placeId===p.from||b.placeId===p.to)continue;
    let best=null;
    for(const [i,s] of p.steps.entries()){
     if(s.kind==='lift')continue;
     for(let j=1;j<s.samples.length;j++){
      const u=s.samples[j-1],v=s.samples[j],x=u.atlasXY[0],y=u.atlasXY[1],a=v.atlasXY[0]-x,c=v.atlasXY[1]-y,den=a*a+c*c;
      if(den<1e-9)continue;
      const t=Math.max(0,Math.min(1,((b.xy[0]-x)*a+(b.xy[1]-y)*c)/den)),d=Math.hypot(b.xy[0]-x-t*a,b.xy[1]-y-t*c);
      if(d<=R&&(!best||d<best.d))best={d,i,m:u.m+t*(v.m-u.m)};
     }
    }
    if(best&&best.m>1&&best.m<p.total3D-1)add(b.placeId,best.i,best.m,best.d,'平面邻近');
   }
   return pins.sort((a,b)=>a.metres-b.metres||a.placeId.localeCompare(b.placeId));
 }
 host.AtlasReading=Object.freeze({revision:version?.revision||'未载入',base:version?.graphRevision,radius:R,byId:id=>accepted.get(id),short,story,valid,collect,matched:accepted.size,eligible:host.ATLAS.stats.nav});
})(window);
