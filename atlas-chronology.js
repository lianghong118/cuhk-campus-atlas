// Curated supplements live outside the generated workbook. Facts are keyed
// to one site and one phase. Do not infer a building date from bridge works.
(()=>{
  'use strict';
  const {records,meta}=window.buildingEvidence;
  const extra=window.atlasAdditionalEvents.concat([
    {code:'XENG',year:2026,phase:'record',kind:'工程通告',date:'2026-12-09',
      tc:'校園發展處公布地下設施接駁安排。通告列明 2026 年 12 月 11 日至 2027 年 1 月 14 日，教研樓一座附近的崇基路有臨時交通安排。',
      sc:'校园发展处公布地下设施接驳安排。通告列明 2026 年 12 月 11 日至 2027 年 1 月 14 日，教研楼一座附近的崇基路有临时交通安排。',
      en:'The Campus Development Office announced temporary traffic arrangements on Chung Chi Road near Academic Building No. 1 for utility connections, from 11 December 2026 to 14 January 2027.',
      url:'https://www.cdo.cuhk.edu.hk/temporary-traffic-arrangement-at-chung-chi-road-near-academic-building-no-1/'},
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
    '工程通告':['工程通告','Works notice'],
    '泳池落成':['泳池落成','Pool completed'],'前地改建':['前地改建','Forecourt conversion'],'雕塑揭幕':['雕塑揭幕','Sculpture unveiled'],
    '加建完成':['加建完成','Addition completed'],'樓層交還':['楼层交还','Floor returned to the library'],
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
  // Reference sites only, digitised on 2026-12-14. XY uses atlasData.transform.
  // No measured entrances, dates, footprints or walk-network links are inferred.
  const campusPlan='https://www.na.cuhk.edu.hk/wp-content/uploads/2022/08/20170103-Location-of-Recycling-Facilities-in-CUHK-Campus.pdf#page=7';
  const referenceSites=[
    // CUHK's 2017 document reproduces an older site plan. Use its building
    // codes and symbols, not the red recycling station numbers.
    ['cH10B',853,1077,campusPlan],['cH10C',859,1050,campusPlan],
    ['cE6',1526,925,campusPlan],['cE7',1545,1214,campusPlan],
    ['cC13A',1167,1429,campusPlan],['cO1',1097,544,campusPlan],
    ['xpgh',796,305,'https://www.legco.gov.hk/yr2023/english/panels/ed/papers/edcb4-652-1-e.pdf#page=15'],
    ['xeng',890,1229,'https://www.legco.gov.hk/yr2024/english/panels/ed/papers/ed20240503cb4-520-4-e.pdf#page=27']
  ];
  for(const [id,x,y,url] of referenceSites){
    const b=atlasData.buildings.find(b=>b.id===id),r=records[id];
    if(!b||!r||b.point||b.figures.length||r.located)continue;
    const site=url===campusPlan?
      ['校方舊圖估位','校方旧图估位','Approximate site from an earlier CUHK map']:
      ['立法會工程圖估位','立法会工程图估位','Approximate project site from a LegCo plan'];
    const note=url===campusPlan?
      ['按中大 2017 年文件所載的 2013 年 11 月 12 日 D 版圖估位，現址及入口待核。','按中大 2017 年文件所载的 2013 年 11 月 12 日 D 版图估位，现址及入口待核。','Approximate position on the 12 November 2013 plan (revision D), reproduced by CUHK in 2017. Current site and entrance unverified.']:
      ['按工程圖估算項目位置，未標示竣工形態或入口。','按工程图估算项目位置，未标示竣工形态或入口。','The plan gives an approximate project site. Final form and entrances are unverified.'];
    b.point=[x,y];b.referenceSite=url;b.locationSource=site[0];
    r.located=true;r.note=note[0];
    if(!r.sources.includes(url))r.sources.push(url);
    if(typeof atlasTranslations==='object')for(const [tc,sc,en] of [site,note]){
      atlasTranslations['zh-Hans'][tc]=sc;atlasTranslations.en[tc]=en;
    }
  }
  const rows=Object.values(records).filter(r=>!r.aliasOf);
  meta.supplement=extra.length;
  meta.events=rows.reduce((sum,r)=>sum+(r.events?.length||0),0);
  meta.newEvents+=extra.length;
  meta.sourceCount=new Set(rows.flatMap(r=>r.sources)).size;
  meta.timelineCount=rows.filter(r=>r.timelineYear).length;
  for(const key of Object.keys(meta.phaseCount))meta.phaseCount[key]=rows.filter(r=>r.phases[key]?.length).length;
  for(const key of Object.keys(meta.counts))meta.counts[key]=rows.filter(r=>r.basis===key).length;
})();
