/* MotoNav regression tests: node --test tests/navigation.test.cjs (no dependencies) */
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const html = fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const app = html.split('<script>\n')[1].split('</script>')[0];
const part = (a,b) => app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const db = new Map();
const elements = new Map();
const $ = id => {
  if(!elements.has(id)) elements.set(id,{textContent:'',hidden:false,style:{},firstElementChild:{style:{}},setAttribute(){},classList:{toggle(){},remove(){}},dataset:{}});
  return elements.get(id);
};
const ctx = vm.createContext({console, $, Date, Math, store:{get:(k,d)=>db.has(k)?structuredClone(db.get(k)):d,set:(k,v)=>{db.set(k,structuredClone(v));return true}},
  navigator:{onLine:true}, document:{body:{dataset:{ui:'nav'}}}, setTimeout(){}, clearTimeout(){}, setInterval(){},
  drawRoute(){}, setIcon(){}, updateLimit(){}, updateCameras(){}, checkFuelDuring(){}, renderStops(){}, saveActiveNav(){},
  speak(){}, toast(){}, loadNearCams(){}, onRouteChanged(){}, clearSafety(){}, estimateTolls(){return null},
  moveMarker(){}, camera(){}, map:{jumpTo(){}}, posWaiters:[], userMarker:{setRotation(){},setLngLat(){}}, 
  startGPS(){}, navigating:false, rec:null, route:null, navState:null, dest:null, stops:[], via:[], routes:[], selRoute:0, demoMode:false,
  centeredOnce:true, headingAnchor:null, compass:null, lastFix:null, pos:null, glitchCount:0, arrivedCount:0,
  arrive(){ctx.arrivedCount++}, fetchRoutes:async()=>{throw Error('offline')}});
vm.runInContext([
  part('const D2R','function decodePolyline'), part('const lcTR','let toastTimer'),
  'const DEST_TYPES = [4,5,6];',
  part('const MAX_MS','function waitPos'),
  part('function buildRoute','function projectOnRoute'),
  part('function projectOnRoute','/* ================= tolls'),
  part('function recStart','function recSave'),
  part('function tripStats','function rideAverage'),
  part('function newNavState','function resetNavDisplay'),
  part('function updateNav','let lastRerouteSpeech'),
  part('let lastRerouteSpeech','function arrive(){')
].join('\n'),ctx);
const run = code => vm.runInContext(code,ctx);

test('legacy 20767 speed repaired even after old migration flag; trackless unknown; valid speeds preserved',()=>{
  db.clear(); db.set('repair180',true);
  db.set('trips',[
    {id:1,max:20767,pts:[[0,0,100],[0.001,0,110],[0.002,0,120]]},
    {id:2,max:20767,pts:[]},{id:3,max:98,pts:[]}
  ]);
  db.set('tripStats',[{id:1,max:20767},{id:2,max:20767},{id:3,max:98},{id:4,max:20767}]);
  run('repairRides(); repairRides()');
  assert.equal(db.get('trips')[0].max,40);
  assert.equal(db.get('trips')[1].max,null);
  assert.equal(db.get('tripStats')[2].max,98);
  assert.equal(db.get('tripStats')[3].max,null);
  assert.equal(run('validMax(20767)'),false);
});

test('track reconstruction rejects zero-time jumps and explicit gaps',()=>{
  assert.equal(run('ptsMax([[0,0,0],[1,0,0],[2,0,20]])'),0);
  assert.equal(run('ptsMax([[0,0,0],[0.004,0,20,true]])'),0);
  assert.equal(run('ptsDist([[0,0,0],[1,0,1]])'),0);
  assert.equal(run('ptsMax([[0,0,0],[0.001,0,120]])'),0);
});

test('GPS handles duplicate, stale, high-speed readings and reanchors without teleporting distance',()=>{
  run("lastFix=null; pos=null; navigating=false; handlePosition({lat:0,lon:0,acc:5,speed:10,heading:90,t:Date.now()-4000})");
  assert.equal(run('pos.speed'),10);
  run("handlePosition({lat:0,lon:0,acc:5,speed:20767,heading:90,t:Date.now()-3000})");
  assert.equal(run('pos.speed'),0);
  const t=run('pos.t');
  run("handlePosition({lat:0,lon:1,acc:5,speed:20,heading:90,t:Date.now()-2000})");
  assert.equal(run('pos.t'),t);
  run("handlePosition({lat:0,lon:1.0001,acc:5,speed:20,heading:90,t:Date.now()-1000}); handlePosition({lat:0,lon:1.0002,acc:5,speed:20,heading:90,t:Date.now()})");
  assert.equal(run('pos.discontinuity'),true);
  assert.equal(run('pos.speed'),0);
  run("handlePosition({lat:0,lon:0,acc:5,speed:1,heading:0,t:Date.now()-30000})");
  assert.equal(run('pos.lon'),1.0002);
});

