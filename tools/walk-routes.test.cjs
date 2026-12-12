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
    'const verticalExaggeration=1.15,buildingName=b=>b.name, t=(s,...args)=>s.replace(/\\{(\\d+)\\}/g,(_,n)=>args[n]);',
    'const $=()=>({}),localStorage={getItem(){return null;}};',
    ...['engineering-link.js','walk-geometry.js','walk-network.js','drawn-network.js','walk-for-green.js','yasumoto-passage.js','walk-planner.js','walk-guidance.js'].map(read),
    `function pick(code){
      const b=plannerPlaces.find(p=>p.code===code);
      if(!b)throw new Error('Unknown building '+code);
      return {b,point:{x:b.point[0],y:b.point[1]},snap:snapNode(entryNodes[code])||buildingSnap(b)};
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
