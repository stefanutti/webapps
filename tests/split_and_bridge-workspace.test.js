const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const current=read('split_and_bridge.html'), previous=read('split_and_bridge-v-2.html');

test('every existing static control id and mode survives the workspace redesign', () => {
  const ui = s => s.slice(s.indexOf('<body'),s.indexOf('</defs></svg>'));
  const ids = s => [...ui(s).matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  const all=ids(current);
  for(const id of ids(previous)) assert.equal(all.filter(x=>x===id).length,1,id);
  for(const attr of ['data-tool','data-look','data-tab','data-reduce','name="rule" value']) {
    const values=s=>[...ui(s).matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(x=>x[1]).sort();
    assert.deepEqual(values(current),values(previous),attr);
  }
  for(const panel of ['build','color','facts','view','file']) {
    assert.match(current,new RegExp('id="nav-'+panel+'" role="tab" data-tab="'+panel+'" aria-controls="t-'+panel+'"'));
    assert.match(current,new RegExp('id="t-'+panel+'" role="tabpanel" aria-labelledby="nav-'+panel+'"'));
  }
  const controls=s=>[...ui(s).matchAll(/<input\b([^>]*)>/g)].map(x=>x[1].replace(/\s+/g,' ')).sort();
  assert.deepEqual(controls(current),controls(previous),'input types, ranges and options unchanged');
});
test('Build exposes Grow, Add, F2/F3/F4 before settings and presets; File starts with Open/Save', () => {
  const build=current.slice(current.indexOf('id="t-build"'),current.indexOf('id="t-color"'));
  for(const id of ['one','growBtn','removeF2','removeF3','removeF4']) assert.ok(build.indexOf('id="'+id+'"')<build.indexOf('id="growthSettings"'),id);
  assert.ok(build.indexOf('id="growthSettings"')<build.indexOf('id="shapes"'));
  const file=current.slice(current.indexOf('id="t-file"'),current.indexOf('</aside>'));
  assert.ok(file.indexOf('id="open"')<file.indexOf('id="link"'));
  assert.ok(file.indexOf('id="json"')<file.indexOf('id="png"'));
  assert.ok(current.indexOf('id="ham"')>current.indexOf('id="t-facts"'));
  assert.ok(current.indexOf('id="ham"')<current.indexOf('id="t-view"'));
});
test('topology, wall selection, reduction heuristics, coloring, geometry primitives, snapshots and storage format remain unchanged', () => {
  const region = (s,a,b) => s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  // Scheduling, spatial-hash work guards and large-map presentation intentionally evolve.
  // The graph operations and mathematical heuristics must still agree with the archived release.
  for(const [a,b] of [
    ['class PlaneMap {','function findCrossing('],
    ['function orientCells(','function findCrossing('],
    ['// Recover damaged drawing coordinates','</script>'],
    ['function pack(map)','function shelve()'],
    ['function chooseWall()','function growOne('],
    ['function importMap(o)','/* =====================================================================\n   16. START']
  ])assert.equal(region(current,a,b),region(previous,a,b),a);
  const normalizeExport=s=>region(s,'function exportMap()','function importMap(o)').replace(/  const source=.*?; \/\/ never persist an illegal drawing[^\n]*\n/,'SOURCE_VALIDATION\n');
  assert.equal(normalizeExport(current),normalizeExport(previous));
  assert.match(current, /split-and-bridge-v2:/);
});
