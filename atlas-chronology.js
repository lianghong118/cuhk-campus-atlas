// Curated supplements live outside the generated workbook. Facts are keyed
// to one site and one phase. Do not infer a building date from bridge works.
(()=>{
  'use strict';
  const {records,meta}=window.buildingEvidence;
  const extra=window.atlasAdditionalEvents.concat([
    {code:'H1A',year:1973,phase:'done',kind:'泳池落成',date:'1973',
      tc:'校刊記載泳池已竣工，當時尚待開放。',sc:'校刊记载泳池已竣工，当时尚待开放。',
      en:'The University Bulletin reported the pool complete, awaiting opening.',
      url:'https://www.iso.cuhk.edu.hk/images/publication/archive/bulletin/1973v9_08/pdf/bulletin_1973v9_08.pdf#page=3'},
    {code:'H1',year:2000,phase:'works',kind:'前地改建',date:'2000',
      tc:'范克廉樓前的停車場改為文化廣場。',sc:'范克廉楼前的停车场改为文化广场。',
      en:'The car park in front of the Benjamin Franklin Centre became the Cultural Square.',
      url:'https://www.iso.cuhk.edu.hk/images/publication/archive/newsletter/414/pdf/NSL414.pdf#page=9'},
    {code:'H3',year:1987,phase:'record',kind:'雕塑揭幕',date:'1987-12',
      tc:'朱銘的《門》在圖書館前揭幕，後改稱《仲門》。',sc:'朱铭的《门》在图书馆前揭幕，后改称《仲门》。',
      en:'Ju Ming’s sculpture was unveiled in the library square and later named Gate of Wisdom.',
      url:'https://www.lib.cuhk.edu.hk/en/libraries/ul/ul50/gallery-1980s/'}
  ]);
  const words={
    '泳池落成':['泳池落成','Pool completed'],'前地改建':['前地改建','Forecourt conversion'],'雕塑揭幕':['雕塑揭幕','Sculpture unveiled'],
    '宿舍落成':['宿舍落成','Hostel completed'],'重修及改建':['重修及改建','Renovation and conversion'],
    '改建完成':['改建完成','Conversion completed'],'天橋竣工':['天桥竣工','Footbridge completed'],
    '簽訂建築合約':['签订建筑合约','Construction contract signed'],'平頂禮':['平顶礼','Topping out'],
    '冠名典禮':['冠名典礼','Naming ceremony'],'維修':['维修','Repairs'],'加建':['加建','Addition'],
    '奠基':['奠基','Foundation stone laid'],'啟用':['启用','Opening'],'改建':['改建','Conversion'],
    '落成':['落成','Completion'],'翻新':['翻新','Renovation'],'命名':['命名','Naming'],
    '遷入':['迁入','Move-in'],'開幕':['开幕','Inauguration']
  };
  // New Asia's retrospective timeline lists 2003. The contemporary annual
  // report and a second college account document completion in 2002.
  const hall=records.b90,conflict=hall.events.find(e=>e[0]===2003&&e[1]==='落成');
  if(conflict&&hall.code==='N9'&&extra.some(e=>e.code==='N9'&&e.year===2002&&e.phase==='done')){
    conflict[1]='院史異文';
    conflict[2]='新亞院史列作2003年建成，與年報及書院通訊所載的2002年有別。2003年另有開幕紀錄。';
    conflict[5]='record';
    hall.phases.done=hall.phases.done.filter(y=>y!==2003);
    hall.phases.record.push(2003);hall.done='';hall.seen=2002;
    if(typeof atlasTranslations==='object'){
      atlasTranslations['zh-Hans'][conflict[1]]='院史异文';
      atlasTranslations.en[conflict[1]]='Conflicting date';
      atlasTranslations['zh-Hans'][conflict[2]]='新亚院史列作2003年建成，与年报及书院通讯所载的2002年有别。2003年另有开幕记录。';
      atlasTranslations.en[conflict[2]]='The college timeline gives 2003. The annual report and college newsletter give 2002. A separate inauguration is recorded in 2003.';
    }
  }
  const add=(list,x)=>{if(!list.includes(x))list.push(x)};
  for(const {code,year,phase,kind,tc,sc,en,url,date} of extra){
    const sites=atlasData.buildings.filter(b=>b.code===code);
    const r=records[sites[0]?.id];
    if(sites.length!==1||!r||r.aliasOf||!r.phases[phase])throw Error('Ambiguous archive event '+code);
    const rows=r.events??=[];
    if(rows.some(e=>e[0]===year&&e[1]===kind&&e[3]===url))throw Error('Repeated event '+code);
    rows.push([year,kind,tc,url,date,phase]);
    rows.sort((a,b)=>a[0]-b[0]||Number(b[5]==='done')-Number(a[5]==='done'));
    add(r.sources,url);
    const years=r.phases[phase];add(years,year);years.sort((a,b)=>a-b);
    r.gaps=r.gaps.filter(key=>key!==phase);
    if(['start','done','open','works'].includes(phase)){
      if(!r[phase])r[phase]=date;
      else if(!r[phase].includes(String(year)))r[phase]+=' / '+date;
      if(phase!=='works')r.basis='documented';
      else if(r.basis!=='documented')r.basis='partial';
    }
    if(phase==='done'||phase==='open'){
      const before=r.timelineYear;
      if(!before||year<before||year===before&&(phase==='done'||r.timelineBasis!=='done')){
        r.timelineBasis=phase;r.timelineYear=year;
      }
    }
    if(phase==='done'&&r.phases.map.length&&r.phases.map[0]<years[0])r.mapPredatesCompletion=true;
    if(typeof atlasTranslations==='object'){
      atlasTranslations.en[tc]=en;atlasTranslations['zh-Hans'][tc]=sc;
      const labels=words[kind];
      if(labels){atlasTranslations.en[kind]??=labels[1];atlasTranslations['zh-Hans'][kind]??=labels[0]}
    }
  }
  // An opening ceremony supports presence by the next map snapshot,
  // without supplying either a completion date or an inauguration-day survey.
  const pavilion=atlasData.buildings.find(b=>b.id==='cN7A');
  if(records.cN7A.events.some(e=>e[0]===2003&&e[1]==='開幕'))pavilion.states[2005]??='visible';
  const rows=Object.values(records).filter(r=>!r.aliasOf);
  meta.supplement=extra.length;
  meta.events=rows.reduce((sum,r)=>sum+(r.events?.length||0),0);
  meta.newEvents+=extra.length;
  meta.sourceCount=new Set(rows.flatMap(r=>r.sources)).size;
  meta.timelineCount=rows.filter(r=>r.timelineYear).length;
  for(const key of Object.keys(meta.phaseCount))meta.phaseCount[key]=rows.filter(r=>r.phases[key]?.length).length;
  for(const key of Object.keys(meta.counts))meta.counts[key]=rows.filter(r=>r.basis===key).length;
})();
