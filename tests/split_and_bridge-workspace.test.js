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
test('topology, wall selection, reduction, coloring, geometry, snapshots and storage engine are unchanged', () => {
  const region = (s,a,b) => s.slice(s.indexOf(a),s.indexOf(b));
  // Growth scheduling is now intentionally cancellable and outside the renderer.
  // Keep the actual graph engine, wall selection and reductions identical.
  const normalize=s=>region(s,'class PlaneMap {','const THEMES = {')
    .replace(/let builder = null, morph = null, turnedAt = -1e9, growing = false,[^;]*;/,'GROW_STATE')
    .replace(/function setGrowing\(on\) \{[\s\S]*?(?=function syncReduction\(\))/,'GROW_DRIVER')
    .replace(/function syncReduction\(\)\{[\s\S]*?(?=function cancelReduction\(\))/,'RUN_UI')
    .replace(/  if\(growPending\)setGrowing\(false\);\n/g,'');
  assert.equal(normalize(current),normalize(previous));
  assert.equal(region(current,'function exportMap()','/* =====================================================================\n   16. START'),region(previous,'function exportMap()','/* =====================================================================\n   16. START'));
  assert.match(current, /split-and-bridge-v2:/);
});
