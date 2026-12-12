// Offline data checks only. No browser, build step or network calls.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({window:{}});
for(const file of ['building-names.js','access-reference.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx,{filename:file});
}
const {sources,buildings}=ctx.window.atlasAccess;
const codes=new Set(ctx.buildingNameRecord.rows.map(r=>r.code));
const rows=Object.values(buildings).flat();
const fields=(o,keys)=>{
  assert.deepEqual(Object.keys(o).sort(),keys.sort());
  for(const k of keys){
    assert.equal(typeof o[k],'string');
    assert.ok(o[k].trim() && o[k].trim()===o[k],k);
  }
};
for(const [key,source] of Object.entries(sources)){
  fields(source,['url','title']);
  const url=new URL(source.url);
  assert.equal(url.protocol,'https:');
  assert.match(url.hostname,/(^|\.)cuhk\.edu\.hk$/);
  assert.ok(rows.some(r=>r.source===key),key);
}
for(const [code,list] of Object.entries(buildings)){
  assert.ok(codes.has(code),code);
  assert.ok(Array.isArray(list) && list.length,code);
  assert.equal(new Set(list.map(r=>JSON.stringify(r))).size,list.length,code);
  for(const row of list){
    fields(row,['floor','tc','sc','en','source']);
    assert.ok(Object.hasOwn(sources,row.source),code);
    assert.match(row.floor,/^(?:—|Level 1|(?:G|R|B|LG1?|UG|\d+)\/F)$/);
    for(const lang of ['tc','sc'])assert.match(row[lang],/\p{Script=Han}/u);
    assert.match(row.en,/[a-z]/i);
  }
}
function has(code,source,floor,pattern=/.+/){
  assert.ok(buildings[code]?.some(r=>r.source===source && r.floor===floor && pattern.test(r.en)),
    [code,source,floor,pattern].join(' '));
}
for(const floor of ['G/F','4/F'])has('C38','lower',floor);
for(const floor of ['LG1/F','G/F','R/F'])has('H24','central',floor);
for(const floor of ['G/F','9/F'])has('H32','central',floor);
has('H25','cse','5/F',/footbridge/i);
has('H23A','walks','3/F',/footbridge/i);
has('C3','lower','1/F',/Sino Building 3\/F/);
has('C3C','lower','UG/F',/LG\/F.*Wong Foo Yuan.*Sino/);
has('C39C','lower','G/F');
has('C30','lower','G/F');
has('H17B','central','G/F');
assert.ok(!buildings.PGH2?.some(r=>r.source==='central'));
assert.ok(!buildings.PGH3?.some(r=>r.source==='lower'));
for(const code of ['H4','H11','H27'])has(code,'central',code==='H27'?'G/F':'LG/F',/wheelchair/i);
has('H21','lower','G/F',/wheelchair/);
has('H30','newAsia','7/F',/New Asia/);
has('H30','oldWalks','8/F',/differs/);
for(const code of ['C41A','C41B'])has(code,'bridge','—',/unverified/);
has('U11','hostel','10/F',/bridge/);
has('YS1','upper','UG/F',/East Wing/);
for(const code of ['S1','S2','S6','S8'])assert.ok(buildings[code].some(r=>r.en.includes('Block unspecified')));
console.log('PASS',Object.keys(buildings).length,'campus codes,',rows.length,'trilingual records,',Object.keys(sources).length,'CUHK references');
