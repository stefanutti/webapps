const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','split_and_bridge-v2.html'),'utf8');
const src=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E=new Function(src+';return {drawSeed,drawFresh,PlaneMap,SHAPES,prism,findCrossing,planSmallRemoval,countSmallFaces,validColors,colorAttempt,smallFaceEdges,roundedDrawing};')();
function seed(){const m=E.drawSeed();m.F.forEach((f,i)=>m.color[f]=i);return m;}
function template(n){if(n===2){const m=seed(),d=m.darts(m.F.find(f=>f!==m.outer))[0],r=m.bridge(d,.32,d,.68);assert.ok(E.colorAttempt(m,r.face).ok);return m;}
 const shape=n===3?E.SHAPES.tetra:E.prism(4),m=E.drawFresh(E.PlaneMap.fromFaces(shape)).map;assert.ok(E.colorAttempt(m).ok);return m;
}
function validate(m){assert.equal(m.check(),'');assert.equal(E.findCrossing(m),null);assert.ok(m.area(m.outer)<0);assert.ok(E.validColors(m));assert.ok(m.E.every(e=>m.org[2*e]!==m.org[2*e+1]));assert.ok(m.F.every(f=>m.sides[f]>=2));assert.equal(E.findCrossing(E.roundedDrawing(m)),null);}
for(const n of [2,3,4])test('reduce F'+n+' only via incident legal walls and keep topology, geometry and coloring valid',()=>{
 let m=template(n),steps=0;validate(m);assert.ok(E.countSmallFaces(m,n)>0);
 while(E.countSmallFaces(m,n)&&m.V.length>2){
   const before=JSON.stringify(m),counts=[m.V.length,m.E.length,m.F.length];
   const p=E.planSmallRemoval(m,n);assert.ok(p);assert.ok(m.sides[m.face[2*p.edge]]===n||m.sides[m.face[2*p.edge+1]]===n);
   assert.equal(JSON.stringify(m),before,'planning must leave original map untouched');
   m=p.map;assert.deepEqual([m.V.length,m.E.length,m.F.length],counts.map((v,i)=>v-[2,3,1][i]));
   if(!E.validColors(m))assert.ok(E.colorAttempt(m,p.result.kept).ok);
   validate(m);steps++;
 }
 assert.ok(steps);assert.ok(!E.countSmallFaces(m,n)||m.V.length===2);
 if(n===2){assert.equal(m.V.length,2);assert.equal(E.countSmallFaces(m,2),3);assert.equal(E.planSmallRemoval(m,2),null);}
});
test('absent face types and theta are handled without mutation, and outside is counted',()=>{
 const m=seed(),before=JSON.stringify(m);
 assert.equal(E.countSmallFaces(m,2),3);assert.equal(E.countSmallFaces(m,3),0);
 for(const n of [2,3,4,5])assert.equal(E.planSmallRemoval(m,n),null);
 assert.equal(JSON.stringify(m),before);
});
test('each reduction command has an accessible stop and per-size control',()=>{
 for(const n of [2,3,4])assert.match(html,new RegExp('id="removeF'+n+'" data-reduce="'+n+'" aria-pressed="false"'));
 assert.match(html,/id="reduceStatus" role="status"/);
 assert.match(html,/Stop reduction/);
});
