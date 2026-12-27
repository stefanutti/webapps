const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../split_and_bridge.html'),'utf8');
test('the growth driver yields after each wall and rejects stale scheduled work on stop/restart',()=>{
  const code=html.slice(html.indexOf('const growPause ='),html.indexOf('function syncReduction()'));
  const api=new Function(`
    let growing=true,growGeneration=1,growTimer=0,morph=null,m={F:[1,2,3]},ui={pace:10,stop:6},id=0;
    const tasks=[],logs=[],document={hidden:false};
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
