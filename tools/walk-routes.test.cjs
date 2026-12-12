// Run with node tools/walk-routes.test.cjs. No web server, npm packages or browser data required.
const {readFileSync}=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname.endsWith('tools')?path.resolve(__dirname,'..'):process.cwd();
const read=f=>readFileSync(path.join(root,f),'utf8');
function runTest(net,source) {
  const html=read('index.html');
  const block=(start,end)=>{
    const i=html.indexOf(start),j=html.indexOf(end,i+start.length);
    assert(i>=0&&j>i,'Missing app initialisation: '+start);
    return html.slice(i,j);
  };
  const init=[
    ...['atlas-data.js','terrain-dtm.js','osm-context.js','shortcut-data.js'].map(read),
    block('const newShortcut=', 'const snapshots='),
    'const buildings=atlasData.buildings,[mapWidth,mapHeight]=atlasData.bounds;',
    block('const routes = [','const canvas ='),
    block('const clamp =', 'const mesh=[]'),
    block('function densify(', 'const nurseryBasemap='),
    block('const baseShift=', 'const verticalExaggeration='),
    ...['building-names.js','translations.js','place-aliases.js'].map(read),
    `const verticalExaggeration=1.15,localStorage={getItem(){return null;}};
    let language='zh-Hant',view={};
    class Element {
      constructor(){this.children=[];this.dataset={};this.style={};this.classList={toggle(){}};}
      setAttribute(k,v){this[k]=v;}
      removeAttribute(k){delete this[k];}
      addEventListener(){}
      focus(){}
      blur(){}
      closest(){return this;}
      append(...nodes){this.children.push(...nodes);}
      replaceChildren(...nodes){this.children=nodes;}
    }
    class Option {constructor(text,value){this.text=text;this.value=value;}}
    const elements=new Map(),document={createElement:()=>new Element(),createTextNode:s=>s};
    const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
    function redraw(){} function resetRoutePlayback(){} function syncPlaybackControls(){}`,
    block('const t=(value,...args)=>','const staticText='),
    block('const collator=new Intl.Collator(', 'const ticks=snapshots.map('),
    ...['engineering-link.js','walk-geometry.js','walk-network.js','drawn-network.js','walk-for-green.js','yasumoto-passage.js','walk-planner.js','walk-search.js','walk-guidance.js'].map(read),
    `function pick(code){
      const b=plannerPlaces.find(p=>p.code===code);
      if(!b)throw new Error('Unknown building '+code);
      return plannerBuildingPick(b);
    }
    const rideText=t=>t.points.filter(isTransfer).map(p=>p.code+' '+p.from+'→'+p.to).join(' ');
    function testPair(start,end) {
      const a=pick(start),b=pick(end),base=outdoorTrip(a.snap,b.snap);
      return base?routeOptions(a,b,base):[];
    }`,
    read('route-playback.js').split('function syncPlaybackControls(')[0],source
  ];
  vm.runInNewContext(init.join('\n'),{assert,console,window:{},structuredClone,URLSearchParams,location:{search:'?net='+net}},{filename:'walk-runtime-'+net+'.js'});
}
// Execute the actual graph and projection sampler, not a second routing implementation.
for(const mode of ['proposed','raw','osm'])runTest(mode,`
  const finite=p=>p.slice(0,3).every(Number.isFinite);
  const check=t=>{
    assert(t&&t.points.length>1);
    const rows=playbackSteps(t.points),riders=t.points.filter(isTransfer);
    assert(rows.length);
    assert.equal(rows.filter(r=>r.transfer).length,riders.length);
    for(const s of rows){
      assert(finite(s.a)&&finite(s.b)&&s.start<s.end);
      if(s.transfer)assert.equal(s.b[2]<s.a[2],s.transfer.down);
    }
    const summary=walkSummary(t.points);
    assert(Number.isFinite(summary.minutes)&&summary.lifts===riders.length);
    assert(tripGuidance(t).every(s=>typeof s==='string'&&!/undefined|NaN/.test(s)));
  };
  assert.equal(drawnNetwork.sha256,'a46b285ee2759e0e');
  for(const [i,adj] of adjacency.entries())for(const e of adj){
    assert(e.to>=0&&e.to<netPoints.length&&Number.isFinite(e.cost)&&e.cost>=0);
    if(e.kind==='lift'&&usingDrawn){
      const a=netPoints[i],b=netPoints[e.to];
      assert(a.drawnLift===b.drawnLift&&a.floor!==b.floor&&a.portRole!=='out'&&b.portRole!=='in');
    }
  }
  assert(!walkEntrances.has('H34'));
  assert.equal(walkEntrances.size,usingDrawn?8:0);
  assert.equal(placeEntries().filter(e=>e.kind==='door').length,usingDrawn?18:0);
  if(usingDrawn){
    let rides=0,blocked=0;
    for(const [code,doors] of walkEntrances){
      const b=pick(code).b;
      assert(doors.length>=2);
      for(const a of doors){
        const start=plannerBuildingPick(b,a),stop=liftByCode(code).stops.find(s=>s.floor===a.floor);
        assert.deepEqual([start.point.x,start.point.y],[...stop.door]);
        assert.notDeepEqual([...stop.door],b.point);
        assert.equal(searchPlaces(code+' '+a.floor)[0].e.port,a);
        for(const z of doors){
          if(a===z)continue;
          const end=plannerBuildingPick(b,z),t=outdoorTrip(start.snap,end.snap);
          if(a.role==='out'||z.role==='in'){
            assert.equal(t,null);blocked++;continue;
          }
          check(t);rides++;
          assert.equal(rideText(t),code+' '+a.floor+'→'+z.floor);
          assert.equal(t.points.length,3);
          assert.equal(distance(t.points[0],start.point)+distance(t.points.at(-1),end.point),0);
          assert(!outdoorTrip(start.snap,end.snap,{noLift:true}));
          assert.equal(routeOptions(start,end,t).length,1);
          assert(tripGuidance(t).some(s=>s.includes(a.floor)&&s.includes(z.floor)));
        }
      }
    }
    assert.equal(rides,22);assert.equal(blocked,2);
    console.log(netMode,rides,'indoor rides,',blocked,'entry-only returns blocked');
    assert.equal(searchPlaces('陈震夏宿舍 10楼')[0].e.port.floor,'10/F');
    assert.equal(searchPlaces('ERB 9F')[0].e.port.floor,'9/F');
    pointMode=true;
    const choose=(i,term)=>choosePlace(i,searchPlaces(term)[0].e);
    for(const locale of ['zh-Hant','zh-Hans','en']){
      language=locale;
      $('pick-reset').onclick();
      choose(0,'U11');choose(1,'Chan Chun Ha Hostel 10/F');
      assert.equal(rideText(trip),'U11 G/F→10/F');
      assert.equal(doorControls[0].select.children.length,2);
      assert(!doorControls[0].box.hidden&&doorControls[0].note.textContent);
      if(locale==='en')assert(!/[一-龥]/.test([doorControls[0].note.textContent,...tripGuidance(trip)].join(' ')));
      $('pick-swap').onclick();
      assert.equal(rideText(trip),'U11 10/F→G/F');
      assert.equal(doorControls[0].select.value,picks[0].port.id);
      choose(0,'ERB G/F');choose(1,'H32 9/F');
      assert.equal(rideText(trip),'H32 G/F→9/F');
      $('pick-swap').onclick();
      assert(!trip&&tripGap.oneWay&&!tripOptions.length);
      assert($('pick-status').textContent.includes(['只入','只进','entry only'][['zh-Hant','zh-Hans','en'].indexOf(locale)]));
      const select=doorControls[1].select;
      select.value=walkEntrances.get('H32').find(p=>p.floor==='4/F').id;
      select.onchange();
      assert.equal(rideText(trip),'H32 9/F→4/F');
      choose(0,'H34');
      assert(doorControls[0].select.hidden&&!picks[0].port&&doorControls[0].note.textContent);
    }
    $('pick-reset').onclick();assert(doorControls.every(c=>c.box.hidden));
    pointMode=false;language='zh-Hant';
  }
  const abc=[['XMTRN','H3'],['H3','XMTRN'],['XMTRN','N7A'],['H3','XUCWT'],['H32','H25'],['H1','H3'],['U11','U5']];
  let n=0;
  for(const [a,b] of abc)for(const o of testPair(a,b)){
    if(!o.trip)continue;
    check(o.trip);n++;
    if(o.id==='foot')assert(!o.trip.points.some(isTransfer));
  }
  if(netMode==='raw')assert.equal(reverseClassRides[0].to,'LG/F');
  if(netMode==='osm'){
    for(const [a,b] of [['XMTRN','H24'],['H3','XUCWT'],['H1','H3'],['H32','H25']]){
      const t=curatedTrip(pick(a).b,pick(b).b);
      assert(t&&t.type==='guide');check(t);
    }
  }
  if(netMode==='proposed'){
    // Exhaust the directed door pairs and independently route both ways
    // between the station and each door. Check real samples, not just length.
    const doors=placeEntries().filter(e=>e.kind==='door').map(e=>plannerBuildingPick(e.b,e.port));
    const station=pick('XMTRN');
    let count=0;
    for(const a of [...doors,station])for(const b of [...doors,station]){
      if(a===b)continue;
      const route=outdoorTrip(a.snap,b.snap);
      if(a.port?.code==='H32'&&b.port?.code==='H32'&&b.port.floor==='G/F'){
        assert.equal(route,null);continue;
      }
      check(route);count++;
      for(const o of routeOptions(a,b,route)){
        if(!o.trip)continue;
        if(a.port)assert.equal(distance(o.trip.points[0],a.point),0);
        if(b.port)assert.equal(distance(o.trip.points.at(-1),b.point),0);
        for(const lift of o.trip.points.filter(isTransfer)){
          assert(lift.entry.role!=='out'&&lift.exit.role!=='in');
          assert.notEqual(lift.code,'H34');
        }
      }
    }
    assert.equal(count,340);
    console.log(count,'directed door and station routes sampled');
    assert.equal(searchPlaces('陳震夏宿舍 · 和聲書院側 G/F 入口')[0].e.port.floor,'G/F');
    assert.equal(searchPlaces('陳橋')[0].e.link.id,'chan-bridge');
    assert(!searchPlaces('H32 11/F').some(r=>r.e.port));
    assert.equal(testPair('U11','U5')[0].trip.points.find(isTransfer).to,'10/F');
    assert.equal(testPair('U5','U11')[0].trip.points.find(isTransfer).to,'G/F');
    const up=testPair('XMTRN','H3'),demo=up[0].trip;
    assert(demo.classDemo&&demo.shortLibraryJoin&&demo.proposed===1);
    assert.equal(rideText(demo),'C38 G/F→4/F C41B LG5/F→LG1/F H32 G/F→9/F H24 LG1/F→R/F');
    assert(demo.pondPavement&&demo.points.some(p=>p.deck==='pwl-approach'&&p.absolute));
    for(const code of ['XMTRN','XMTRW']){
      const out=testPair(code,'C11')[0].trip,back=testPair('C11',code)[0].trip;
      check(out);check(back);assert(out.pondPavement&&back.pondPavement);
      assert(Math.abs(out.length-back.length)<.01);
      assert(out.points.some(p=>p.pavementWay===923320395));
      if(code==='XMTRN'){
        assert(out.points.some(p=>p.pavementWay===923320387));
        assert.equal(out.points.filter(p=>p.sidewalkEstimate).length,6);
      }
    }
    assert(demo.points.some(p=>p.deck==='mall-join'));
    assert.equal(reverseClassRides[0].to,'LG1/F');
    const down=testPair('H3','XMTRN');
    assert(down[0].trip&&down.some(o=>o.id==='class'&&!o.trip&&o.missing[0].includes('只入')));
    assert(!down.some(o=>o.trip?.points.some(p=>p.code==='H32'&&p.to==='G/F')));
    const na=testPair('XMTRN','N7A');
    assert(na.some(o=>o.trip?.yasumoto==='escalators')&&na.some(o=>o.trip?.yasumoto==='stairs'));
    for(const [a,b,code,deck,z] of [
      ['13674323065','2385966451','U11','U11',142.89],
      ['10026093827','14080034298','H32','engineering',87.61],
      ['2389077300','2275708282','H23A','lee',125.4],
      ['13233153897','13674323070','H30','H30',134.35],
      ['4426450236','2231893464','C34B','C34B',73.429]]){
      const t=outdoorTrip(anchorSnap(a),anchorSnap(b));check(t);
      const p=t.points.find(isTransfer);
      assert(p.code===code&&!p.down&&Math.abs(p.z[1]-walkAtMpd(z))<.005);
      if(code==='U11'||code==='H32'||code==='H23A')assert(t.points.some(p=>p.incoming==='bridge'&&p.deck===deck));
      if(code!=='H32'){
        const reverse=outdoorTrip(anchorSnap(b),anchorSnap(a));check(reverse);
        assert(reverse.points.some(p=>p.code===code&&p.down&&isTransfer(p)));
      }
      const inv=reverseWalk(t.points).find(isTransfer);
      assert(inv.entry===p.exit&&inv.exit===p.entry&&inv.z[1]===p.z[0]&&inv.z[0]===p.z[1]);
      console.log(code,rideText(t),Math.round(t.length)+' m');
    }
    assert(activeNetwork.ways.some(w=>w[0]===209&&w[4]===2&&w[3][1]===1061));
    assert.equal(drawnNetwork.proposed.ways.length,218);
    assert.equal(drawnNetwork.proposed.points[1824][0],599.82);
    assert(!liftByCode('H34').stops.length);
    let reached=0,unsnapped=0;
    const origin=pick('XMTRN').snap,a8=pick('A8').snap;
    assert.equal(outdoorTrip(origin,a8)?.proposed,2);
    assert(!outdoorTrip(origin,a8,{drawnOnly:true}));
    for(const b of plannerPlaces){
      if(b.code==='XMTRN')continue;
      const snap=pick(b.code).snap;
      if(!snap){unsnapped++;continue;}
      const t=outdoorTrip(origin,snap);
      if(!t||t.length<.5)continue;
      check(t);reached++;
    }
    assert(reached>=162&&unsnapped<=14);
    console.log('From University Station',reached,'routes of',plannerPlaces.length-1,'other places;',unsnapped,'without a nearby line');
  }
  console.log(netMode,n,'tested options');
`);
