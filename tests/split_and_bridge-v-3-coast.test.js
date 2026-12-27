const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','split_and_bridge-v-3.html'),'utf8');
const e=new Function(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1]+';return {drawSeed,coastInfo,closeCandidates,allF5,findCrossing,Foam,colorAttempt,validColors,repairDrawing,coastLegal,coastWall};')();
function seed(){const m=e.drawSeed();m.F.forEach((f,i)=>m.color[f]=i);return m;}
function validate(m){assert.equal(m.check(),'');assert.equal(e.findCrossing(m),null);assert.ok(m.area(m.outer)<0);assert.ok(e.validColors(m));assert.deepEqual(e.coastInfo(m).inland,[]);}
function next(m,walls){
 for(const w of walls){
   const q=m.clone(),r=q.bridge(...w);
   if(!r.forced||e.coastInfo(q).inland.length)continue;
   const safe=e.repairDrawing(q);if(!safe)continue;
   const color=e.colorAttempt(safe,r.face);if(!color.ok)continue;
   validate(safe);
   const foam=new e.Foam().load(safe);for(let z=0;z<12;z++)foam.advance(4);foam.push();
   validate(safe);return safe;
 }
 return null;
}
test('coastal guard rejects losing the final ocean edge of a digon or triangle',()=>{
 let m=seed();m=next(m,e.closeCandidates(m));assert.ok(m);const c=e.coastInfo(m);
 let denied=0;
 for(let i=0;i<c.ring.length;i++)for(let k=0;k<c.ring.length-1;k++){
   const q=m.clone(),r=q.bridge(...e.coastWall(c,i,k));
   if(!r.forced)continue;
   const allowed=e.coastLegal(m,c,i,k);
   assert.equal(allowed,e.coastInfo(q).inland.length===0);
   if(!allowed)denied++;
 }
 assert.ok(denied>0);
});
test('close from theta and optionally leave a pentagonal ocean',()=>{
 let m=seed(),n=0;
 while(!e.allF5(m)&&n++<100){const q=next(m,e.closeCandidates(m));assert.ok(q,'no safe wall');m=q;}
 assert.ok(e.allF5(m));validate(m);
 if(m.sides[m.outer]>5){let q=next(m,e.closeCandidates(m,true));assert.ok(q);assert.ok(e.allF5(q));assert.equal(q.sides[q.outer],5);validate(q);}
});
test('only coastal candidates, even when endpoint faces coincide',()=>{
 let m=seed(),cases=0;
 for(let t=0;t<14&&!e.allF5(m);t++){
   const c=e.coastInfo(m);
   for(let i=0;i<c.ring.length;i++)for(let k=-1;k<c.ring.length-1;k++){
     const w=e.coastWall(c,i,k),q=m.clone(),r=q.bridge(...w);if(!r.forced)continue;
     assert.equal(e.coastLegal(m,c,i,k),e.coastInfo(q).inland.length===0, 'exact coast access');
     assert.equal(q.sides[r.face],k+3);cases++;
   }
   m=next(m,e.closeCandidates(m));assert.ok(m);
 }
 assert.ok(cases>150);
});
test('closing refuses an already-small inland face rather than claiming success',()=>{
 let m=next(seed(),e.closeCandidates(seed())),c=e.coastInfo(m);
 let bad;
 for(let i=0;i<c.ring.length&&!bad;i++)for(let k=0;k<c.ring.length-1;k++){
  if(e.coastLegal(m,c,i,k))continue;const q=m.clone(),r=q.bridge(...e.coastWall(c,i,k));if(r.forced&&e.coastInfo(q).inland.length){bad=q;break;}
 }
 assert.ok(bad);assert.deepEqual(e.closeCandidates(bad),[]);assert.ok(!e.allF5(bad));
});
test('experimental version stays independent in storage and non-indexable',()=>{
 assert.match(html,/split-and-bridge-v-3:/);assert.doesNotMatch(html,/split-and-bridge-v2:/);
 assert.match(html,/<meta name="robots" content="noindex, nofollow">/);
 assert.match(html,/id="coastF5"/);assert.match(html,/id="closeMap"/);assert.match(html,/id="compactOcean"/);
});
