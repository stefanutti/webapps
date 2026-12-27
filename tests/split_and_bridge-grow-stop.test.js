const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../split_and_bridge.html'),'utf8');
test('the growth driver yields after each wall and rejects stale scheduled work on stop/restart',()=>{
  const code=html.slice(html.indexOf('const growPause ='),html.indexOf('function syncReduction()'));
  const api=new Function(`
    let growing=true,growGeneration=1,growTimer=0,morph=null,m={F:[1,2,3]},ui={pace:10,stop:6},id=0;
    const tasks=[],logs=[],document={hidden:false},SMALL=300;
    function setTimeout(fn,delay){tasks.push({fn,delay,id:++id});return id;}
    function growOne(){m.F.push(0);return true;}
    function setGrowing(on){growing=on;growGeneration++;growTimer=0;}
    function say(t){logs.push(t);}
    function $(){return {open:false};}
    ${code}
    return {start(){scheduleGrow(growGeneration,30)},stop(){setGrowing(false)},restart(){setGrowing(true);scheduleGrow(growGeneration,30)},tasks,logs,count:()=>m.F.length,growing:()=>growing,timer:()=>growTimer};
  `)();
  api.start();assert.equal(api.tasks[0].delay,30);api.tasks[0].fn();assert.equal(api.count(),4);assert.equal(api.tasks[1].delay,30);
  api.stop();api.tasks[1].fn();assert.equal(api.count(),4);
  api.restart();const current=api.timer();api.tasks[1].fn();assert.equal(api.timer(),current);assert.equal(api.count(),4);
  api.tasks[2].fn();assert.equal(api.count(),5);api.tasks[3].fn();assert.equal(api.count(),6);api.tasks[4].fn();assert.equal(api.growing(),false);assert.equal(api.count(),6);
});
test('all stop controls handle touch-press without a second click restarting growth; keyboard remains supported',()=>{
  const code=html.slice(html.indexOf('function wireGrowControl('),html.indexOf("wireGrowControl('grow',true)"));
  const api=new Function(`
    let growing=true,reducing=null,stops=0,toggles=0;
    const handlers={},$=()=>({addEventListener:(type,fn)=>handlers[type]=fn});
    const stopAutomatic=()=>{growing=false;stops++};
    const toggleGrowth=()=>{growing=!growing;toggles++};
    ${code}
    wireGrowControl('grow',true);
    return {handlers,result:()=>({growing,stops,toggles})}
  `)();
  api.handlers.pointerdown({isPrimary:true,button:0,preventDefault(){}});assert.deepEqual(api.result(),{growing:false,stops:1,toggles:0});
  api.handlers.click({detail:1});assert.deepEqual(api.result(),{growing:false,stops:1,toggles:0});
  api.handlers.click({detail:0});assert.deepEqual(api.result(),{growing:true,stops:1,toggles:1});
});

test('large-map worker reuses the actual engine and returns a legal colored bridge without mutating its input',async()=>{
  const engine=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
  const choose=html.slice(html.indexOf('function chooseWall()'),html.indexOf('function growOne('));
  const fits=html.match(/function fits\(wall\)[^\n]*/)[0];
  const factory=html.slice(html.indexOf('function createGrowthWorker()'),html.indexOf('function growLarge('));
  let script;
  class FakeWorker {constructor(url){this.url=url;}}
  const api=new Function('document','Worker','URL','Blob','capture',`${engine}; let m,ui; ${choose}\n${fits}\nconst $=()=>({textContent:${JSON.stringify(engine)}});\n${factory};return {createGrowthWorker,PlaneMap,drawFresh,diagnosticMap,validColors,findCrossing,prism,colorAttempt}`)(null,FakeWorker,{createObjectURL(b){script=b;return 'blob:test'},revokeObjectURL(){}},Blob);
  api.createGrowthWorker();const src=await script.text();
  const base=api.drawFresh(api.PlaneMap.fromFaces(api.prism(4))).map;
  // This cube is just a fast fixture for the same worker handler used on large maps.
  assert(api.colorAttempt(base,null,123).ok);assert(api.validColors(base));
  const data=api.diagnosticMap(base),before=JSON.stringify(data),self={},out=[];
  let seed=123;const deterministic=Object.create(Math);deterministic.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  new Function('self','postMessage','Math',src)(self,x=>out.push(x),deterministic);
  self.onmessage({data:{map:structuredClone(data),rule:'any'}});
  assert.equal(out.length,1);assert.equal(out[0].kind,'wall');
  const q=Object.assign(new api.PlaneMap(),out[0].map).refresh();
  assert.equal(q.F.length,base.F.length+1);assert(api.validColors(q));assert.equal(api.findCrossing(q),null);
  assert.equal(JSON.stringify(data),before);
});

test('Stop terminates an in-flight worker and its late messages cannot install a wall',()=>{
  const code=html.slice(html.indexOf('function setGrowing(on)'),html.indexOf('const growPause ='));
  const api=new Function(`
  let reducing=null,builder=null,m={F:[1,2,3]},ui={stop:1000},growing=true,growTimer=17,growGeneration=5,growPending=true,terminated=0,cleared=0,changedCount=0;
  let growWorker={terminate(){terminated++}};
  const node={setAttribute(){},querySelector(){return node}},$=()=>node;
  const syncReduction=()=>{},clearTimeout=id=>{cleared=id},look={settle:false},changed=()=>{changedCount++};
  ${code}
  return {stop(){setGrowing(false)},status:()=>({growing,growTimer,growGeneration,growPending,growWorker,terminated,cleared,changedCount})};
  `)();
  api.stop();
  assert.deepEqual(api.status(),{growing:false,growTimer:0,growGeneration:6,growPending:false,growWorker:null,terminated:1,cleared:17,changedCount:1});
  assert.match(html,/const active=\(\)=>growing&&generation===growGeneration&&growWorker===worker;/);
  assert.match(html,/worker\.onmessage=\(\{data\}\)=>\{\s*if\(!active\(\)\)return;/);
});