test('recording excludes rejected jump and cannot set impossible maximum',()=>{
  run("recStart(); recPoint({lat:0,lon:0,acc:5,speed:15,speedKnown:true,t:1000,discontinuity:true}); recPoint({lat:0,lon:0.001,acc:5,speed:15,speedKnown:true,t:11000}); recPoint({lat:1,lon:1,acc:5,speed:20767,speedKnown:true,t:12000,discontinuity:true})");
  assert.ok(run('rec.dist')<120);
  assert.equal(run('rec.pts.at(-1)[3]'),true);
  assert.ok(run('rec.max')<=252);
});

test('loop/crossing cannot advance a new navigation to a distant future branch',()=>{
  run("route=buildRoute([[0,0],[0.01,0],[0.01,0.01],[0,0]], [{type:1,idx:0},{type:4,idx:3}],300,'test'); navState=newNavState()");
  const pr=run("projectNav(route,{lat:0,lon:0,heading:90,speed:10,gpsHeading:true,t:Date.now()},navState)");
  assert.ok(pr.along<2);
});

test('off-route and poor accuracy do not trigger arrival; two good endpoint fixes do',()=>{
  run("route=buildRoute([[0,0],[0.001,0]], [{type:1,idx:0},{type:4,idx:1,text:'Varış',alert:'Varış',pre:'Varış'}],15,'test'); dest={walk:true}; navState=newNavState(); navState.along=100; navState.matchedT=Date.now()-2000; navState.onRoute=true; navigating=true; arrivedCount=0");
  run("updateNav({lat:0.002,lon:0.001,acc:5,heading:90,speed:5,gpsHeading:true,t:Date.now()})");
  assert.equal(ctx.arrivedCount,0);
  run("updateNav({lat:0,lon:0.001,acc:80,heading:90,speed:0,t:Date.now()})");
  assert.equal(ctx.arrivedCount,0);
  run("updateNav({lat:0,lon:0.001,acc:5,heading:90,speed:0,t:Date.now()-1000})");
  assert.equal(ctx.arrivedCount,0);
  run("updateNav({lat:0,lon:0.001,acc:5,heading:90,speed:0,t:Date.now()})");
  assert.equal(ctx.arrivedCount,1);
});

test('late reroute response cannot replace a newer route',async()=>{
  let resolve;
  ctx.fetchRoutes=()=>new Promise(r=>{resolve=r});
  run('navState=newNavState(); dest={walk:true}; navigating=true');
  const pending=run("reroute({lat:0,lon:0,acc:5,t:Date.now()})");
  run("navState=newNavState(); route={newer:true}");
  resolve([{tolls:null}]); await pending;
  assert.equal(run('route.newer'),true);
});

test('demo preserves real GPS and active navigation data, never calls ride save',async()=>{
  Object.assign(ctx,{unlockSpeech(){},enableCompass(){},closeSheet(){},setUI(){},renderFuelBadge(){},lockScreen(){},unlockScreen(){},
    renderFuelBadge(){}, clearTrip(){}, arrivalSheet(){}, cancelAnimationFrame(){}, markerAnim:null,
    speechSynthesis:{cancel(){}}, demoTimer:null, realPosition:null,
    recSave(){throw Error('demo must not save a ride')}, checkFuelOnStart(){},
    startDemo(){}, pointAt(){return {lat:0,lon:0}}, map:{jumpTo(){}}});
  // Start and stop with real navigation functions, ignoring the demo timer.
  run(part('function resetNavDisplay','$(\'#p-go\').onclick'));
  run("navigating=false; demoMode=false; dest={walk:true}; route=buildRoute([[0,0],[0.01,0]],[{type:1,idx:0},{type:4,idx:1}],120,'test'); pos={lat:1,lon:1,t:Date.now(),acc:5,heading:0};lastFix=pos;headingAnchor=pos;store.set('activeNav',{existing:true})");
  await run('startNav(true)');
  assert.equal(run('demoMode'),true);
  assert.equal(run('pos'),null);
  run("pos={lat:2,lon:2}; stopNav()");
  assert.equal(run('pos.lon'),1);
  assert.equal(run('lastFix.lon'),1);
  assert.equal(db.get('activeNav').existing,true);
});
