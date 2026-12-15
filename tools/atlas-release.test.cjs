// Offline integrity test for the production geometry, chronology and script order.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),{gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f)),text=f=>read(f).toString();
const html=text('index.html'),files=require('./pack-page.cjs')(true);
for(const name of files)new vm.Script(text(name),{filename:name});
for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
for(const [a,b] of [['atlas-blender','atlas-3d-layer'],['building-evidence','building-story'],['route-playback','walk-rehearsal']]){
  assert(files.indexOf(a+'.js')>=0&&files.indexOf(a+'.js')<files.indexOf(b+'.js'));
}
const preview=JSON.parse(text('stream/mips/index.json'));
assert(html.includes('mips/'+preview.first.file));
assert(files.indexOf('atlas-growth.js')>files.indexOf('atlas-experience.js'));
assert(files.includes('access-reference.js')&&files.indexOf('access-reference.js')<files.indexOf('atlas-experience.js'));
const data={window:{}};
vm.runInNewContext(['atlas-data.js','translations.js','building-stories.js','building-evidence.js','building-additions.js','atlas-chronology.js'].map(text).join('\n')+'\nthis.buildings=atlasData.buildings;this.stories=buildingStories.records',data);
const {records,meta}=data.window.buildingEvidence;
assert.equal(Object.keys(records).length,data.buildings.length);
let verifiedDates=0,events=0;
for(const {id} of data.buildings){
  const record=records[id];
  assert(record&&record===data.stories[id],id);
  assert(record.sources.length,id);
  for(const u of [...record.sources,...(record.events||[]).map(e=>e[3])]){
    const url=new URL(u);
    assert(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password,id);
  }
  for(const key of ['start','construction','done','open','works','map']){
    const years=record.phases[key];
    assert(years.every(y=>Number.isInteger(y)&&y>1800&&y<=2026),id);
    assert.equal(record.gaps.includes(key),years.length===0,id);
  }
  if(record.aliasOf)continue;
  if(record.phases.done.length)verifiedDates++;
  events+=(record.events||[]).length;
}
assert.equal(events,meta.events);
assert.equal(events,246+meta.supplement);
assert.equal(meta.phaseCount.done,verifiedDates);
assert(records.b84.phases.works.includes(1994)&&!records.b84.phases.done.includes(1994));
assert(records.cS7.phases.done.includes(2026));
assert.equal(records.b90.phases.done.join(','),'2002');
assert(records.b90.phases.ceremony.includes(2003)&&records.b90.events.some(e=>e[1]==='院史異文'));
assert(records.b89.phases.works.includes(2002)&&!records.b89.phases.done.includes(2002));
assert(records.xmtrn.phases.open.includes(2012)&&records.xmtrn.phases.map[0]===2015);
assert(!records.b80.phases.done.includes(2002));
for(const e of data.window.atlasAdditionalEvents){
  assert(e.tc&&e.sc&&e.en&&String(e.date).startsWith(e.year));
  const owner=data.buildings.find(b=>b.code===e.code);
  assert(records[owner.id].phases[e.phase].includes(e.year));
}
const chapters=[...text('atlas-growth.js').matchAll(/\[(\d{4}),(\d{4}),'([A-Z0-9]+)',/g)];
assert.equal(chapters.length,16);
for(const [,start,end,code] of chapters){
  const b=data.buildings.find(b=>b.code===code);
  assert(b?.states[end]&&records[b.id].events.some(([y,,note,url])=>y>+start&&y<=+end&&url&&note),code);
}
assert(records.b32.phases.done.includes(2008)&&records.b32.phases.open.includes(2009));
assert(records.b173.phases.done.includes(2018)&&records.b173.phases.ceremony.includes(2019));
assert(!records.b78.phases.done.includes(1972));
console.log(meta.ids,'entries,',meta.units,'units,',events,'events,',verifiedDates,'with a documented completion');
const manifest=JSON.parse(text('blender/native/manifest.json')),region=JSON.parse(text('stream/film.json'));
assert.equal(region.cameras.length,6);
assert.equal(manifest.sourceSHA256,region.sourceSHA256);
for(const c of region.cameras)assert([...c.eye,...c.target,c.fovRad].every(Number.isFinite)&&c.fovRad>0);
for(const m of manifest.groups){
  const gz=read('blender/'+m.file),raw=gunzipSync(gz);
  assert.equal(gz.length,m.compressedBytes);assert.equal(raw.length,m.bytes);
  assert.equal(raw.length,m.vertices*20);assert.equal(m.vertices,m.triangles*3);
  assert.equal(createHash('sha256').update(gz).digest('hex'),m.sha256);
  for(let i=0;i<raw.length;i+=20)for(let j=0;j<12;j+=4)assert(Number.isFinite(raw.readFloatLE(i+j)));
  assert.equal(m.triangles,m.sourceTriangles);
  const stream=read('blender/'+m.normals.file),normals=gunzipSync(stream);
  assert.equal(createHash('sha256').update(stream).digest('hex'),m.normals.sha256);
  assert.equal(normals.length,m.vertices*12);
  console.log(m.id,m.triangles,'triangles');
}
// Photo dates are not new map snapshots. Open the institution's page, never
// treat a reference image as period geometry or a modern texture as evidence.
const context={};
vm.runInNewContext(text('atlas-rephoto.js'),context);
const dates=vm.runInNewContext(text('atlas-data.js')+'; atlasData.snapshots.map(s=>s[0])');
for(const locale of ['zh-Hant','zh-Hans','en']){
  const photos=context.atlasRephotos(locale);
  const archiveCodes=data.buildings.filter(b=>context.atlasExteriorSources(b.code,locale).length).map(b=>b.code);
  assert.equal(new Set(archiveCodes).size,12);
  for(const code of archiveCodes){
    const links=context.atlasExteriorSources(code,locale);
    assert.equal(new Set(links.map(r=>r[1])).size,links.length);
    for(const [name,url] of links){
      const u=new URL(url);
      assert(name&&u.protocol==='https:'&&u.hostname.endsWith('.cuhk.edu.hk'));
    }
  }
  assert.equal(new Set(photos.map(p=>p.code)).size,photos.length);
  for(const p of photos){
    const owner=data.buildings.find(b=>b.code===p.code);
    assert(owner&&owner.states[p.to]&&dates.includes(p.from)&&dates.includes(p.to)&&p.from<p.to);
    assert(p.title&&p.caption&&p.source&&p.uncertainty);
    assert(p.view.length===5&&p.view.every(Number.isFinite));
    for(const href of [p.url,p.afterUrl]){
      const u=new URL(href);
      assert(u.protocol==='https:'&&u.hostname.endsWith('.cuhk.edu.hk')&&!u.username&&!u.password);
    }
  }
  const mall=photos.find(p=>p.code==='H7'),library=photos.find(p=>p.code==='N3');
  assert(mall.from===1973&&mall.caption.includes('1975')&&mall.caption.includes('1973')&&mall.to===2012);
  assert(library.from===1973&&library.to===1994&&library.uncertainty);
}
for(const name of ['atlas-desk.js','atlas-register.js','atlas-catalogue.js','atlas-rephoto.js'])assert(files.includes(name));
assert(files.indexOf('atlas-desk.js')>files.indexOf('atlas-growth.js'));
assert(files.indexOf('atlas-register.js')>files.indexOf('atlas-catalogue.js'));
console.log('Photo viewpoints, corresponding snapshots and linked sources OK');
