// Exercise the public archives offline, using the same script order as index.html.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({URL});
ctx.window=ctx;
for(const name of ['atlas-data','building-names','translations','building-stories','building-evidence',
  'building-additions','atlas-chronology','place-aliases','access-reference','atlas-catalogue']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',name+'.js'),'utf8'),ctx,{filename:name+'.js'});
}
vm.runInContext('registerBuildingNames(atlasTranslations)',ctx);
const {records,meta}=ctx.buildingEvidence,refs=ctx.atlasAccess;
const before=JSON.stringify([records,refs]);
for(const lang of ['zh-Hant','zh-Hans','en']){
  const {all,search}=ctx.atlasCatalogue(lang);
  assert.equal(all.length,Object.keys(records).length);
  assert.equal(new Set(all.map(r=>r.id)).size,all.length);
  assert.equal(all.flatMap(r=>r.events).length,meta.events);
  assert.equal(all.flatMap(r=>r.access).length,Object.values(refs.buildings).flat().length);
  assert.equal(all.filter(r=>r.access.length).length,Object.keys(refs.buildings).length);
  assert.equal(search('  ').length,all.length);
  assert.equal(search('(^*)').length,0);
  for(const row of all){
    const data=records[row.id],site=ctx.buildingNameRecord.byId.get(row.id);
    assert.equal(row.name,lang==='en'?site.en:lang==='zh-Hans'?(site.hans||site.zh):site.zh);
    assert.equal(row.located,data.located);
    assert.equal(row.mapYear,data.map?.[0]??null);
    if(!row.located||data.mapPredatesCompletion||data.aliasOf)assert(row.notes.length,row.code);
    const urls=new Set(row.sources.map(s=>s.url));
    assert.equal(urls.size,row.sources.length);
    for(const {label,url} of row.sources){
      assert(label.trim()&&!label.includes('undefined'));
      assert.equal(new URL(url).protocol,'https:');
    }
    for(const source of data.sources)assert(urls.has(source));
    if(data.map)assert(urls.has(data.map[1]));
    for(const [i,ev] of row.events.entries()){
      const raw=data.events[i];
      assert.equal(ev.year,raw[0]);
      assert.equal(ev.url,raw[3]);
      assert(ev.label&&ev.detail&&urls.has(ev.url));
      if(i)assert(row.events[i-1].year<=ev.year);
    }
    assert.equal(row.access.length,row.accessUrls.length);
    for(const [i,url] of row.accessUrls.entries()){
      const rec=refs.buildings[row.code][i];
      assert.equal(url,refs.sources[rec.source].url);
      assert(urls.has(url));
      assert(row.access[i].includes(rec[lang==='en'?'en':lang==='zh-Hans'?'sc':'tc']));
    }
    for(const term of [row.code,...row.names,...row.aliases])assert(search(term).includes(row),term);
    if(lang==='en'){
      const lines=[row.name,...row.notes,...row.access,...row.events.flatMap(x=>[x.date,x.label,x.detail])];
      for(const line of lines)assert(!/\p{Script=Han}/u.test(line),line);
    }
  }
  const top=q=>search(q)[0];
  for(const query of ['CML','c.m.l.','Ｎ３','钱穆图书馆','錢穆圖書館','Chien Mu Library','N3 Library']){
    assert.equal(top(query).code,'N3',query);
  }
  for(const [q,code] of [['YIA','C39A'],['ERB','H32'],['H3','H3'],['U11 宿舍','U11'],['Minor Staff Quarters 1','H18']]){
    assert.equal(top(q).code,code);
  }
  const institute=top('ICS'),museum=search('H4').find(r=>r.id==='b8');
  assert.equal(institute.id,'b7');
  assert(institute.access.some(s=>s.includes('LG/F')));
  assert(!museum.aliases.includes('ICS')&&!museum.access.some(s=>s.includes('ICS')));
  assert(top('U11').access.some(s=>s.includes('10/F')));
  assert(top('U11').access.some(s=>s.includes('G/F')));
  assert(!top('H34').access.some(s=>/^\w+\/F/.test(s)));
  assert.equal(top('N3').mapYear,1977);
  assert(top('N3').events.some(ev=>ev.year===1994&&ev.phase==='works'));
  const c11=top('C11').events;
  for(const [year,phase] of [[1991,'works'],[1992,'works'],[1994,'record'],[2005,'works']]){
    const event=c11.find(e=>e.year===year&&e.phase===phase);
    assert(event?.url.includes('/libraries/ccl/ccl50/'));
    assert(!c11.some(e=>e.year===year&&e.phase==='done'));
    if(lang==='en')assert(!/[\u3400-\u9fff]/u.test(event.label+event.detail));
  }
  assert(top('N9').events.some(ev=>ev.year===2002&&ev.phase==='done'));
  assert(top('N9').events.some(ev=>ev.year===2003&&ev.phase==='record'));
  assert(!top('N9').events.some(ev=>ev.year===2003&&ev.phase==='done'));
  for(const code of ['H10B','H10C','E6','E7','C13A','O1','XPGH','XENG']){
    const r=top(code),b=vm.runInContext('atlasData.buildings',ctx).find(b=>b.id===r.id);
    assert(r.located&&r.notes.length&&r.sources.some(s=>s.url===b.referenceSite),code);
    assert(b.point?.length===2&&b.point.every(Number.isFinite)&&!b.figures.length,code);
    assert(!r.access.length,code);
  }
  assert(top('XENG').events.some(e=>e.year===2026&&e.phase==='record'&&e.url.includes('temporary-traffic')));
  const unknown=top('O2');
  assert(!unknown.events.length&&!unknown.located&&!unknown.mapYear&&!unknown.access.length);
  console.log(lang,all.length,'records,',all.filter(r=>r.located).length,'located,',
    all.flatMap(r=>r.events).length,'events,',all.flatMap(r=>r.access).length,'access references');
}
assert.equal(JSON.stringify([records,refs]),before);
console.log('PASS catalogue');
