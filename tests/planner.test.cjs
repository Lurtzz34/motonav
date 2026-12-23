// Exercise the complete PWA script with controlled DOM, GPS, map and API doubles.
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').split('<script>\n')[1].split('</script>')[0];
function app(){
  const db=new Map(),elements={};
  const el=()=>({dataset:{},style:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},setAttribute(k,v){this[k]=String(v)},getAttribute(k){return this[k]},append(...a){this.children.push(...a)},children:[],querySelector:()=>el(),hidden:true,isConnected:true,blur(){},get firstElementChild(){return this.children[0]||el()},set innerHTML(v){this.children=[]},getBoundingClientRect(){return {height:250,bottom:150}},getContext(){return {beginPath(){},lineTo(){},moveTo(){},stroke(){}}}});
  const ctx=vm.createContext({window:{matchMedia:()=>({matches:true}),addEventListener(){}},document:{querySelector:s=>elements[s]??=el(),createElement:el,querySelectorAll:()=>[],documentElement:el(),body:el(),addEventListener(){}},navigator:{userAgent:'',onLine:false},maplibregl:{Map:class{touchZoomRotate={enableRotation(){}};on(){}fitBounds(){}easeTo(){}getSource(){}},LngLatBounds:class{extend(){}},Marker:class{setLngLat(){return this}addTo(){return this}remove(){}}},localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},innerHeight:667,setInterval(){},setTimeout(){},clearTimeout(){},URL,console});
  const run=s=>vm.runInContext(s,ctx);run(code);
  run("dest={lat:41.045,lon:29.05,name:'Test'};route=buildRoute([[29.01,41.045],[29.05,41.045]],[{idx:0,type:1},{idx:1,type:4}],310,'test');route.tolls=estimateTolls(route);routes=[route];selectRoute(0)");
  return run;
}
test('boot, settings, menu, planner and bridge options render',()=>{
 const run=app();assert.equal(run('VERSION'),'2.0.0');
 for(const fn of ['openMenu','openSettings','bridgeOptions','rideTools','expenseReport','openStats'])assert.doesNotThrow(()=>run(fn+'()'));
 assert.equal(run('crossingPins.length'),1);
});
test('bridge rules and rough surface apply before selection',async()=>{
 const run=app();run("requestRoutes=async()=>[route];blocked.add('b15')");
 await assert.rejects(run('fetchRoutes({},[dest])'),/Geçiş/);
 run("blocked.clear();requiredBridge='b15'");
 assert.equal((await run('fetchRoutes({},[dest])')).length,1);
 run('route.mans[0].rough=true');await assert.rejects(run("fetchRoutes({lat:41,lon:29},[dest])"),/Geçiş/);
});
test('required bridge adds a through point and rejects an incompatible result',async()=>{
 const run=app();run("requiredBridge='fsm';let sent;requestRoutes=async(f,ps)=>{sent=ps;return [route]}");
 await assert.rejects(run("fetchRoutes({lat:41,lon:29},[dest])"),/Geçiş/);
 assert.equal(run('sent[0].through'),true);
});
test('profiles preserve L1 limits and honor manual highway preference',()=>{
 const run=app();run("settings.routeStyle='scooter';settings.scooterSpeed=85");
 assert.equal(run("costingOptions('motorcycle').top_speed"),85);
 assert.equal(run("costingOptions('motor_scooter').top_speed"),45);
 assert.equal(run("costingOptions('motorcycle').exclude_unpaved"),true);
 run("settings.routeStyle='eco';settings.avoidHighways=true");
 assert.equal(run("costingOptions('motorcycle').use_highways"),0);
});
test('trip budget and expenses do not double count estimated and purchased fuel',()=>{
 const run=app();assert.equal(run("fuelBudget({total:100000,tolls:{items:[{}],total:25}},{cons:3,price:50}).total"),175);
 assert.equal(run('expenseTotals([{cost:100,passageCost:25}],[{cost:120}],[{cost:55}]).total'),200);
 assert.equal(run('expenseTotals([{cost:100,passageCost:25}],[],[]).total'),125);
});
test('offline plan restores geometry, stops, tolls and directions without routing API',()=>{
 const run=app();run("stops=[{name:'Mola',lon:29.02,lat:41.045}];savePlan(route);clearTrip();openOffline();$('#s-body').children[2].onclick()");
 assert.equal(run('route?.offline'),true);assert.equal(run('route.mans.length'),2);assert.equal(run('stops.length'),1);assert.equal(run('route.tolls.total'),25);
});
test('curves distinguish sharp turn from straight section',()=>{
 const run=app();assert.equal(run('bends(route).length'),0);
 assert.ok(run("bends(buildRoute([[0,0],[0.002,0],[0.002,0.002]],[{idx:0},{idx:2}],20,'test')).length")>0);
});
test('forecast and elevation handle failed network without stale output',async()=>{
 const run=app();run('fetchT=async()=>{throw Error()}');
 for(const fn of ['weatherPlan','terrain']){await run(fn+'(route)');assert.match(run("$('#s-body').children[0].textContent"),/alınamadı/);}
});
test('weather samples and interpolated terrain render with API fixtures',async()=>{
 const run=app();run("fetchT=async url=>({ok:true,json:async()=>url.includes('forecast')?[0,1].map(i=>({hourly:{time:[Date.now()/1000],precipitation:[1],precipitation_probability:[50],wind_speed_10m:[25],wind_gusts_10m:[40]}})):{elevation:new URL(url).searchParams.get('latitude').split(',').map((_,i)=>i)}})");
 await run('weatherPlan(route)');assert.equal(run("$('#s-body').children[0].children.length"),3);
 await run('terrain(route)');assert.equal(run("$('#s-body').children[0].children.length"),5);
});
test('fuel planner checks reserve and does not apply incomplete stops',async()=>{
 const run=app();run("saveFuel({level:0.05,tank:7,cons:3,reserveKm:30,lastAt:0});");
 await run('planFuel(route)');assert.equal(run('stops.length'),0);
 assert.match(run("$('#s-body').children[0].children[0].textContent"),/Tam plan/);
});
test('complete fuel plan waits for acceptance, then inserts stops in order',async()=>{
 const run=app();run("saveFuel({level:2,tank:7,cons:3,reserveKm:10,lastAt:0});route.total=280000;nearby=async(r,d)=>[{name:'Fuel',along:d,off:50,lat:40,lon:29}];computePreview=()=>{}");
 await run('planFuel(route)');assert.equal(run('stops.length'),0);
 run("$('#s-body').children[0].children.at(-1).onclick()");assert.equal(run('stops.length'),2);
});
test('saved route continues navigation with no network',async()=>{
 const run=app();run("savePlan(route);clearTrip();openOffline();$('#s-body').children[2].onclick();pos={lat:41.045,lon:29.01,heading:90,speed:10,t:Date.now(),acc:5};");
 await run("startNav(false)");
 assert.equal(run('navigating'),true);
 run('updateNav({...pos,lon:29.0102,t:pos.t+1000})');
 assert.ok(run('navState.along')>10);
 run('stopNav()');assert.equal(run('navigating'),false);
});
