const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../split_and_bridge.html'),'utf8');
const engine=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E=new Function(engine+';return {PlaneMap,drawFresh,drawSeed,prism,validColors,findCrossing,diagnosticMap,colorAttempt,smallFaceEdges,Foam};')();
test('a short or pathological spatial hash cannot run indefinitely, and invalid geometry is rejected',()=>{
 const m=E.drawSeed(),f=new E.Foam().load(m);
 f.X[0]=Number.POSITIVE_INFINITY;assert.equal(f.tangled(),true);
 const q=E.drawSeed();q.x[0]=Number.POSITIVE_INFINITY;assert(E.findCrossing(q));
 const r=E.drawSeed();r.x[0]=1e100;assert(E.findCrossing(r));
});
test('reduction worker plans automatic F4 and a single explicit removal with valid coloring',async()=>{
 const factory=html.slice(html.indexOf('function createReductionWorker()'),html.indexOf('function scheduleReduction('));let blob;
 const worker=new Function('$','Worker','URL','Blob',factory+';return createReductionWorker()')(()=>({textContent:engine}),class {constructor(url){this.url=url}}, {createObjectURL(b){blob=b;return 'blob:test'},revokeObjectURL(){}},Blob);
 assert.equal(worker.url,'blob:test');
 const src=await blob.text();
 const m=E.drawFresh(E.PlaneMap.fromFaces(E.prism(4))).map;assert(E.colorAttempt(m,null,123).ok);
 const data=E.diagnosticMap(m),frozen=JSON.stringify(data),edge=E.smallFaceEdges(m,4)[0];
 for(const job of [{n:4},{edge}]){
  const self={},out=[];new Function('self','postMessage',src)(self,x=>out.push(x));
  self.onmessage({data:{map:structuredClone(data),...job}});
  assert.equal(out.length,1);assert.equal(out[0].kind,'removed');
  if(job.edge!==undefined)assert.equal(out[0].edge,edge);
  const q=Object.assign(new E.PlaneMap(),out[0].map).refresh();
  assert.equal(q.check(),'');assert.equal(q.F.length,m.F.length-1);assert.equal(q.V.length,m.V.length-2);assert.equal(q.E.length,m.E.length-3);assert(E.validColors(q));assert.equal(E.findCrossing(q),null);
  assert.equal(JSON.stringify(data),frozen);
 }
});
test('worker cancellation clears pending work and the captured job guards commits',()=>{
 const src=html.slice(html.indexOf('function cancelReduction()'),html.indexOf('function finishReduction('));
 const f=new Function(`
 let reduceTimer=42,reducePending=true,reduceWorker={terminate(){n++}},reducing={n:4},reduceNote='',n=0,c=0;
 const clearTimeout=id=>{c=id},syncReduction=()=>{};
 ${src}
 cancelReduction();return {reduceTimer,reducePending,reduceWorker,reducing,n,c}
 `)();
 assert.deepEqual(f,{reduceTimer:0,reducePending:false,reduceWorker:null,reducing:null,n:1,c:42});
 assert.match(html,/const active=\(\)=>reducing===job&&reduceWorker===worker;/);
 assert.match(html,/worker\.onmessage=\(\{data\}\)=>\{\s*if\(!active\(\)\)return;reducePending=false;/);
});
