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
const ctx = vm.createContext({console, $, Date, Math, settings:{}, store:{get:(k,d)=>db.has(k)?structuredClone(db.get(k)):d,set:(k,v)=>{db.set(k,structuredClone(v));return true}},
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
  part('function routePassages','function passageTitle'),part('function updatePassage','function appendPassages'),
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

const search = vm.createContext({URL,Date,console,store:ctx.store,pos:null,settings:{},route:null,navigating:false});
const evaluate=code=>vm.runInContext(code,search);
evaluate([part('const D2R','function decodePolyline'),part('const TR_FOLD','async function searchPhoton'),part('const validPlace','async function runSearch'),part('const FACILITIES','const fmtTL =')].join('\n'));
test('Google pin and destination outrank viewport or origin',()=>{
  assert.equal(evaluate("parseMapLink('https://www.google.com/maps/place/Test/@40,29,15z/data=!3d41.2!4d30.1').lat"),41.2);
  assert.equal(evaluate("parseMapLink('https://maps.google.com/maps/dir/1,2/3,4/@5,6,7z').lon"),4);
  assert.equal(evaluate("parseMapLink('https://maps.app.goo.gl/abc').short"),true);
});
test('Apple, OSM, Yandex, geo and Turkish decimal input',()=>{
  for(const u of ['https://maps.apple.com/?ll=41.2%2C29.3&q=Test','https://www.openstreetmap.org/#map=17/41.2/29.3','https://yandex.com.tr/maps/?ll=29.3%2C41.2','geo:41.2,29.3']){
    search.sample=u;assert.equal(evaluate('parseMapLink(sample).lon'),29.3);
  }
  assert.equal(evaluate("pairOf('41,2; 29,3').lon"),29.3);
  assert.equal(evaluate("pairOf('91,222')"),null);
});
test('nearby businesses of same kind survive deduplication, local favorites survive outages',async()=>{
  db.set('favs',[{name:'Şişli Motor',lat:41,lon:29}]);
  evaluate("searchPhoton=async()=>[{name:'Motor A',kind:'Servis',lat:41,lon:29},{name:'Motor B',kind:'Servis',lat:41,lon:29.0001}]");
  assert.equal((await evaluate("geocode('motor')")).list.length,3);
  evaluate("searchPhoton=async()=>{throw Error()}");
  assert.equal((await evaluate("geocode('sisli')")).list[0].name,'Şişli Motor');
});
test('motorcycle bridge charge works both ways and roundtrip, manual fee wins',()=>{
  evaluate("facGeom=null;function testBridge(coords){return estimateTolls({coords,cum:coords.map((_,i)=>i*5000),mans:[],tollSegs:[],total:(coords.length-1)*5000,time:400})}");
  assert.equal(evaluate("testBridge([[29.05,41.045],[29.01,41.045]]).total"),25);
  assert.equal(evaluate("testBridge([[29.01,41.045],[29.05,41.045],[29.01,41.045]]).total"),50);
  assert.equal(evaluate("settings.fees={b15:40};testBridge([[29.01,41.045],[29.05,41.045]]).total"),40);
});
test('reject incomplete or non-motorcycle tariff files',()=>{
  assert.equal(evaluate("validTariff({vehicleClass:1,date:'2026-12-23'})"),false);
  assert.equal(evaluate("validTariff({vehicleClass:6,date:'2026-12-23',fees:{b15:10}})"),false);
});

test('planned crossings appear in travel order with direction, ferry legs excluded',()=>{
  const items=evaluate("testBridge([[29.08,41.09],[29.04,41.09],[29.01,41.045],[29.05,41.045]]).items");
  assert.equal(items.map(i=>i.id).join(','),'fsm,b15');
  assert.equal(items[0].direction,'Asya → Avrupa');
  assert.equal(items[1].direction,'Avrupa → Asya');
  assert.equal(evaluate("estimateTolls({coords:[[29.01,41.045],[29.05,41.045]],cum:[0,5000],mans:[{ferry:true,idx:0,end:1}],tollSegs:[],total:5000,time:300}).items.length"),0);
});
test('Osmangazi roundtrip counts each crossing once',()=>{
  assert.equal(evaluate("testBridge([[29.51,40.73],[29.51,40.78],[29.51,40.73]]).items.filter(i=>i.id==='ogz').length"),2);
});
test('only continuous, matched GPS records passage and demo cannot record',()=>{
  run("route=buildRoute([[0,0],[0.001,0]],[{idx:0},{idx:1}],15,'test');route.tolls={items:[{kind:'fac',id:'test',name:'Test',at:50,fee:25}]};rec={};navState=newNavState();demoMode=false");
  for(const [t,d] of [[1000,40],[18000,60]])run('updatePassage(route,navState,{...pointAt(route,'+d+'),t:'+t+'},'+d+')');
  assert.equal(run('rec.crossings'),undefined);
  run('navState=newNavState();demoMode=true;updatePassage(route,navState,{...pointAt(route,40),t:20000},40);updatePassage(route,navState,{...pointAt(route,60),t:21000},60)');
  assert.equal(run('rec.crossings'),undefined);
  run('demoMode=false;navState=newNavState();updatePassage(route,navState,{...pointAt(route,40),t:22000},40);updatePassage(route,navState,{...pointAt(route,60),t:23000},60)');
  assert.equal(run('rec.crossings.length'),1);
});
