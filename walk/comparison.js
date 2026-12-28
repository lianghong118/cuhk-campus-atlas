'use strict';
// 分母包含所有独立单位。只比较同一索引中的日期字段，不拼入本轮导读。
(function(host){
 const labels={
  earlier:'校图早于落成',same:'两者同年',later:'校图晚于落成',
  onlyMap:'仅有校图年',onlyDone:'仅有落成年',neither:'两项皆缺'
 };
 const groups=Object.fromEntries(Object.keys(labels).map(k=>[k,[]]));
 for(const b of host.ATLAS.rows){
  if(b.phases.done.length>1)throw Error('需要先核定多次落成的主体 '+b.placeId);
  const map=b.map?.[0]??null,done=b.phases.done[0]??null;
  const key=!map&&!done?'neither':!map?'onlyDone':!done?'onlyMap':map<done?'earlier':map===done?'same':'later';
  groups[key].push({placeId:b.placeId,atlasId:b.atlasId,name:b.name,map,done,difference:map&&done?map-done:null,
    mapPage:b.map?.[1]||null,events:b.events.filter(e=>Number(e.year)===done),manualVerified:b.manualVerified});
 }
 const denominator=['earlier','same','later'].reduce((n,k)=>n+groups[k].length,0);
 host.COMPARISON={labels,groups,denominator};
})(window);
