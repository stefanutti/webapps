const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'split_and_bridge.html'), 'utf8');
const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
const { PlaneMap, prism, Foam, findCrossing, validColors, polyLength, cellTarget, foamCellTarget, colorAttempt } =
  new Function(source + ';return {PlaneMap,prism,Foam,findCrossing,validColors,polyLength,cellTarget,foamCellTarget,colorAttempt}')();

// A synthetic 320-prism with an unusually long thin coastal quadrilateral.
// No user map or exported coordinates are needed to reproduce the regression.
function coastalPrism() {
  const n = 320, m = PlaneMap.fromFaces(prism(n)); m.outer = 1;
  m.color = [0,0,...Array.from({ length:n }, (_, i) => 1+i%2)];
  const angles = Array.from({length:n}, (_,i) => i===0 ? 0 : .6+(i-1)*(2*Math.PI-.6)/(n-1));
  for (const u of m.V) {
    const inner=u<n, i=inner?u:2*n-1-u, a=angles[i], r=inner?59.6:60;
    m.x[u]=r*Math.cos(a); m.y[u]=r*Math.sin(a);
  }
  if(m.area(m.outer)>0)for(const u of m.V)m.y[u]*=-1;
  for(const e of m.E) {
    const [u,v]=m.org.slice(2*e,2*e+2),ru=Math.hypot(m.x[u],m.y[u]),rv=Math.hypot(m.x[v],m.y[v]);
    if(Math.abs(ru-rv)>.01||m.edgeLength(e)<4)continue;
    const a=Math.atan2(m.y[u],m.x[u]),b=Math.atan2(m.y[v],m.x[v]);let d=b-a;
    if(d>Math.PI)d-=2*Math.PI;if(d< -Math.PI)d+=2*Math.PI;
    for(let i=1;i<30;i++){const t=a+d*i/30;m.pts[e].push(ru*Math.cos(t),ru*Math.sin(t));}
  }
  assert.equal(findCrossing(m),null); assert.ok(validColors(m));
  return m;
}
function perimeter(m,f){const l=m.outline(f);return polyLength(l.concat(l.slice(0,2)));}
function meanWidth(m,f){return 2*m.area(f)/perimeter(m,f);}
test('large elongated cells get a width-related pressure floor, compact and small maps keep the old area target',()=>{
  assert.equal(foamCellTarget(6,1,6,true),cellTarget(6,1));
  assert.equal(foamCellTarget(5,1,60,false),cellTarget(5,1));
  assert.ok(foamCellTarget(5,1,60,true)>20);
  assert.ok(Math.abs(foamCellTarget(6,1,6*Math.sqrt(cellTarget(6))+1e-5,true)-cellTarget(6))<1e-4);
});
test('thin coastal cell opens during normal settling without changing topology, colors or the freeze deadline',()=>{
  const m=coastalPrism(),f=m.neighbors(m.outer).sort((a,b)=>perimeter(m,b)-perimeter(m,a))[0];
  const before=meanWidth(m,f),topology=JSON.stringify([m.org,m.next,m.face,m.color]),foam=new Foam().load(m);
  foam.remesh(true);
  for(let i=0;i<15;i++)foam.advance(1);
  foam.push();
  assert.ok(meanWidth(m,f)>before*2,'elongated coastline must widen, not contract');
  assert.equal(findCrossing(m),null);assert.ok(validColors(m));assert.equal(m.check(),'');
  assert.equal(JSON.stringify([m.org,m.next,m.face,m.color]),topology);
  const visible=JSON.stringify([m.x,m.y,m.pts]);
  assert.ok(foam.freeze(false));assert.equal(JSON.stringify([m.x,m.y,m.pts]),visible);
});
test('long exterior bridge reserves room while preserving its face sizes, planarity and Tait coloring',()=>{
  const m=coastalPrism(),ds=m.darts(m.outer),r=m.bridge(ds[80],.5,ds[110],.5);
  assert.deepEqual(r.sizes,[32,292]);
  assert.ok(meanWidth(m,r.face)>.85,'the new outside strip must not hug the old coast');
  assert.equal(m.F.length,323);assert.equal(findCrossing(m),null);assert.equal(m.check(),'');
  assert.ok(colorAttempt(m,r.face).ok);assert.ok(validColors(m));
});
