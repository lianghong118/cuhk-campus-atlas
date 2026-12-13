// A read-only view of the map's directory, dated evidence and access sources.
// Construct on demand, after the walk and interface scripts have loaded.
function atlasCatalogue(lang){
  'use strict';
  const tr=(tc,sc,en)=>lang==='en'?en:lang==='zh-Hans'?sc:tc;
  const translate=text=>atlasTranslations[lang]?.[text]??text;
  const records=window.buildingEvidence.records,refs=window.atlasAccess;
  const key=text=>String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const index=[];
  const all=atlasData.buildings.map(b=>{
    // H4 is shared. The ICS abbreviation and side door are documented
    // specifically for the Institute (b7), not the Art Museum (b8).
    const {id,code}=b,site=buildingNameRecord.byId.get(id),r=records[id];
    const names=[site.zh,site.hans||site.zh,site.en];
    const byCode=code!=='H4'||id==='b7';
    const abbreviations=byCode?placeAliases[code]||[]:[];
    const aliases=abbreviations.map(row=>row[0]);
    const notes=[],links=new Map();
    function cite(url,label){
      if(links.has(url))return url;
      let u;
      try{u=new URL(url)}catch{return null}
      if(u.protocol!=='https:')return null;
      const source=u.hostname+(u.hash.startsWith('#page=')?' · p. '+u.hash.slice(6):'');
      if(!label&&u.pathname.endsWith('/cuhk-campus-map.html'))label=tr('校園地圖','校园地图','Campus map');
      if(!label&&u.pathname.endsWith('/cdo/bldgdir.htm'))label=tr('校園發展處名錄','校园发展处名录','CDO directory');
      links.set(url,{url,label:label?label+' · '+source:source});
      return url;
    }
    const mapYear=r.map?.[0]??null;
    if(mapYear)cite(r.map[1],tr('校圖首見','校图首见','First map record')+' · '+mapYear);
    if(r.mapPredatesCompletion)notes.push(tr('校圖早於文獻記載的落成年份。','校图早于文献记载的落成年份。','The map predates the documented completion year.'));
    if(r.editionPending)cite(r.editionPending[1],tr('校圖版次待核','校图版次待核','Map edition unverified'));
    if(!r.located)notes.push(tr('位置待核。','位置待核。','Location unverified.'));
    else if(r.note&&r.code.includes(' / ')){
      notes.push(tr(r.code+' 沿用同址紀錄，編號和名稱對應待核。',r.code+' 沿用同址记录，编号和名称对应待核。',r.code+' share a site record. The correspondence of codes and names is unconfirmed.'));
    }else if(r.note)notes.push(translate(r.note));
    if(!/[\u3400-\u9fff]/.test(site.zh))notes.push(tr('名錄只有英文名稱。','名录只有英文名称。','Only an English name is recorded.'));
    if(code==='H4')notes.push(tr('中國文化研究所和文物館共用 H4 編號。','中国文化研究所和文物馆共用 H4 编号。','The Institute of Chinese Studies and the Art Museum share code H4.'));
    if(code==='H18'||code==='IH5')notes.push(tr('校圖將 H18 列作職工宿舍第一座，與名錄有別。','校图将 H18 列作职工宿舍第一座，与名录有别。','The campus map labels H18 as Minor Staff Quarters 1, unlike the directory.'));
    if(code==='H40'||code==='E13')notes.push(tr('H40 與 E13 同名，位置不同。','H40 与 E13 同名，位置不同。','H40 and E13 share a name at different sites.'));
    if(code==='H5')notes.push(tr('校圖作「羅桂祥館」，開幕新聞稿作「羅桂祥閣」。','校图作「罗桂祥馆」，开幕新闻稿作「罗桂祥阁」。','The campus map lists the Lo Kwee Seong Pavilion under the Art Museum.'));
    if(code==='H32')notes.push(tr('手繪路網標示 G/F 只入，現場通行方向待核。','手绘路网标示 G/F 只进，现场通行方向待核。','The drawn route lists G/F as entry only. Direction on site unverified.'));
    // A single article may document several phases, even decades apart.
    const dates=new Map();
    for(const [year,,,url] of r.events||[]){
      if(!dates.has(url))dates.set(url,[]);
      dates.get(url).push(year);
    }
    const events=(r.events||[]).map(([year,kind,text,url,date,phase])=>{
      const label=translate(kind);
      const stamp=String(date||year).replace(/^(\d+) 夏季$/,tr('$1 夏季','$1 夏季','Summer $1'))
        .replace('（入住）',tr('（入住）','（入住）',' (move-in)'));
      const years=dates.get(url);
      const caption=years.length===1?year+' · '+label:[...new Set(years)].join(' / ');
      return {year,label,detail:translate(text),date:stamp,phase:phase||null,url:cite(url,caption)};
    });
    const rows=byCode?refs.buildings[code]||[]:[];
    const access=rows.map(row=>(row.floor==='—'?'':row.floor+' · ')+tr(row.tc,row.sc,row.en));
    const accessUrls=rows.map(row=>{
      const source=refs.sources[row.source];
      return cite(source.url,source.title);
    });
    for(const [, ...sources] of abbreviations){
      for(const source of sources)cite(placeAliasSources[source],tr('校方簡稱','校方简称','Official abbreviation')+' · '+(source==='gs'?'GS':'CUHK'));
    }
    if(site.src==='map')cite(placeAliasSources.map,tr('校圖名錄','校图名录','Campus map directory'));
    for(const url of r.sources)cite(url);
    const record={id,code,name:tr(...names),names,aliases,events,access,accessUrls,
      mapYear,located:r.located,notes,sources:[...links.values()]};
    // Search also includes former names from the map, without relabelling
    // the building or treating a former address as a new destination.
    const other=(b.aliases||[]).flatMap(x=>[x,atlasTranslations['zh-Hans'][x]||x]);
    const terms=[...new Set([...aliases,...names,...other].map(key))];
    index.push({record,code:key(code),terms});
    return record;
  });
  function search(query=''){
    const raw=String(query??'').trim();
    if(!raw)return all.slice();
    const q=key(raw);
    if(!q)return [];
    const parts=raw.split(/\s+/).map(key).filter(Boolean);
    const hits=[];
    for(const {record,code,terms} of index){
      const score=code===q?0:terms.includes(q)?1:code.startsWith(q)?2:
        terms.some(s=>s.startsWith(q))?3:terms.some(s=>s.includes(q))?4:
        parts.length>1&&parts.every(p=>code===p||terms.some(s=>s.includes(p)))?5:-1;
      if(score>=0)hits.push({score,record});
    }
    return hits.sort((a,b)=>a.score-b.score).map(hit=>hit.record);
  }
  return {all,search};
}
